import "server-only";

import { milesApart, pointForPostalCode } from "@/lib/geo/zip";
import { avatarPathFor, avatarSrc } from "@/lib/players/profile-image";
import { blockedSet } from "@/lib/players/safety";
import { wornFrame } from "@/lib/players/worn-frame";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase/admin";
import { everyRowIn, type PageableQuery } from "@/lib/supabase/every-row";

import { anchorFor } from "./matching";
import { milesLabel, roundedMiles } from "./shared";

/**
 * HAVE CARDS YOU WANT: people near you whose public cards answer your
 * want list. The other half of "Wanted near you", and the second half
 * of the daily digest (src/lib/notifications/nearby-digest.ts).
 *
 * PUBLIC ONLY, which is what keeps matching.ts's rule intact (the
 * wanter hears nothing until the holder answers; a binder is never
 * broadcast). The only cards read here are ones their owner already
 * shows everybody:
 *
 * - binders marked up for trade AND public (`for_trade`, `is_public`),
 *   which the profile already shows;
 * - open "I have this" Flares (intent `showcase`), which the Feed
 *   already shows.
 *
 * Never the private Have list (`player_cards`), a private binder, or
 * the imported collection. The same fences as every nearby list: both
 * people switched Nearby matching on and gave a ZIP, the distance is
 * the viewer's own radius, ZIP centroid to ZIP centroid and rounded,
 * and nobody blocked either way.
 */

export interface HaveCard {
  cardId: string;
  cardName: string;
  /** "OP09-120"; empty when the catalogue has none. */
  cardNumber: string;
  /** The printing they show, or null when it names none. */
  printingId: string | null;
  imageUrl: string | null;
  /**
   * When this pairing became true: the later of the want and the card
   * landing in public. What "new since your last digest" is measured on.
   */
  when: string;
}

export interface HavePerson {
  player: {
    playerId: string;
    displayName: string;
    avatarUrl: string | null;
    frame: string | null;
  };
  /** Rounded (roundedMiles), never the exact figure. */
  miles: number;
  milesLabel: string;
  /** Newest first. */
  cards: HaveCard[];
  /** The newest of the cards' `when`. */
  newest: string;
}

/** Opted-in players read per look, before distance is measured. */
const CANDIDATE_CAP = 2000;
/** The most wanted cards named in one read's filter. */
const CARD_FILTER_MAX = 100;

async function inSlices<T>(
  ids: string[],
  read: (slice: string[]) => PageableQuery<T>,
): Promise<T[]> {
  if (ids.length === 0) return [];
  const { data, error } = await everyRowIn(ids, read);
  if (error) console.error("Could not read part of who has your cards", error);
  return data;
}

/** The cards this player is hunting, with when each was first asked for. */
async function wantedSince(playerId: string): Promise<Map<string, string>> {
  const admin = getSupabaseAdmin();
  const [wants, flares] = await Promise.all([
    admin.from("player_wants").select("card_id, created_at").eq("player_id", playerId),
    admin
      .from("flares")
      .select("card_id, created_at, quantity, found_quantity")
      .eq("player_id", playerId)
      .eq("intent", "want")
      .eq("status", "open"),
  ]);
  const since = new Map<string, string>();
  const keep = (cardId: string, at: string) => {
    const known = since.get(cardId);
    if (!known || at < known) since.set(cardId, at);
  };
  for (const row of wants.data ?? []) keep(row.card_id, row.created_at);
  for (const row of flares.data ?? []) {
    if ((row.found_quantity ?? 0) < row.quantity) keep(row.card_id, row.created_at);
  }
  return since;
}

/**
 * Everybody near this player with a public card they want, most cards
 * first, then nearest. Empty when the player switched Nearby matching
 * off, has no ZIP, or wants nothing.
 */
export async function haveNearYou(viewerId: string): Promise<HavePerson[]> {
  if (!isSupabaseConfigured()) return [];

  const viewer = await anchorFor(viewerId);
  if (!viewer) return [];

  const wanted = await wantedSince(viewerId);
  if (wanted.size === 0) return [];
  const wantedIds = [...wanted.keys()];

  const admin = getSupabaseAdmin();
  const [{ data: people, error }, blocked] = await Promise.all([
    admin
      .from("players")
      .select(
        "id, display_name, postal_code, avatar_url, avatar_animated, tier, equipped_avatar_frame",
      )
      .eq("nearby_matching", true)
      .not("postal_code", "is", null)
      .neq("id", viewerId)
      .limit(CANDIDATE_CAP),
    blockedSet(viewerId),
  ]);
  if (error) {
    console.error("Could not read who is near", error);
    return [];
  }

  const near = new Map(
    (people ?? []).flatMap((row) => {
      if (blocked.has(row.id)) return [];
      const point = pointForPostalCode(row.postal_code);
      if (!point) return [];
      const miles = milesApart(viewer.point, point);
      if (miles > viewer.radius) return [];
      return [[row.id, { ...row, miles }] as const];
    }),
  );
  if (near.size === 0) return [];
  const nearIds = [...near.keys()];

  /* Their public trade binders, then only the pockets holding a card
     the viewer wants. A binder that is up for trade but not public
     (should one exist) is left out: public is the line. */
  const binders = await inSlices(nearIds, (slice) =>
    admin
      .from("binders")
      .select("id, player_id")
      .in("player_id", slice)
      .eq("for_trade", true)
      .eq("is_public", true),
  );
  const ownerOf = new Map(binders.map((row) => [row.id, row.player_id]));
  /* A short want list narrows the read to its cards; a long one would
     make the URL too long, so it reads the pockets and filters here. */
  const byCard = wantedIds.length <= CARD_FILTER_MAX;
  const pockets = await inSlices([...ownerOf.keys()], (slice) => {
    const read = admin
      .from("binder_cards")
      .select("binder_id, card_id, printing_id, created_at")
      .in("binder_id", slice);
    return byCard ? read.in("card_id", wantedIds) : read;
  });
  const offers = await inSlices(nearIds, (slice) => {
    const read = admin
      .from("flares")
      .select("player_id, card_id, printing_id, created_at")
      .in("player_id", slice)
      .eq("intent", "showcase")
      .eq("status", "open")
      .is("event_id", null);
    return byCard ? read.in("card_id", wantedIds) : read;
  });

  /* Person -> card -> when it went public (the earliest showing), and
     the printing that showing names. */
  const shown = new Map<
    string,
    Map<string, { at: string; printingId: string | null }>
  >();
  const add = (
    playerId: string | null | undefined,
    cardId: string,
    at: string,
    printingId: string | null | undefined,
  ) => {
    if (!playerId || !near.has(playerId) || !wanted.has(cardId)) return;
    const cards = shown.get(playerId) ?? new Map();
    const known = cards.get(cardId);
    if (!known || at < known.at)
      cards.set(cardId, { at, printingId: printingId ?? null });
    shown.set(playerId, cards);
  };
  for (const row of pockets)
    add(ownerOf.get(row.binder_id), row.card_id, row.created_at, row.printing_id);
  for (const row of offers)
    add(row.player_id, row.card_id, row.created_at, row.printing_id);
  if (shown.size === 0) return [];

  const cardIds = [
    ...new Set([...shown.values()].flatMap((cards) => [...cards.keys()])),
  ];
  const [cardRows, printings] = await Promise.all([
    inSlices(cardIds, (slice) =>
      admin
        .from("cards")
        .select("id, exact_name, canonical_card_number")
        .in("id", slice),
    ),
    inSlices(cardIds, (slice) =>
      admin
        .from("card_printings")
        .select("id, card_id, image_url")
        .in("card_id", slice)
        .not("image_url", "is", null),
    ),
  ]);
  const nameOf = new Map(cardRows.map((row) => [row.id, row.exact_name]));
  const numberOf = new Map(
    cardRows.map((row) => [row.id, row.canonical_card_number ?? ""]),
  );
  const artOf = new Map<string, string>();
  const artOfPrinting = new Map<string, string>();
  for (const row of printings) {
    if (!row.image_url) continue;
    if (row.id) artOfPrinting.set(row.id, row.image_url);
    if (!artOf.has(row.card_id)) artOf.set(row.card_id, row.image_url);
  }

  const result: HavePerson[] = [];
  for (const [playerId, cards] of shown) {
    const person = near.get(playerId);
    if (!person) continue;
    const list: HaveCard[] = [...cards].flatMap(([cardId, showing]) => {
      const name = nameOf.get(cardId);
      if (!name) return [];
      const shownAt = showing.at;
      const askedAt = wanted.get(cardId) ?? shownAt;
      return [
        {
          cardId,
          cardName: name,
          cardNumber: numberOf.get(cardId) ?? "",
          printingId: showing.printingId,
          imageUrl:
            (showing.printingId && artOfPrinting.get(showing.printingId)) ||
            artOf.get(cardId) ||
            null,
          when: askedAt > shownAt ? askedAt : shownAt,
        },
      ];
    });
    if (list.length === 0) continue;
    list.sort((a, b) => b.when.localeCompare(a.when));
    result.push({
      player: {
        playerId,
        displayName: person.display_name,
        avatarUrl: avatarSrc(avatarPathFor(person)),
        frame: wornFrame(person),
      },
      miles: roundedMiles(person.miles),
      milesLabel: milesLabel(person.miles),
      cards: list,
      newest: list[0].when,
    });
  }

  return result.sort((a, b) => b.cards.length - a.cards.length || a.miles - b.miles);
}

/** Only what became true after a moment: the digest's "new" for side B. */
export function newSince(people: HavePerson[], sinceIso: string): HavePerson[] {
  return people.flatMap((person) => {
    const cards = person.cards.filter((card) => card.when > sinceIso);
    return cards.length > 0 ? [{ ...person, cards, newest: cards[0].when }] : [];
  });
}
