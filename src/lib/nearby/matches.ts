import "server-only";

import { printingLabel } from "@/lib/cards/schema";
import { avatarWearFor } from "@/lib/players/equips";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase/admin";
import { everyRowIn } from "@/lib/supabase/every-row";

import { haveNearYou } from "./have-near-you";
import { nearbyMatchesForHolder } from "./matching";
import {
  matchesPage,
  mergeMatches,
  newSinceFrom,
  type MatchFace,
  type NearbyMatchesPage,
  type Pairing,
  type RankedPerson,
} from "./matches-rank";

/**
 * NEARBY MATCHES (2026-12-26): one ranked list of people near you who
 * match you, either or both ways. Agreed with the founder after a
 * design review, in place of the two tabs of "Near you".
 *
 * Nothing new is matched here. Both halves are the existing reads, with
 * every fence they already keep (the nearby switch on both ends, a ZIP,
 * the viewer's radius, blocks either way, public binders only):
 *
 * - WANT: people near you hunting a card on your Have list
 *   (nearbyMatchesForHolder, matching.ts);
 * - HAVE: people near you whose public trade binders or open "I have
 *   this" Flares hold a card you want (haveNearYou, have-near-you.ts).
 *
 * They are merged per person (both = mutual) and ranked in
 * matches-rank.ts. "Matched at" is what each half already knows:
 *
 * - want side: the later of the ask's created_at (the saved want or the
 *   Flare) and the holder's first copy of the card on their Have list
 *   (player_cards.created_at; every card there is up for trade);
 * - have side: the later of the viewer's want (the earliest saved want
 *   or open Flare for the card) and the card going public (the binder
 *   pocket's or the offering Flare's created_at). A binder switched to
 *   public or up for trade later has no timestamp of its own, so the
 *   pocket's time stands in.
 *
 * NEW is matched after `players.nearby_matches_seen_at` (migration
 * 20261226120000), set when the player opens the list. Until that
 * column exists, or for somebody who never opened it, the last 24 hours.
 *
 * The daily digest (notifications/nearby-digest.ts) reads this same
 * list, so the push and the screen can never disagree about who is a
 * two-way trade.
 */

const PRINTING_COLUMNS =
  "id, card_id, set_code, set_name, printing_label, variant_type, rarity, printing_name, is_promo, image_url";

/** When the player last opened Nearby matches; undefined when the column is missing. */
export async function matchesSeenAt(
  playerId: string,
): Promise<string | null | undefined> {
  const { data, error } = await getSupabaseAdmin()
    .from("players")
    .select("nearby_matches_seen_at" as "id")
    .eq("id", playerId)
    .maybeSingle();
  if (error) return undefined;
  const row = data as unknown as { nearby_matches_seen_at?: string | null } | null;
  return row?.nearby_matches_seen_at ?? null;
}

/** Opened the list: everything on it is Earlier from now. False before the migration. */
export async function markMatchesSeen(
  playerId: string,
  now: Date = new Date(),
): Promise<boolean> {
  if (!isSupabaseConfigured()) return false;
  const { error } = await getSupabaseAdmin()
    .from("players")
    .update({ nearby_matches_seen_at: now.toISOString() } as never)
    .eq("id", playerId);
  if (error) {
    /* The column is not there yet: newness stays the last 24 hours. */
    if (!/nearby_matches_seen_at/.test(error.message ?? "")) {
      console.error("Could not mark Nearby matches seen", error);
    }
    return false;
  }
  return true;
}

/** The pair's one conversation (the direct thread) with each of these people. */
async function directThreadsWith(
  viewerId: string,
  playerIds: string[],
): Promise<Map<string, string>> {
  const threads = new Map<string, string>();
  if (playerIds.length === 0) return threads;
  const admin = getSupabaseAdmin();
  const [mine, theirs] = await Promise.all([
    everyRowIn(playerIds, (slice) =>
      admin
        .from("flare_threads")
        .select("id, author_player_id, responder_player_id")
        .is("flare_id", null)
        .is("want_id", null)
        .eq("author_player_id", viewerId)
        .in("responder_player_id", slice),
    ),
    everyRowIn(playerIds, (slice) =>
      admin
        .from("flare_threads")
        .select("id, author_player_id, responder_player_id")
        .is("flare_id", null)
        .is("want_id", null)
        .eq("responder_player_id", viewerId)
        .in("author_player_id", slice),
    ),
  ]);
  for (const row of [...mine.data, ...theirs.data]) {
    const other =
      row.author_player_id === viewerId
        ? row.responder_player_id
        : row.author_player_id;
    if (other && !threads.has(other)) threads.set(other, row.id);
  }
  return threads;
}

/** Printing labels ("OP09 · SEC · Alt art") for the printings named. */
async function labelsFor(
  printingIds: string[],
  nameOf: Map<string, string>,
): Promise<Map<string, string>> {
  const labels = new Map<string, string>();
  if (printingIds.length === 0) return labels;
  const { data } = await everyRowIn(printingIds, (slice) =>
    getSupabaseAdmin().from("card_printings").select(PRINTING_COLUMNS).in("id", slice),
  );
  for (const row of data) {
    const label = printingLabel(
      {
        id: row.id,
        setCode: row.set_code,
        setName: row.set_name,
        printingLabel: row.printing_label,
        variantType: row.variant_type,
        rarity: row.rarity,
        printingName: row.printing_name,
        isPromo: row.is_promo,
        imageUrl: row.image_url,
      },
      nameOf.get(row.card_id),
    );
    if (label) labels.set(row.id, label);
  }
  return labels;
}

/** Everybody near this player who matches them, ranked. Empty with Nearby off. */
export async function nearbyMatchesFor(
  viewerId: string,
  now: Date = new Date(),
): Promise<RankedPerson[]> {
  if (!isSupabaseConfigured()) return [];

  const [wanted, holders, seenAt] = await Promise.all([
    nearbyMatchesForHolder(viewerId).catch((error) => {
      console.error("Could not read who wants your cards", error);
      return [];
    }),
    haveNearYou(viewerId).catch((error) => {
      console.error("Could not read who has your wants", error);
      return [];
    }),
    matchesSeenAt(viewerId),
  ]);
  if (wanted.length === 0 && holders.length === 0) return [];

  const wearing = new Set(wanted.map((match) => match.wanter.playerId));
  const bare = [
    ...new Set(
      holders.map((person) => person.player.playerId).filter((id) => !wearing.has(id)),
    ),
  ];
  const people = [
    ...new Set([...wearing, ...holders.map((person) => person.player.playerId)]),
  ];
  const nameOf = new Map<string, string>();
  for (const match of wanted) nameOf.set(match.card.cardId, match.card.cardName);
  for (const person of holders)
    for (const card of person.cards) nameOf.set(card.cardId, card.cardName);
  const printingIds = [
    ...new Set(
      [
        ...wanted.map((match) => match.card.printingId),
        ...holders.flatMap((person) => person.cards.map((card) => card.printingId)),
      ].filter((id): id is string => Boolean(id)),
    ),
  ];

  const [wear, threads, labels] = await Promise.all([
    avatarWearFor(bare),
    directThreadsWith(viewerId, people),
    labelsFor(printingIds, nameOf),
  ]);

  const wantPairings: Pairing[] = wanted.map((match) => ({
    player: match.wanter,
    miles: match.miles,
    note: match.note,
    card: {
      cardId: match.card.cardId,
      printingId: match.card.printingId ?? null,
      cardName: match.card.cardName,
      cardNumber: match.card.cardNumber,
      printingLabel: match.card.printingId
        ? (labels.get(match.card.printingId) ?? null)
        : null,
      imageUrl: match.card.imageUrl,
      matchedAt: match.matchedAt ?? match.when,
    },
  }));
  const havePairings: Pairing[] = holders.flatMap((person) => {
    const worn = wear.get(person.player.playerId);
    const player: MatchFace = {
      ...person.player,
      ring: worn?.ring ?? null,
      aura: worn?.aura ?? null,
      ringArt: worn?.ringArt ?? null,
      auraArt: worn?.auraArt ?? null,
    };
    return person.cards.map((card) => ({
      player,
      miles: person.miles,
      card: {
        cardId: card.cardId,
        printingId: card.printingId ?? null,
        cardName: card.cardName,
        cardNumber: card.cardNumber ?? "",
        printingLabel: card.printingId ? (labels.get(card.printingId) ?? null) : null,
        imageUrl: card.imageUrl,
        matchedAt: card.when,
      },
    }));
  });

  return mergeMatches({
    wants: wantPairings,
    has: havePairings,
    since: newSinceFrom(seenAt, now),
    threads,
  });
}

/** The API's answer; `summary` for the Nearby row (counts and faces, no people). */
export async function nearbyMatchesPage(
  viewerId: string,
  summary = false,
): Promise<NearbyMatchesPage> {
  return matchesPage(await nearbyMatchesFor(viewerId), summary);
}
