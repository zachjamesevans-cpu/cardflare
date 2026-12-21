import "server-only";

import { conversationIdFor } from "@/lib/local/pairs";
import { notifyTradeCheck } from "@/lib/notifications/notify";
import { blockedBetween } from "@/lib/players/safety";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase/admin";
import { everyRow } from "@/lib/supabase/every-row";
import type { TradeOfferRow } from "@/lib/supabase/types";

/**
 * Agreed offers nobody confirmed, asked about once each.
 *
 * Two people agree an offer in chat, meet, swap the cards and go home.
 * Nothing counts until one of them says so, and the chat they would say
 * it in is closed by then. So the day after, both are asked.
 */

const HOUR_MS = 60 * 60 * 1000;
/** Long enough to have slept on it: an evening's offer is asked about the
    next afternoon, a morning's is left until the day after. */
export const ASK_AFTER_MS = 12 * HOUR_MS;
/** Past a week it is not a question worth a push, and the first run must
    not ask about every offer ever agreed. */
export const ASK_WITHIN_MS = 7 * 24 * HOUR_MS;
/** Stop starting new offers this far into the run; maxDuration is 60s. */
const TIME_BUDGET_MS = 45 * 1000;
const AT_ONCE = 5;

export interface TradeCheckRun {
  offers: number;
  asked: number;
  truncated: boolean;
}

export async function askAboutAgreedOffers(
  now: number = Date.now(),
): Promise<TradeCheckRun> {
  const run: TradeCheckRun = { offers: 0, asked: 0, truncated: false };
  if (!isSupabaseConfigured()) return run;
  const admin = getSupabaseAdmin();

  /* `*`, because trade_id came later than the table: before its migration
     naming it would refuse the whole read. */
  const { data, error } = await everyRow<TradeOfferRow>(() =>
    admin
      .from("trade_offers")
      .select("*")
      .eq("status", "agreed")
      .gte("updated_at", new Date(now - ASK_WITHIN_MS).toISOString())
      .lte("updated_at", new Date(now - ASK_AFTER_MS).toISOString()),
  );
  if (error) {
    /* 42P01: the offers table is not there yet, so there are no offers. */
    if (error.code !== "42P01" && error.code !== "PGRST205") {
      console.error("Could not list the agreed offers", error);
    }
    return run;
  }

  const waiting = onePerPair(data.filter((offer) => !offer.trade_id));
  run.offers = waiting.length;

  const started = Date.now();
  for (let at = 0; at < waiting.length; at += AT_ONCE) {
    if (Date.now() - started >= TIME_BUDGET_MS) {
      run.truncated = true;
      break;
    }
    const asked = await Promise.all(
      waiting.slice(at, at + AT_ONCE).map((offer) => askBoth(offer)),
    );
    run.asked += asked.reduce((sum, count) => sum + count, 0);
  }
  return run;
}

/** Two people who agreed several offers are asked about the newest. */
function onePerPair(offers: TradeOfferRow[]): TradeOfferRow[] {
  const newest = new Map<string, TradeOfferRow>();
  for (const offer of offers) {
    const pair = [offer.proposer_id, offer.receiver_id].sort().join(":");
    const held = newest.get(pair);
    if (!held || Date.parse(offer.updated_at) > Date.parse(held.updated_at)) {
      newest.set(pair, offer);
    }
  }
  return [...newest.values()];
}

/** Asks both sides of one offer. Returns how many were newly asked. */
async function askBoth(offer: TradeOfferRow): Promise<number> {
  try {
    const { proposer_id: a, receiver_id: b } = offer;
    if (await blockedBetween(a, b)) return 0;
    if (await spokeOfTrade(a, b, offer.updated_at)) return 0;

    const [{ data: people }, threadId] = await Promise.all([
      getSupabaseAdmin().from("players").select("id, display_name").in("id", [a, b]),
      conversationIdFor(offer.thread_id),
    ]);
    const nameOf = (id: string) => people?.find((row) => row.id === id)?.display_name;
    const [nameA, nameB] = [nameOf(a), nameOf(b)];
    if (!nameA || !nameB) return 0;

    const ask = (playerId: string, otherId: string, otherName: string) =>
      notifyTradeCheck({
        offerId: offer.id,
        threadId: threadId ?? offer.thread_id,
        playerId,
        otherId,
        otherName,
      });
    const told = await Promise.all([ask(a, b, nameB), ask(b, a, nameA)]);
    return told.filter(Boolean).length;
  } catch (caught) {
    console.error("Could not ask about an agreed offer", caught);
    return 0;
  }
}

/**
 * Whether the two have recorded any trade with each other since they
 * agreed, in the chat or in a room. One that is waiting for an answer, or
 * that somebody said did not happen, counts: they have already been asked
 * and the question is answered or in hand. A read that fails counts too,
 * because asking about a trade they just confirmed is worse than silence.
 */
async function spokeOfTrade(a: string, b: string, since: string): Promise<boolean> {
  const admin = getSupabaseAdmin();
  const { data: sessions, error: sessionError } = await admin
    .from("player_sessions")
    .select("id, player_id")
    .in("player_id", [a, b]);
  if (sessionError) return true;
  /* A room trade names sessions; a chat trade names the accounts. */
  const accountOf = new Map((sessions ?? []).map((row) => [row.id, row.player_id]));
  const seats = [...accountOf.keys()].join(",");

  const either = [
    `requester_player_id.in.(${a},${b})`,
    `holder_player_id.in.(${a},${b})`,
    ...(seats
      ? [`requester_session_id.in.(${seats})`, `holder_session_id.in.(${seats})`]
      : []),
  ].join(",");
  const { data: trades, error } = await admin
    .from("trades")
    .select(
      "id, requester_player_id, holder_player_id, requester_session_id, holder_session_id",
    )
    .gte("confirmed_at", since)
    .or(either);
  if (error) {
    console.error("Could not read a pair's trades", error);
    return true;
  }

  return (trades ?? []).some((trade) => {
    const sides = [
      trade.requester_player_id ?? accountOf.get(trade.requester_session_id ?? ""),
      trade.holder_player_id ?? accountOf.get(trade.holder_session_id ?? ""),
    ];
    return sides.includes(a) && sides.includes(b);
  });
}
