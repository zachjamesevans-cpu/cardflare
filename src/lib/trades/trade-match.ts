import "server-only";

import { sessionsForPlayers } from "@/lib/players/accounts";
import { blockedBetween } from "@/lib/players/safety";
import { doneWantKeys, wantKey } from "@/lib/players/wants";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase/admin";
import { everyRow, everyRowIn } from "@/lib/supabase/every-row";
import { catalogueKey } from "@/lib/trades/offer-lines";
import {
  planTrade,
  type MatchEntry,
  type MatchRow,
  type MatchWant,
  type TradePlan,
} from "@/lib/trades/trade-match-plan";
import { cardsOfLines } from "@/lib/trades/trade-offers";

/**
 * "Trade with Maya", read once for both platforms: the cards in her
 * binders up for trade that are on your list, and the cards of yours on
 * hers, each with the binder card an offer names (trade-match-plan.ts
 * decides). The app used to work this out from a profile read and up to
 * three binder reads, and the website from sums, so the two counted
 * differently.
 *
 * A read that fails says so. "Nothing on your Flares" is only ever said
 * when it was looked up and is true.
 */

export interface TradeMatchCard extends MatchRow {
  name: string;
  number: string;
  imageUrl: string | null;
}

export interface TradeMatch {
  get: TradeMatchCard[];
  give: TradeMatchCard[];
}

/** What somebody is still looking for: saved wants less the found ones. */
async function lookingFor(playerId: string): Promise<MatchWant[]> {
  const admin = getSupabaseAdmin();
  const [{ data, error }, done] = await Promise.all([
    admin
      .from("player_wants")
      .select("card_id, printing_id, quantity")
      .eq("player_id", playerId),
    doneWantKeys(playerId),
  ]);
  if (error) throw error;
  return (data ?? [])
    .filter((row) => !done.has(wantKey(row.card_id, row.printing_id)))
    .map((row) => ({
      cardId: row.card_id,
      printingId: row.printing_id,
      quantity: row.quantity,
    }));
}

/** The pockets of somebody's binders holding these cards. */
async function pockets(
  playerId: string,
  cardIds: string[],
  onlyForTrade: boolean,
): Promise<MatchEntry[]> {
  if (cardIds.length === 0) return [];
  const admin = getSupabaseAdmin();
  const { data: binders, error } = await admin
    .from("binders")
    .select("id, for_trade")
    .eq("player_id", playerId);
  if (error) throw error;
  const open = new Map(
    (binders ?? [])
      .filter((binder) => binder.for_trade || !onlyForTrade)
      .map((binder) => [binder.id, binder.for_trade]),
  );
  if (open.size === 0) return [];
  const read = await everyRowIn(cardIds, (slice) =>
    admin
      .from("binder_cards")
      .select("id, binder_id, card_id, printing_id, quantity")
      .in("binder_id", [...open.keys()])
      .in("card_id", slice),
  );
  if (read.error) throw read.error;
  return read.data.map((row) => ({
    entryId: row.id,
    cardId: row.card_id,
    printingId: row.printing_id,
    quantity: row.quantity,
    forTrade: open.get(row.binder_id) ?? false,
  }));
}

/** The viewer's Have list, the cards a profile marks somebody's wants against. */
async function haveList(
  playerId: string,
): Promise<{ cardId: string; printingId: string | null }[]> {
  const sessionIds = [...(await sessionsForPlayers([playerId])).keys()];
  if (sessionIds.length === 0) return [];
  const read = await everyRow(() =>
    getSupabaseAdmin()
      .from("player_cards")
      .select("card_id, printing_id")
      .in("player_session_id", sessionIds),
  );
  if (read.error) throw read.error;
  return read.data.map((row) => ({
    cardId: row.card_id,
    printingId: row.printing_id,
  }));
}

/** The two sides, without names or art: all the bar needs. */
async function plan(viewerId: string, otherId: string): Promise<TradePlan | null> {
  if (viewerId === otherId || (await blockedBetween(viewerId, otherId))) return null;
  const [myWants, theirWants, myCards] = await Promise.all([
    lookingFor(viewerId),
    lookingFor(otherId),
    haveList(viewerId),
  ]);
  const ids = (wants: MatchWant[]) => [...new Set(wants.map((want) => want.cardId))];
  const [theirEntries, myEntries] = await Promise.all([
    pockets(otherId, ids(myWants), true),
    pockets(viewerId, ids(theirWants), false),
  ]);
  return planTrade({ myWants, theirWants, theirEntries, myCards, myEntries });
}

/** How many cards each way, or null when it could not be read. */
export async function tradeMatchCounts(
  viewerId: string,
  otherId: string,
): Promise<{ have: number; want: number } | null> {
  if (!isSupabaseConfigured()) return null;
  try {
    const both = await plan(viewerId, otherId);
    return { have: both?.get.length ?? 0, want: both?.give.length ?? 0 };
  } catch (error) {
    console.error("Could not count a trade match", error);
    return null;
  }
}

export async function tradeMatch(
  viewerId: string,
  otherId: string,
): Promise<
  { ok: true; match: TradeMatch } | { ok: false; reason: "not-found" | "unavailable" }
> {
  if (!isSupabaseConfigured()) return { ok: false, reason: "unavailable" };
  try {
    const both = await plan(viewerId, otherId);
    if (!both) return { ok: false, reason: "not-found" };
    /* Theirs drawn as the copy in their binder, yours as the card they
       asked for: the picture each side already knows it by. */
    const faces = await cardsOfLines(
      [
        ...both.get.map((row) => ({
          entryId: row.entryId ?? undefined,
          quantity: row.quantity,
        })),
        ...both.give.map((row) => ({
          cardId: row.cardId,
          printingId: row.printingId,
          quantity: row.quantity,
        })),
      ],
      "all",
    );
    const drawn = (row: MatchRow, key: string): TradeMatchCard[] => {
      const face = faces.get(key);
      return face
        ? [{ ...row, name: face.name, number: face.number, imageUrl: face.imageUrl }]
        : [];
    };
    const match = {
      get: both.get.flatMap((row) => drawn(row, row.entryId ?? "")),
      give: both.give.flatMap((row) =>
        drawn(row, catalogueKey(row.cardId, row.printingId)),
      ),
    };
    /* A card that came back without a face is a read that failed. */
    if (match.get.length < both.get.length || match.give.length < both.give.length) {
      return { ok: false, reason: "unavailable" };
    }
    return { ok: true, match };
  } catch (error) {
    console.error("Could not read a trade match", error);
    return { ok: false, reason: "unavailable" };
  }
}
