import "server-only";

import { milesApart, pointForPostalCode, type Point } from "@/lib/geo/zip";
import { heldByCard, matchFor, type MatchKind } from "@/lib/matching/schema";
import { NEARBY_MATCH_NOTICES, notifyNearbyMatch } from "@/lib/notifications/notify";
import { sessionForPlayer } from "@/lib/players/accounts";
import { avatarWearFor } from "@/lib/players/equips";
import { avatarPathFor, avatarSrc } from "@/lib/players/profile-image";
import { blockedSet } from "@/lib/players/safety";
import { DEFAULT_LOCAL_RADIUS, isLocalRadius } from "@/lib/local/shared";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase/admin";
import { everyRow, everyRowIn, type PageableQuery } from "@/lib/supabase/every-row";
import type { CosmeticArtFile } from "@/lib/players/art-files";

import { askFromNoticeKey } from "./live";
import {
  distinctPeople,
  groupByCard,
  milesLabel,
  roundedMiles,
  shortMiles,
  type WantedSort,
} from "./shared";
import { wornFrame } from "@/lib/players/worn-frame";

/**
 * Nearby matching: who near you is hunting a card you will trade.
 *
 * The founder's brief, and the four lines it draws: cards on a private
 * Have list can be marked "Trade locally"; saved Flares are matched
 * quietly against those cards within the holder's radius; a match is
 * shown only to the two people in it; and nobody can browse anybody's
 * list. No tab, no feed of listings, no prices.
 *
 * THE HOLDER IS THE ONE TOLD. That is the room's rule since Milestone
 * 6 (the board tells the holder privately, the binder is never
 * broadcast) carried outside the room. The wanter hears nothing until
 * the holder taps "I have this", which opens the thread.
 *
 * WHERE PEOPLE ARE is the five-digit ZIP on the profile, resolved to a
 * centroid, on both ends. Not a device coordinate: a match is computed
 * when the other person is not online, so both anchors have to be
 * stored, and the standing rule is that a precise position is never
 * stored. Distances are centroid to centroid and rounded again for
 * display (see milesLabel), which is as coarse as "near" can be while
 * still being true.
 *
 * Everything here is computed at read time from tables that already
 * exist. The only state a match leaves behind is a notification row,
 * whose dedupe key makes a second computation free.
 */

/**
 * What the wanter said, from either place they can say it: a saved want
 * on their own list, or a Flare posted from the couch with no room
 * (`flares.player_id`). Both are "I am hunting this"; only the thread
 * they open differs.
 */
export type NearbyAsk = { kind: "want"; id: string } | { kind: "flare"; id: string };

export interface NearbyMatch {
  ask: NearbyAsk;
  /** The row on the holder's Have list that answers it. */
  haveEntryId: string;
  wanter: {
    playerId: string;
    displayName: string;
    avatarUrl: string | null;
    frame: string | null;
    ring: string | null;
    aura: string | null;
    ringArt: CosmeticArtFile | null;
    auraArt: CosmeticArtFile | null;
  };
  card: {
    cardId: string;
    cardName: string;
    cardNumber: string;
    imageUrl: string | null;
    /** How well the holder's marked cards answer the want's printing. */
    match: MatchKind;
    /** The printing they asked for, or null for any printing. */
    printingId: string | null;
  };
  /** Rounded the way the label is (roundedMiles), never the exact
      centroid-to-centroid figure, which would pin the wanter's ZIP. */
  miles: number;
  milesLabel: string;
  /** The thread already open between these two about this want, if any. */
  threadId: string | null;
  /** When the wanter asked, for "Newest". */
  when: string;
  /**
   * When this pairing became true: the later of the ask and the
   * holder's first copy of the card going on their Have list (every
   * card there is up for trade since 20261026090000). What Nearby
   * matches calls New.
   */
  matchedAt: string;
  /**
   * Why they want it, in their words: the Flare's card note, or the
   * saved want's note. What makes ten people wanting one card ten
   * different conversations - the founder: "how do you choose who to
   * message? it should have their note under it."
   */
  note: string | null;
}

/**
 * Every row for an `.in()` list, in slices and past the 1000-row cap (see
 * every-row.ts). A slice that fails is logged and left out: fewer matches
 * for a moment, never a screen that will not load.
 */
async function inSlices<T>(
  ids: string[],
  read: (slice: string[]) => PageableQuery<T>,
): Promise<T[]> {
  const { data, error } = await everyRowIn(ids, read);
  if (error) console.error("Could not read part of the nearby matches", error);
  return data;
}

/** The later of two ISO times; the first when the second is unknown. */
function laterOf(a: string, b: string | null | undefined): string {
  return b && b > a ? b : a;
}

interface Anchor {
  playerId: string;
  point: Point;
  radius: number;
}

/** A player's anchor, when they opted in and gave a ZIP. */
export async function anchorFor(playerId: string): Promise<Anchor | null> {
  const { data } = await getSupabaseAdmin()
    .from("players")
    .select("nearby_matching, postal_code, local_radius_miles")
    .eq("id", playerId)
    .maybeSingle();

  if (!data?.nearby_matching) return null;
  const point = pointForPostalCode(data.postal_code);
  if (!point) return null;
  const radius = isLocalRadius(data.local_radius_miles)
    ? data.local_radius_miles
    : DEFAULT_LOCAL_RADIUS;
  return { playerId, point, radius };
}

/** The holder's cards marked Trade locally, keyed for matching. */
async function tradeableCards(
  playerId: string,
  onlyCardIds?: string[],
): Promise<
  { id: string; cardId: string; printingId: string | null; createdAt: string | null }[]
> {
  const session = await sessionForPlayer(playerId);
  if (!session) return [];

  const { data, error } = await everyRow(() => {
    const read = getSupabaseAdmin()
      .from("player_cards")
      .select("id, card_id, printing_id, created_at")
      .eq("player_session_id", session.id)
      .eq("local_trade", true);
    /* A change to a few cards reads those few, not the whole list. */
    return onlyCardIds && onlyCardIds.length <= 150
      ? read.in("card_id", onlyCardIds)
      : read;
  });
  if (error) console.error("Could not read the holder's trade cards", error);

  return data.map((row) => ({
    id: row.id,
    cardId: row.card_id,
    printingId: row.printing_id,
    createdAt: (row as { created_at?: string | null }).created_at ?? null,
  }));
}

/**
 * Every nearby want the holder can answer.
 *
 * Read by the Feed, and by the triggers below, which notify from it.
 * Empty the moment the holder opts out or has no ZIP, whatever their
 * list says, so the toggle is the whole of the control.
 */
export async function nearbyMatchesForHolder(
  holderId: string,
  /** Restrict to these cards, for the trigger that fires when they change. */
  onlyCardIds?: string[],
): Promise<NearbyMatch[]> {
  if (!isSupabaseConfigured()) return [];

  const holder = await anchorFor(holderId);
  if (!holder) return [];

  const only = onlyCardIds ? new Set(onlyCardIds) : null;
  const cards = (await tradeableCards(holderId, onlyCardIds)).filter(
    (card) => !only || only.has(card.cardId),
  );
  if (cards.length === 0) return [];

  const admin = getSupabaseAdmin();
  const held = heldByCard(cards);
  const cardIds = [...held.keys()];

  /* Every ask for these cards, read in slices of cards, every page of
     each: it used to be the newest few hundred nationwide, taken before
     any distance was measured, so a busy card's nearby askers could be
     crowded out by far-away ones. */
  const [wants, area] = await Promise.all([
    inSlices(cardIds, (slice) =>
      admin
        .from("player_wants")
        .select("id, player_id, card_id, printing_id, created_at, note")
        .in("card_id", slice)
        .neq("player_id", holderId)
        .order("created_at", { ascending: false }),
    ),
    inSlices(cardIds, (slice) =>
      admin
        .from("flares")
        .select(
          "id, player_id, card_id, printing_id, quantity, found_quantity, created_at, card_note",
        )
        .in("card_id", slice)
        .is("event_id", null)
        .eq("status", "open")
        .eq("intent", "want")
        .neq("player_id", holderId)
        .order("created_at", { ascending: false }),
    ),
  ]);

  /* One ask per person per card: the saved want wins when both exist,
     because its thread is the one the list on their Flare tab shows. */
  const seen = new Set<string>();
  const rows: {
    ask: NearbyAsk;
    player_id: string;
    card_id: string;
    printing_id: string | null;
    created_at: string;
    note: string | null;
  }[] = [];
  for (const row of wants) {
    seen.add(`${row.player_id}:${row.card_id}`);
    rows.push({ ask: { kind: "want", id: row.id }, ...row, note: row.note ?? null });
  }
  for (const row of area) {
    if (!row.player_id || seen.has(`${row.player_id}:${row.card_id}`)) continue;
    /* Found already: nobody needs telling they could have it. */
    if ((row.found_quantity ?? 0) >= row.quantity) continue;
    seen.add(`${row.player_id}:${row.card_id}`);
    rows.push({
      ask: { kind: "flare", id: row.id },
      player_id: row.player_id,
      card_id: row.card_id,
      printing_id: row.printing_id,
      created_at: row.created_at,
      note: row.card_note ?? null,
    });
  }
  if (rows.length === 0) return [];

  /* Only wanters who opted in, and only within the holder's radius,
     measured to their profile ZIP (typed, or snapped from the phone's
     location - see savePostalCode). A wanter with no ZIP is nowhere.
     Measured directly rather than against zipsWithin's list, which
     knows only the Census table: a PO-box ZIP from the extras table is
     a real place too. Nobody blocked, in either direction. */
  const blocked = await blockedSet(holderId);
  const wanterIds = [...new Set(rows.map((row) => row.player_id))].filter(
    (id) => !blocked.has(id),
  );
  if (wanterIds.length === 0) return [];

  const wanters = await inSlices(wanterIds, (slice) =>
    admin
      .from("players")
      .select(
        "id, display_name, postal_code, nearby_matching, avatar_url, avatar_animated, tier, equipped_avatar_frame",
      )
      .in("id", slice)
      .eq("nearby_matching", true),
  );

  const near = wanters.flatMap((row) => {
    const point = pointForPostalCode(row.postal_code);
    if (!point) return [];
    const miles = milesApart(holder.point, point);
    if (miles > holder.radius) return [];
    return [{ ...row, miles }];
  });
  if (near.length === 0) return [];

  const nearById = new Map(near.map((row) => [row.id, row]));
  const usable = rows.filter((row) => nearById.has(row.player_id));
  if (usable.length === 0) return [];

  const usableCardIds = [...new Set(usable.map((row) => row.card_id))];
  const wantIds = usable.flatMap((row) =>
    row.ask.kind === "want" ? [row.ask.id] : [],
  );
  const flareIds = usable.flatMap((row) =>
    row.ask.kind === "flare" ? [row.ask.id] : [],
  );
  /* A thread is looked up by either side of the ask; both lists sliced. */
  const NONE = "00000000-0000-0000-0000-000000000000";
  const [cardRows, printings, wantThreads, flareThreads, wearMaps] = await Promise.all([
    inSlices(usableCardIds, (slice) =>
      admin
        .from("cards")
        .select("id, exact_name, canonical_card_number")
        .in("id", slice),
    ),
    inSlices(usableCardIds, (slice) =>
      admin
        .from("card_printings")
        .select("id, card_id, image_url")
        .in("card_id", slice)
        .not("image_url", "is", null),
    ),
    inSlices(wantIds.length ? wantIds : [NONE], (slice) =>
      admin
        .from("flare_threads")
        .select("id, want_id, flare_id")
        .eq("responder_player_id", holderId)
        .in("want_id", slice),
    ),
    inSlices(flareIds.length ? flareIds : [NONE], (slice) =>
      admin
        .from("flare_threads")
        .select("id, want_id, flare_id")
        .eq("responder_player_id", holderId)
        .in("flare_id", slice),
    ),
    Promise.all(
      Array.from({ length: Math.ceil(nearById.size / 150) }, (_, page) =>
        avatarWearFor([...nearById.keys()].slice(page * 150, page * 150 + 150)),
      ),
    ),
  ]);
  const wear = new Map(wearMaps.flatMap((map) => [...map.entries()]));
  const threads = [...wantThreads, ...flareThreads];

  const cardById = new Map(cardRows.map((row) => [row.id, row]));
  const artByCard = new Map<string, string>();
  const artByPrinting = new Map<string, string>();
  for (const row of printings) {
    if (row.image_url) {
      artByPrinting.set(row.id, row.image_url);
      if (!artByCard.has(row.card_id)) artByCard.set(row.card_id, row.image_url);
    }
  }
  const threadByAsk = new Map<string, string>();
  for (const row of threads) {
    if (row.want_id) threadByAsk.set(`want:${row.want_id}`, row.id);
    if (row.flare_id) threadByAsk.set(`flare:${row.flare_id}`, row.id);
  }
  const entryByCard = new Map(
    [...cards]
      .sort((a, b) => a.id.localeCompare(b.id))
      .map((card) => [card.cardId, card.id]),
  );
  /* When the holder first had each card up for trade. */
  const heldSince = new Map<string, string>();
  for (const card of cards) {
    if (!card.createdAt) continue;
    const known = heldSince.get(card.cardId);
    if (!known || card.createdAt < known) heldSince.set(card.cardId, card.createdAt);
  }

  const matches: NearbyMatch[] = [];
  for (const want of usable) {
    const kind = matchFor({ cardId: want.card_id, printingId: want.printing_id }, held);
    const card = cardById.get(want.card_id);
    const wanter = nearById.get(want.player_id);
    const haveEntryId = entryByCard.get(want.card_id);
    if (!kind || !card || !wanter || !haveEntryId) continue;

    matches.push({
      ask: want.ask,
      haveEntryId,
      wanter: {
        playerId: wanter.id,
        displayName: wanter.display_name,
        avatarUrl: avatarSrc(avatarPathFor(wanter)),
        frame: wornFrame(wanter),
        ring: wear.get(wanter.id)?.ring ?? null,
        aura: wear.get(wanter.id)?.aura ?? null,
        ringArt: wear.get(wanter.id)?.ringArt ?? null,
        auraArt: wear.get(wanter.id)?.auraArt ?? null,
      },
      card: {
        cardId: card.id,
        cardName: card.exact_name,
        cardNumber: card.canonical_card_number,
        imageUrl:
          (want.printing_id && artByPrinting.get(want.printing_id)) ||
          artByCard.get(card.id) ||
          null,
        match: kind,
        printingId: want.printing_id,
      },
      miles: roundedMiles(wanter.miles),
      milesLabel: milesLabel(wanter.miles),
      threadId: threadByAsk.get(`${want.ask.kind}:${want.ask.id}`) ?? null,
      when: want.created_at,
      matchedAt: laterOf(want.created_at, heldSince.get(want.card_id)),
      note: want.note,
    });
  }

  /* Nearest first. Every one of them: there is no cap here any more,
     because "Wanted near you" groups them by card and pages the cards,
     and a cap is how the hundred-and-first person went unreachable. */
  return matches.sort((a, b) => a.miles - b.miles);
}

/** One card of yours and everybody near you who wants it. */
export interface WantedGroup {
  card: NearbyMatch["card"];
  haveEntryId: string;
  people: NearbyMatch[];
  nearestLabel: string;
}

/** The Feed's card: the top few cards, with a few faces each. */
export interface WantedSummary {
  totalPeople: number;
  totalCards: number;
  groups: {
    card: NearbyMatch["card"];
    count: number;
    nearestLabel: string;
    faces: NearbyMatch["wanter"][];
  }[];
}

function asGroup(group: { people: NearbyMatch[]; nearest: number }): WantedGroup {
  const first = group.people[0];
  return {
    card: first.card,
    haveEntryId: first.haveEntryId,
    people: group.people,
    nearestLabel: milesLabel(group.nearest),
  };
}

/** What the Feed shows: the three most wanted cards, three faces each. */
export function wantedSummaryOf(matches: NearbyMatch[]): WantedSummary {
  const groups = groupByCard(matches, "most");
  return {
    totalPeople: distinctPeople(matches),
    totalCards: groups.length,
    groups: groups.slice(0, 3).map((group) => ({
      card: group.people[0].card,
      count: group.people.length,
      nearestLabel: milesLabel(group.nearest),
      faces: group.people.slice(0, 3).map((person) => person.wanter),
    })),
  };
}

/** How many cards one page of "Wanted near you" carries. */
export const WANTED_PAGE = 12;

/**
 * The "Wanted near you" screen: a page of cards, each with everybody
 * near the holder who wants it. Computed at read time, so a Flare taken
 * down or a want removed is simply not there on the next read - the
 * founder: "it needs to be 'live'."
 */
export async function wantedNearYou(
  holderId: string,
  sort: WantedSort,
  offset = 0,
  /** Cards per page; the website asks for several pages at once. */
  limit = WANTED_PAGE,
): Promise<{
  groups: WantedGroup[];
  totalPeople: number;
  totalCards: number;
  nextOffset: number | null;
}> {
  const matches = await nearbyMatchesForHolder(holderId);
  const groups = groupByCard(matches, sort);
  const page = groups.slice(offset, offset + limit).map(asGroup);
  const next = offset + limit;
  return {
    groups: page,
    totalPeople: distinctPeople(matches),
    totalCards: groups.length,
    nextOffset: next < groups.length ? next : null,
  };
}

/**
 * How many people nearby want each of the holder's tradeable cards, by
 * card id: what a binder up for trade shows its owner as "3 of these
 * are wanted nearby", with those pockets ringed. The same matches the
 * Feed's "Wanted near you" reads, so the two never disagree, and empty
 * the moment the holder opts out or has no ZIP.
 */
export async function wantedCountsForHolder(
  holderId: string,
): Promise<Record<string, number>> {
  const matches = await nearbyMatchesForHolder(holderId);
  const people = new Map<string, Set<string>>();
  for (const match of matches) {
    const who = people.get(match.card.cardId) ?? new Set<string>();
    who.add(match.wanter.playerId);
    people.set(match.card.cardId, who);
  }
  return Object.fromEntries([...people].map(([cardId, who]) => [cardId, who.size]));
}

/** Only the cards a binder holds: what its "wanted nearby" line counts. */
export function wantedInBinder(
  counts: Record<string, number>,
  cardIds: readonly string[],
): Record<string, number> {
  const held = new Set(cardIds);
  return Object.fromEntries(
    Object.entries(counts).filter(([cardId, people]) => held.has(cardId) && people > 0),
  );
}

/**
 * The asks this holder already has a notice about. A notice is keyed on
 * the Have row as well as the ask, so a second printing of the same card
 * would otherwise ring again about the same person.
 */
async function alreadyTold(holderId: string): Promise<Set<string>> {
  const { data, error } = await getSupabaseAdmin()
    .from("notifications")
    .select("dedupe_key")
    .eq("player_id", holderId)
    .eq("kind", "nearby-match")
    .order("created_at", { ascending: false })
    .limit(500);
  /* Unread, the notice's own key still stops an exact repeat. */
  if (error) return new Set();
  return new Set(
    (data ?? []).flatMap((row) => {
      const parsed = askFromNoticeKey(row.dedupe_key);
      return parsed ? [`${parsed.ask.kind}:${parsed.ask.id}`] : [];
    }),
  );
}

/** Tells the holder about every match on their list that has not been told yet. */
async function tellHolder(holderId: string, onlyCardIds?: string[]): Promise<void> {
  /* No per-match rows: the daily digest is the one notice (notify.ts). */
  if (!NEARBY_MATCH_NOTICES) return;
  const matches = await nearbyMatchesForHolder(holderId, onlyCardIds);
  if (matches.length === 0) return;
  const told = await alreadyTold(holderId);
  for (const match of matches) {
    /* Already talking about it: no need to ring again. */
    if (match.threadId) continue;
    if (told.has(`${match.ask.kind}:${match.ask.id}`)) continue;
    await notifyNearbyMatch({
      holderId,
      askKey: `${match.ask.kind}:${match.ask.id}`,
      haveEntryId: match.haveEntryId,
      wanterId: match.wanter.playerId,
      wanterName: match.wanter.displayName,
      cardName: match.card.cardName,
      milesLabel: shortMiles(match.miles),
    });
  }
}

/**
 * The holder marked cards, or switched matching on: look now. One call for
 * a whole binder, not one per card: each look reads everybody nearby.
 *
 * Fire and forget from the caller; the save already landed, and the
 * dedupe key means a repeat is free.
 */
export async function afterHolderChanged(
  holderId: string,
  onlyCardIds?: string[],
): Promise<void> {
  if (!isSupabaseConfigured() || !NEARBY_MATCH_NOTICES) return;
  try {
    await tellHolder(holderId, onlyCardIds);
  } catch (error) {
    console.error("Could not look for nearby matches", error);
  }
}

/**
 * A player's ZIP was set or changed: look both ways from the new place.
 *
 * As a holder, their marked cards against the wants near them now; as
 * a wanter, each thing they are hunting against the holders near them
 * now. Without this, the usual order - switch matching on, then type
 * the ZIP - scanned from nowhere and never again, and everything saved
 * before the ZIP never rang anybody. The dedupe keys make a repeat free.
 */
export async function afterLocationChanged(playerId: string): Promise<void> {
  if (!isSupabaseConfigured() || !NEARBY_MATCH_NOTICES) return;
  await afterHolderChanged(playerId);
  try {
    const admin = getSupabaseAdmin();
    const [{ data: wants }, { data: area }] = await Promise.all([
      admin.from("player_wants").select("card_id").eq("player_id", playerId).limit(200),
      admin
        .from("flares")
        .select("card_id")
        .eq("player_id", playerId)
        .is("event_id", null)
        .eq("status", "open")
        .eq("intent", "want")
        .limit(200),
    ]);
    const cardIds = new Set(
      [...(wants ?? []), ...(area ?? [])].map((row) => row.card_id),
    );
    for (const cardId of cardIds) await afterWantSaved(playerId, cardId);
  } catch (error) {
    console.error("Could not look for holders from a new ZIP", error);
  }
}

/**
 * Somebody saved a Flare: find the holders near them who marked that
 * card, and tell each of those holders. The wanter is told nothing.
 */
export async function afterWantSaved(wanterId: string, cardId: string): Promise<void> {
  /* Only ever told holders; nothing to tell while the rows are off. */
  if (!isSupabaseConfigured() || !NEARBY_MATCH_NOTICES) return;
  try {
    const wanter = await anchorFor(wanterId);
    if (!wanter) return;

    const admin = getSupabaseAdmin();

    /* Every marked copy of this card, whoever holds it, then down to
       the holders who opted in and are within THEIR radius of here. */
    const { data: entries, error } = await everyRow(() =>
      admin
        .from("player_cards")
        .select("player_session_id")
        .eq("card_id", cardId)
        .eq("local_trade", true),
    );
    if (error) console.error("Could not read everybody holding a card", error);
    const sessionIds = [...new Set(entries.map((row) => row.player_session_id))];
    if (sessionIds.length === 0) return;

    const sessions = await inSlices(sessionIds, (slice) =>
      admin
        .from("player_sessions")
        .select("player_id")
        .in("id", slice)
        .not("player_id", "is", null),
    );
    const holderIds = [
      ...new Set(sessions.flatMap((row) => (row.player_id ? [row.player_id] : []))),
    ].filter((id) => id !== wanterId);
    if (holderIds.length === 0) return;

    const holders = await inSlices(holderIds, (slice) =>
      admin
        .from("players")
        .select("id, postal_code, local_radius_miles")
        .in("id", slice)
        .eq("nearby_matching", true),
    );

    for (const holder of holders) {
      const point = pointForPostalCode(holder.postal_code);
      if (!point) continue;
      const radius = isLocalRadius(holder.local_radius_miles)
        ? holder.local_radius_miles
        : DEFAULT_LOCAL_RADIUS;
      if (milesApart(point, wanter.point) > radius) continue;
      await tellHolder(holder.id, [cardId]);
    }
  } catch (error) {
    console.error("Could not look for holders of a saved Flare", error);
  }
}
