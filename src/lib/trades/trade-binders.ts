import "server-only";

import { z } from "zod";

import {
  adjustBinderCard,
  listBinders,
  tradeBinderFor,
  tradeHoldings,
} from "@/lib/binder/binder";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase/admin";
import { planGave } from "./logged-schema";
import type { ReceivedCard } from "./closure-plan";
import { swapMoves } from "./offer-lines";
import { keepClosures, openClosures, undoClosures } from "./trade-closures";

/**
 * A confirmed trade moves the cards in the binders (2026-12-02). The
 * founder: "once i log and complete a trade with someone, that card
 * gets removed from my binder right?"
 *
 * The moment the second side confirms:
 *   * each card a side gave comes out of their binder: out of the exact
 *     binder entry when the trade came from an offer, otherwise out of
 *     their binders up for trade, first one first (the logged-trade
 *     rule, `planGave`). A card that is in none of them is left alone;
 *   * each card a side got waits for them to say which binder it goes
 *     in, one tap, their trade binder picked for them.
 *
 * Every move is a row in trade_binder_moves, so the conversation can say
 * what happened and Undo puts back exactly what came out. Each answer
 * claims its rows with a conditional update first, so a double tap
 * cannot move a card twice.
 *
 * A room's trade moves them the same way (2026-12-21). It names room
 * sessions rather than accounts, so the account behind each is looked up
 * here; a guest has no binders, and only the other side's move.
 *
 * Before the migration (20261202120000) has run, nothing moves and the
 * trade confirms exactly as before: 42P01 / 42703 read as "not yet".
 */

const notYet = (error: { code?: string } | null) =>
  error?.code === "42P01" || error?.code === "42703";

/** What the conversation shows one side about a confirmed trade's binders. */
export interface TradeBinderState {
  /** Cards that came out of the viewer's binders, still undoable. */
  out: { name: string; quantity: number; binderName: string }[];
  /** Cards the viewer got, waiting for a binder. */
  in: { name: string; quantity: number }[];
  /** Cards the trade marked found on the viewer's Flares, still undoable. */
  found: { name: string; quantity: number }[];
  /** The viewer's binders, when something is waiting to go in one. */
  binders: { id: string; name: string }[];
  /** The binder picked for them: their default trade binder. */
  addTo: string | null;
}

interface Line {
  /** The account that gave it; null for a guest or somebody not named. */
  giver: string | null;
  receiver: string | null;
  cardId: string;
  printingId: string | null;
  quantity: number;
  /** The giver's binder it comes out of, when an offer said which. */
  binderId: string | null;
}

interface SettledTrade {
  id: string;
  card_id: string;
  printing_id: string | null;
  quantity: number;
  requester_player_id: string | null;
  holder_player_id: string | null;
  requester_session_id: string | null;
  holder_session_id: string | null;
  flare_id: string | null;
}

const TRADE_COLUMNS =
  "id, card_id, printing_id, quantity, requester_player_id, holder_player_id, requester_session_id, holder_session_id, flare_id";

/** The two accounts of a trade: named on it, or behind its room sessions. */
async function sidesOf(
  trade: SettledTrade,
): Promise<{ requester: string | null; holder: string | null }> {
  const sessionIds = [
    !trade.requester_player_id && trade.requester_session_id,
    !trade.holder_player_id && trade.holder_session_id,
  ].filter((id): id is string => Boolean(id));
  const { data: sessions } =
    sessionIds.length > 0
      ? await getSupabaseAdmin()
          .from("player_sessions")
          .select("id, player_id")
          .in("id", sessionIds)
      : { data: [] };
  const accountOf = (sessionId: string | null) =>
    (sessionId &&
      (sessions ?? []).find((session) => session.id === sessionId)?.player_id) ||
    null;
  return {
    requester: trade.requester_player_id ?? accountOf(trade.requester_session_id),
    holder: trade.holder_player_id ?? accountOf(trade.holder_session_id),
  };
}

/** Who gave what, from the offer "We swapped" named, else the trade row. */
async function linesOf(trade: SettledTrade): Promise<Line[]> {
  const admin = getSupabaseAdmin();
  const { data: offer, error } = await admin
    .from("trade_offers")
    .select("proposer_id, receiver_id, proposer_gets, receiver_gets")
    .eq("trade_id", trade.id)
    .eq("status", "agreed")
    .limit(1)
    .maybeSingle();
  if (error && !notYet(error)) console.error("Could not read the swap's offer", error);

  if (offer) {
    /* Both ways (2026-12-03): what the proposer gets leaves the
       receiver's binders and the other way round. A catalogue card
       asked for names no entry, so it is looked for in the giver's
       binders up for trade, as a logged trade's card is. */
    const entryIds = [...offer.proposer_gets, ...offer.receiver_gets].flatMap((line) =>
      line.entryId ? [line.entryId] : [],
    );
    const { data: entries } = entryIds.length
      ? await admin
          .from("binder_cards")
          .select("id, binder_id, card_id, printing_id, quantity")
          .in("id", entryIds)
      : { data: [] };
    const byId = new Map((entries ?? []).map((entry) => [entry.id, entry]));
    return swapMoves(offer, byId);
  }

  const { requester, holder } = await sidesOf(trade);
  /* One person in both chairs (two sessions, one account) moves nothing. */
  if ((!requester && !holder) || requester === holder) return [];
  /* The requester got the card, except on a showcase, where they let it go. */
  let showcase = false;
  if (trade.flare_id) {
    const { data: flare } = await admin
      .from("flares")
      .select("intent")
      .eq("id", trade.flare_id)
      .maybeSingle();
    showcase = flare?.intent === "showcase";
  }
  const receiver = showcase ? holder : requester;
  const giver = showcase ? requester : holder;
  return [
    {
      giver,
      receiver,
      cardId: trade.card_id,
      printingId: trade.printing_id,
      quantity: trade.quantity,
      binderId: null,
    },
  ];
}

async function displayName(playerId: string): Promise<string> {
  const { data } = await getSupabaseAdmin()
    .from("players")
    .select("display_name")
    .eq("id", playerId)
    .maybeSingle();
  return data?.display_name ?? "Player";
}

/**
 * Moves the binders for a trade that was just confirmed. Called by the
 * confirmation; exactly one caller gets past the claim on
 * binder_settled_at. Best effort: the trade is confirmed whatever
 * happens here, and a binder that could not be touched is a log line.
 */
export async function settleTradeBinders(tradeId: string): Promise<void> {
  if (!isSupabaseConfigured()) return;
  const admin = getSupabaseAdmin();
  const now = new Date().toISOString();

  const { data: trade, error } = await admin
    .from("trades")
    .update({ binder_settled_at: now })
    .eq("id", tradeId)
    .is("binder_settled_at", null)
    .not("acknowledged_at", "is", null)
    .select(TRADE_COLUMNS)
    .maybeSingle();
  if (error) {
    if (!notYet(error)) console.error("Could not claim the trade's binders", error);
    return;
  }
  if (!trade) return;

  try {
    const lines = await linesOf(trade);
    const names = new Map<string, string>();
    const nameFor = async (playerId: string) => {
      if (!names.has(playerId)) names.set(playerId, await displayName(playerId));
      return names.get(playerId)!;
    };

    const rows: {
      trade_id: string;
      player_id: string;
      kind: "out" | "in";
      card_id: string;
      printing_id: string | null;
      quantity: number;
      binder_id: string | null;
      done_at: string | null;
    }[] = [];

    for (const line of lines) {
      const giver = line.giver;
      const giverName = giver ? await nameFor(giver) : "";
      const plan = !giver
        ? []
        : line.binderId
          ? [
              {
                binder_id: line.binderId,
                card_id: line.cardId,
                printing_id: line.printingId,
                delta: -line.quantity,
              },
            ]
          : planGave(
              await tradeHoldings(giver, line.cardId),
              line.cardId,
              line.printingId,
              line.quantity,
            );
      for (const change of plan) {
        if (!giver) continue;
        const applied = await adjustBinderCard(giver, giverName, {
          binderId: change.binder_id,
          cardId: change.card_id,
          printingId: change.printing_id,
          delta: change.delta,
        });
        if (applied < 0) {
          rows.push({
            trade_id: trade.id,
            player_id: giver,
            kind: "out",
            card_id: change.card_id,
            printing_id: change.printing_id,
            quantity: Math.min(99, -applied),
            binder_id: change.binder_id,
            done_at: now,
          });
        }
      }
      if (!line.receiver) continue;
      rows.push({
        trade_id: trade.id,
        player_id: line.receiver,
        kind: "in",
        card_id: line.cardId,
        printing_id: line.printingId,
        quantity: Math.min(99, line.quantity),
        binder_id: null,
        done_at: null,
      });
    }

    if (rows.length > 0) {
      const { error: writeError } = await admin.from("trade_binder_moves").insert(rows);
      if (writeError)
        console.error("Could not note the trade's binder moves", writeError);
    }
  } catch (caught) {
    console.error("Could not move the binders for a trade", caught);
  }
}

/**
 * What each account got in a trade, for closing what they were looking
 * for. Read off the 'in' lines the binders just wrote, because a binder
 * entry that gave its last copy is gone and the offer can no longer name
 * it; worked out afresh only when there are none.
 */
export async function receivedIn(
  tradeId: string,
): Promise<(ReceivedCard & { playerId: string })[]> {
  const admin = getSupabaseAdmin();
  const { data: moves } = await admin
    .from("trade_binder_moves")
    .select("player_id, card_id, printing_id, quantity")
    .eq("trade_id", tradeId)
    .eq("kind", "in");
  if (moves && moves.length > 0) {
    return moves.map((move) => ({
      playerId: move.player_id,
      cardId: move.card_id,
      printingId: move.printing_id,
      copies: move.quantity,
    }));
  }
  const { data: trade } = await admin
    .from("trades")
    .select(TRADE_COLUMNS)
    .eq("id", tradeId)
    .maybeSingle();
  if (!trade) return [];
  return (await linesOf(trade)).flatMap((line) =>
    line.receiver
      ? [
          {
            playerId: line.receiver,
            cardId: line.cardId,
            printingId: line.printingId,
            copies: line.quantity,
          },
        ]
      : [],
  );
}

/** The viewer's open binder lines for one trade, named. */
export async function tradeBinderState(
  tradeId: string,
  viewerId: string,
): Promise<TradeBinderState | null> {
  if (!isSupabaseConfigured()) return null;
  const admin = getSupabaseAdmin();
  const [{ data, error }, closures] = await Promise.all([
    admin
      .from("trade_binder_moves")
      .select("kind, card_id, quantity, binder_id")
      .eq("trade_id", tradeId)
      .eq("player_id", viewerId)
      .is("closed_at", null),
    openClosures(tradeId, viewerId),
  ]);
  if (error) {
    if (!notYet(error)) console.error("Could not read the trade's binder moves", error);
    return null;
  }
  const moves = data ?? [];
  if (moves.length === 0 && closures.length === 0) return null;

  const cardIds = [
    ...new Set([
      ...moves.map((move) => move.card_id),
      ...closures.map((closure) => closure.cardId),
    ]),
  ];
  const binderIds = [
    ...new Set(moves.flatMap((move) => (move.binder_id ? [move.binder_id] : []))),
  ];
  const waiting = moves.some((move) => move.kind === "in");
  const [{ data: cards }, { data: binders }, mine] = await Promise.all([
    admin.from("cards").select("id, exact_name").in("id", cardIds),
    binderIds.length
      ? admin.from("binders").select("id, name").in("id", binderIds)
      : Promise.resolve({ data: [] as { id: string; name: string }[] }),
    waiting ? listBinders(viewerId, viewerId) : Promise.resolve([]),
  ]);
  const cardName = new Map((cards ?? []).map((card) => [card.id, card.exact_name]));
  const binderName = new Map((binders ?? []).map((binder) => [binder.id, binder.name]));

  return {
    out: moves
      .filter((move) => move.kind === "out")
      .map((move) => ({
        name: cardName.get(move.card_id) ?? "Card",
        quantity: move.quantity,
        binderName: (move.binder_id && binderName.get(move.binder_id)) || "your binder",
      })),
    in: moves
      .filter((move) => move.kind === "in")
      .map((move) => ({
        name: cardName.get(move.card_id) ?? "Card",
        quantity: move.quantity,
      })),
    found: closures.map((closure) => ({
      name: cardName.get(closure.cardId) ?? "Card",
      quantity: closure.copies,
    })),
    binders: mine.map((binder) => ({ id: binder.id, name: binder.name })),
    addTo:
      mine.find((binder) => binder.isDefault)?.id ??
      mine.find((binder) => binder.forTrade)?.id ??
      null,
  };
}

export type TradeBinderAction =
  | { action: "undo" }
  | { action: "add"; binderId: string | null }
  | { action: "skip" }
  | { action: "ok" };

/** The answer as a request carries it, checked: a public POST. */
export const tradeBinderAnswer: z.ZodType<TradeBinderAction> = z.discriminatedUnion(
  "action",
  [
    z.object({ action: z.literal("undo") }),
    z.object({ action: z.literal("add"), binderId: z.guid().nullable() }),
    z.object({ action: z.literal("skip") }),
    z.object({ action: z.literal("ok") }),
  ],
);

/**
 * The viewer's answer about their binders:
 *   undo - put back what came out, and what the trade took off their
 *          Flares;  ok - keep it as it is, hide the line;
 *   add  - put what came in into a binder (theirs);  skip - leave it out.
 * Only the viewer's own rows, and each claimed before it is acted on.
 */
export async function answerTradeBinders(
  tradeId: string,
  viewerId: string,
  answer: TradeBinderAction,
): Promise<boolean> {
  if (!isSupabaseConfigured()) return false;
  const admin = getSupabaseAdmin();
  const now = new Date().toISOString();
  const kind = answer.action === "undo" || answer.action === "ok" ? "out" : "in";

  let binderId: string | null = null;
  if (answer.action === "add") {
    if (answer.binderId) {
      const { data: binder } = await admin
        .from("binders")
        .select("id")
        .eq("id", answer.binderId)
        .eq("player_id", viewerId)
        .maybeSingle();
      if (!binder) return false;
      binderId = binder.id;
    } else {
      binderId = await tradeBinderFor(viewerId);
      if (!binderId) return false;
    }
  }

  const { data: claimed, error } = await admin
    .from("trade_binder_moves")
    .update({
      closed_at: now,
      ...(answer.action === "undo" ? { undone_at: now } : {}),
      ...(answer.action === "add" ? { done_at: now, binder_id: binderId } : {}),
    })
    .eq("trade_id", tradeId)
    .eq("player_id", viewerId)
    .eq("kind", kind)
    .is("closed_at", null)
    .select("card_id, printing_id, quantity, binder_id");
  if (error) {
    if (!notYet(error)) console.error("Could not answer the trade's binders", error);
    return false;
  }
  if (answer.action === "undo") await undoClosures(tradeId, viewerId);
  if (answer.action === "ok") await keepClosures(tradeId, viewerId);
  if (answer.action !== "undo" && answer.action !== "add") return true;

  const name = await displayName(viewerId);
  for (const move of claimed ?? []) {
    if (!move.binder_id) continue;
    await adjustBinderCard(viewerId, name, {
      binderId: move.binder_id,
      cardId: move.card_id,
      printingId: move.printing_id,
      delta: move.quantity,
    }).catch((caught) => console.error("Could not move a traded card", caught));
  }
  return true;
}
