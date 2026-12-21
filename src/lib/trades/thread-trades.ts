import "server-only";

import { notifyThreadTrade } from "@/lib/notifications/notify";
import { awardTradeEmbers } from "@/lib/players/embers";
import { recordTradeFound } from "@/lib/players/hunts";
import { blockedBetween } from "@/lib/players/safety";
import { conversationIdFor } from "@/lib/local/pairs";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase/admin";
import type { TradeRow } from "@/lib/supabase/types";
import { disputeTrade } from "./repository";
import { THREAD_TRADE_QUANTITY_MAX, tradeDoneLine } from "./thread-trade-copy";
import { cardList } from "./trade-offer-copy";
import { haveTradeOf, haveTradeStates, type HaveTrade } from "./have-trades";
import { closeReceivedWants } from "./trade-closures";
import { tradeIdFor } from "./trade-ids";
import {
  receivedIn,
  settleTradeBinders,
  tradeBinderState,
  type TradeBinderState,
} from "./trade-binders";

/**
 * "We traded", inside a conversation.
 *
 * The audit of 2026-10-01: "zero confirmed trades in 30 days suggests
 * confirming is too hard, and confirming is the only way to earn
 * Embers." A trade could only be written in a room, by a Flare's
 * author. Most trades are arranged in a conversation and happen
 * wherever the two people met, so the conversation is now a place a
 * trade can be confirmed. Since 2026-12-03 one tap from either side
 * does it, both binders move, and no trade pays Embers.
 *
 * The card is the conversation's own when it has one: a thread on a
 * Flare or a saved want is about exactly one card, so nobody retypes
 * it. A direct message is about nothing in particular, so there the
 * person saying "We traded" picks the card and says which way it went.
 *
 * Every pair has one conversation now (`src/lib/local/pairs.ts`), so a
 * trade is written on the pair's chat even when it was said from an
 * old link to a thread on a Flare; that anchor still names the card.
 *
 * AN OFFER OR AN "I HAVE IT" IS CONFIRMED ONCE. Both people tap at the
 * same moment, and a retry follows a dropped answer, so the trade's id is
 * worked out from what it confirms (trade-ids.ts): the second write is
 * refused by the database and the tap is handed the trade that stands.
 *
 * ONE PENDING TRADE PER CONVERSATION. Until the other side has
 * answered, or the window has closed, a second "We traded" is refused:
 * two unanswered claims in one thread is how "did you?" stops meaning
 * anything.
 */

export type ThreadTradeStatus = "pending" | "confirmed" | "late" | "declined";

export interface ThreadTrade {
  id: string;
  cardId: string;
  cardName: string;
  cardNumber: string;
  quantity: number;
  /** The card came TO the viewer. */
  got: boolean;
  /** The viewer is the one who said it. */
  saidByYou: boolean;
  status: ThreadTradeStatus;
  /** True while the viewer's own answer is what the trade waits for. */
  awaitingYou: boolean;
  proposedAt: string;
  /** Once confirmed: what moved in the viewer's binders (trade-binders.ts). */
  binder?: TradeBinderState | null;
}

export type ThreadTradeFailure =
  | "unavailable"
  | "not-found"
  | "closed"
  | "pending"
  | "already-traded"
  | "no-card"
  | "answered"
  /** A handshake code that is out of date, forged, or not for this viewer. */
  | "expired"
  /** Scanning your own code. */
  | "own-code";

export { THREAD_TRADE_QUANTITY_MAX } from "./thread-trade-copy";

/** The partial unique index that allows one pending trade per conversation. */
const ONE_PENDING_INDEX = "trades_one_pending_per_thread_idx";

/** How long a confirmed trade is given before a retry finishes it off. */
const SETTLE_GRACE_MS = 15_000;
/** And how long a retry may still finish it. Older is history: the Flares
    up now are for the next copy. */
const SETTLE_RETRY_MS = 60 * 60_000;

/** How old a Flare's last trade must be before the Flare may trade again. */
const SAME_TAP_MS = 60_000;

const TRADE_COLUMNS =
  "id, thread_id, card_id, quantity, requester_player_id, holder_player_id, proposed_by, confirmed_at, acknowledged_at, paid_at, disputed_at, flare_id";

type StoredTrade = Pick<
  TradeRow,
  | "id"
  | "thread_id"
  | "card_id"
  | "quantity"
  | "requester_player_id"
  | "holder_player_id"
  | "proposed_by"
  | "confirmed_at"
  | "acknowledged_at"
  | "paid_at"
  | "disputed_at"
  | "flare_id"
>;

interface ThreadRow {
  id: string;
  flare_id: string | null;
  want_id: string | null;
  author_player_id: string;
  responder_player_id: string;
  closed_at: string | null;
}

async function threadRow(threadId: string): Promise<ThreadRow | null> {
  const { data } = await getSupabaseAdmin()
    .from("flare_threads")
    .select("id, flare_id, want_id, author_player_id, responder_player_id, closed_at")
    .eq("id", threadId)
    .maybeSingle();
  return data ?? null;
}

function isParty(thread: ThreadRow, playerId: string): boolean {
  return (
    thread.author_player_id === playerId || thread.responder_player_id === playerId
  );
}

function statusOf(row: {
  acknowledged_at: string | null;
  paid_at: string | null;
  disputed_at: string | null;
}): ThreadTradeStatus {
  if (row.disputed_at) return "declined";
  if (row.acknowledged_at) return "confirmed";
  if (row.paid_at) return "late";
  return "pending";
}

/**
 * The newest trade said in a conversation, as one side sees it, or
 * null when nobody has said one. Read by `readThread`, so the thread
 * screen draws the state without a second request.
 */
export async function latestThreadTrade(
  threadId: string,
  viewerId: string,
): Promise<ThreadTrade | null> {
  if (!isSupabaseConfigured()) return null;
  const admin = getSupabaseAdmin();
  const conversationId = (await conversationIdFor(threadId)) ?? threadId;

  const { data: row } = await admin
    .from("trades")
    .select(TRADE_COLUMNS)
    .eq("thread_id", conversationId)
    .order("confirmed_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return row ? tradeView(row, viewerId) : null;
}

async function storedTrade(tradeId: string): Promise<StoredTrade | null> {
  const { data } = await getSupabaseAdmin()
    .from("trades")
    .select(TRADE_COLUMNS)
    .eq("id", tradeId)
    .maybeSingle();
  return data ?? null;
}

/** One trade, as one side of the conversation sees it. */
async function tradeView(row: StoredTrade, viewerId: string): Promise<ThreadTrade> {
  const admin = getSupabaseAdmin();
  const [{ data: card }, showcase] = await Promise.all([
    admin
      .from("cards")
      .select("exact_name, canonical_card_number")
      .eq("id", row.card_id)
      .maybeSingle(),
    row.flare_id
      ? admin
          .from("flares")
          .select("intent")
          .eq("id", row.flare_id)
          .maybeSingle()
          .then((result) => result.data?.intent === "showcase")
      : Promise.resolve(false),
  ]);

  const requester = row.requester_player_id === viewerId;
  /* On a want the requester got it; on a showcase they let it go. */
  const got = showcase ? !requester : requester;
  const status = statusOf(row);

  return {
    id: row.id,
    cardId: row.card_id,
    cardName: card?.exact_name ?? "Unknown card",
    cardNumber: card?.canonical_card_number ?? "",
    quantity: row.quantity,
    got,
    saidByYou: row.proposed_by === viewerId,
    status,
    awaitingYou: status === "pending" && row.proposed_by !== viewerId,
    proposedAt: row.confirmed_at,
    binder: status === "confirmed" ? await tradeBinderState(row.id, viewerId) : null,
  };
}

/**
 * The Flare closes as traded once its own author has a hand on it, and
 * only then does the trade count its copies as found, remembered on the
 * trade so a later decline takes back exactly what was counted.
 */
async function closeFlareAsTraded(flareId: string, tradeId: string): Promise<void> {
  const admin = getSupabaseAdmin();
  const { data } = await admin
    .from("flares")
    .update({ status: "traded", updated_at: new Date().toISOString() })
    .eq("id", flareId)
    .eq("status", "open")
    .select("id")
    .maybeSingle();
  if (data) await recordTradeFound(tradeId);
}

export interface ProposeInput {
  /** Required on a direct message; on an old anchor link, wins over its card. */
  cardId?: string | null;
  printingId?: string | null;
  quantity: number;
  /** On a direct message: the card came to the person saying it. */
  got?: boolean;
  /** "We swapped" on an agreed offer: the swap this trade stands for. */
  offerId?: string | null;
  /**
   * "We traded" on an "I have it": the message whose cards changed hands.
   * The server reads the cards and who gave them off the message itself.
   */
  messageId?: string | null;
}

type Proposed =
  { ok: true; trade: ThreadTrade } | { ok: false; reason: ThreadTradeFailure };

/**
 * The trade that already stands, handed back so the button simply turns
 * into Traded: no second trade, no cards moved, no message sent. If the
 * first try stopped part way it is finished here, and every step that
 * moves something is claimed on the trade, so finishing twice is safe.
 */
async function standingTrade(tradeId: string, viewerId: string): Promise<Proposed> {
  const row = await storedTrade(tradeId);
  if (!row || !row.thread_id) return { ok: false, reason: "not-found" };
  /* Taken back by an admin: it does not come back by tapping again. */
  if (row.disputed_at) return { ok: false, reason: "answered" };
  if (!row.acknowledged_at) {
    const done = await acknowledge(
      { ...row, thread_id: row.thread_id },
      viewerId,
      false,
    );
    if (!done) return { ok: false, reason: "unavailable" };
  } else {
    const age = Date.now() - Date.parse(row.acknowledged_at);
    if (age > SETTLE_GRACE_MS && age < SETTLE_RETRY_MS) {
      await settleTradeBinders(row.id);
      await closeReceivedWants(row.id, () => receivedIn(row.id));
    }
  }
  const now = await storedTrade(tradeId);
  return now
    ? { ok: true, trade: await tradeView(now, viewerId) }
    : { ok: false, reason: "unavailable" };
}

/** The agreed offer being confirmed, as far as confirming needs it. */
async function agreedOffer(
  offerId: string,
  conversationId: string,
  viewerId: string,
): Promise<{ tradeId: string | null } | null> {
  const { data, error } = await getSupabaseAdmin()
    .from("trade_offers")
    .select("*")
    .eq("id", offerId)
    .eq("thread_id", conversationId)
    .maybeSingle();
  if (error) console.error("Could not read the offer to confirm", error);
  if (!data || data.status !== "agreed") return null;
  if (data.proposer_id !== viewerId && data.receiver_id !== viewerId) return null;
  return { tradeId: data.trade_id ?? null };
}

/**
 * Ties the trade to its offer, only while the offer has none. Answers the
 * trade the offer ends up with: ours, or the one that got there first.
 */
async function claimOffer(
  offerId: string,
  tradeId: string,
  conversationId: string,
): Promise<string | null> {
  const admin = getSupabaseAdmin();
  const { data: claimed, error } = await admin
    .from("trade_offers")
    .update({ trade_id: tradeId })
    .eq("id", offerId)
    .eq("thread_id", conversationId)
    .eq("status", "agreed")
    .is("trade_id", null)
    .select("id");
  if (error) {
    /* No such column yet: nothing to tie, the trade stands alone. */
    if (error.code === "42703" || error.code === "PGRST204") return tradeId;
    console.error("Could not tie the swap to its offer", error);
    return null;
  }
  if (claimed && claimed.length > 0) return tradeId;
  const { data: offer } = await admin
    .from("trade_offers")
    .select("trade_id")
    .eq("id", offerId)
    .maybeSingle();
  return offer?.trade_id ?? null;
}

/** Takes back a trade row nobody confirmed, written by a tap that lost. */
async function dropUnconfirmed(tradeId: string): Promise<void> {
  const { error } = await getSupabaseAdmin()
    .from("trades")
    .delete()
    .eq("id", tradeId)
    .is("acknowledged_at", null);
  if (error) console.error("Could not drop a trade that lost its race", error);
}

/**
 * An "I have it" about several cards is one trade, and one trade row names
 * one card. The rest go where a swap's cards go: an agreed offer behind
 * the trade, so the binders, the receipt and Undo all see every card. Its
 * round is 0, which no offer two people made ever is, so it never shows
 * up in the chat as an offer (offersForThread).
 */
async function writeHaveLines(
  have: HaveTrade,
  tradeId: string,
  conversationId: string,
  receiverId: string,
): Promise<boolean> {
  const { error } = await getSupabaseAdmin()
    .from("trade_offers")
    .insert({
      id: tradeIdFor("have-offer", have.message.id),
      thread_id: conversationId,
      proposer_id: have.giverId,
      receiver_id: receiverId,
      turn_player_id: receiverId,
      status: "agreed",
      proposer_gets: [],
      receiver_gets: have.lines,
      proposer_binder_ids: [],
      receiver_binder_ids: [],
      note: null,
      round: 0,
      trade_id: tradeId,
    });
  if (!error || error.code === "23505") return true;
  console.error("Could not write the cards of a trade", error);
  return false;
}

/**
 * "We traded": ONE TAP, and it is done (founder, 2026-12-03: the
 * confirmation "is not intuitive at all", and trades no longer pay
 * Embers, so there is nothing to corroborate). The trade is written and
 * confirmed in the same call: the binders move on both sides (each with
 * its own Undo), the receipt lands in the chat, and the other side is
 * told. Nobody waits on anybody. Either chair can say it.
 */
export async function proposeThreadTrade(
  threadId: string,
  viewerId: string,
  input: ProposeInput,
): Promise<Proposed> {
  if (!isSupabaseConfigured()) return { ok: false, reason: "unavailable" };

  const thread = await threadRow(threadId);
  if (!thread || !isParty(thread, viewerId)) return { ok: false, reason: "not-found" };
  if (thread.closed_at) return { ok: false, reason: "closed" };

  const otherId =
    thread.author_player_id === viewerId
      ? thread.responder_player_id
      : thread.author_player_id;
  if (await blockedBetween(viewerId, otherId)) return { ok: false, reason: "closed" };

  const admin = getSupabaseAdmin();
  const conversationId = (await conversationIdFor(threadId)) ?? threadId;

  /*
   * What is being confirmed, when it is something that can only be
   * confirmed once, and the trade that already stands for it.
   */
  let tradeId: string | null = null;
  let have: HaveTrade | null = null;
  if (input.offerId) {
    const offer = await agreedOffer(input.offerId, conversationId, viewerId);
    if (!offer) return { ok: false, reason: "not-found" };
    if (offer.tradeId) return standingTrade(offer.tradeId, viewerId);
    tradeId = tradeIdFor("offer", input.offerId);
  } else if (input.messageId) {
    const pair = [viewerId, otherId] as const;
    have = await haveTradeOf(input.messageId, conversationId, pair);
    if (!have || have.lines.length === 0) return { ok: false, reason: "not-found" };
    tradeId = tradeIdFor("have", have.message.id);
  }
  if (tradeId && (await storedTrade(tradeId))) {
    if (input.offerId) await claimOffer(input.offerId, tradeId, conversationId);
    if (have && have.lines.length > 1) {
      await writeHaveLines(
        have,
        tradeId,
        conversationId,
        otherOf(have, viewerId, otherId),
      );
    }
    return standingTrade(tradeId, viewerId);
  }
  /* The same cards already went across in another trade since. */
  if (have) {
    const states = await haveTradeStates(
      conversationId,
      [viewerId, otherId],
      [have.message],
    );
    if (states.get(have.message.id) !== "open") {
      /* Unless it was the other person's tap on this very one, just now. */
      if (tradeId && (await storedTrade(tradeId)))
        return proposeThreadTrade(threadId, viewerId, input);
      return { ok: false, reason: "answered" };
    }
  }

  /* The friendly early answer; the unique index on the table is what
     actually holds the rule when two taps race (see the insert). */
  const { data: open } = await admin
    .from("trades")
    .select("id")
    .eq("thread_id", conversationId)
    .is("acknowledged_at", null)
    .is("paid_at", null)
    .is("disputed_at", null)
    .limit(1)
    .maybeSingle();
  /* Their tap on the same offer, written a moment ago: join it. */
  if (open && open.id === tradeId) return proposeThreadTrade(threadId, viewerId, input);
  if (open) return { ok: false, reason: "pending" };

  const quantity = Math.min(
    THREAD_TRADE_QUANTITY_MAX,
    Math.max(1, Math.round(input.quantity || 1)),
  );

  /*
   * The card, and which side is the "requester" in a room's sense.
   *
   * A Flare or a want names its card and its owner; the owner sits in
   * the requester's chair and the trade reads the same way a room's
   * does (on a showcase the owner is letting the card go, and the
   * history already knows to flip that). A direct message has neither,
   * so the person saying "We traded" picks the card, says whether it
   * came to them, and the chairs follow from that.
   */
  let cardId: string;
  let printingId: string | null = null;
  let requesterId: string;
  let holderId: string;
  let flareId: string | null = null;

  /* The conversation screen always offers the card picker now; a card
     picked there wins over an old anchor's own. */
  if (have) {
    /* Off the message, never the request: who said it gave the cards. */
    cardId = have.lines[0].cardId;
    printingId = have.lines[0].printingId;
    holderId = have.giverId;
    requesterId = otherOf(have, viewerId, otherId);
  } else if (thread.flare_id && !input.cardId) {
    const { data: flare } = await admin
      .from("flares")
      .select("id, card_id, printing_id")
      .eq("id", thread.flare_id)
      .maybeSingle();
    if (!flare) return { ok: false, reason: "no-card" };
    cardId = flare.card_id;
    printingId = flare.printing_id;
    flareId = flare.id;
    requesterId = thread.author_player_id;
    holderId = thread.responder_player_id;
  } else if (thread.want_id && !input.cardId) {
    const { data: want } = await admin
      .from("player_wants")
      .select("id, card_id")
      .eq("id", thread.want_id)
      .maybeSingle();
    if (!want) return { ok: false, reason: "no-card" };
    cardId = want.card_id;
    requesterId = thread.author_player_id;
    holderId = thread.responder_player_id;
  } else {
    if (!input.cardId) return { ok: false, reason: "no-card" };
    const { data: card } = await admin
      .from("cards")
      .select("id")
      .eq("id", input.cardId)
      .maybeSingle();
    if (!card) return { ok: false, reason: "no-card" };
    cardId = card.id;
    if (input.printingId) {
      const { data: printing } = await admin
        .from("card_printings")
        .select("id")
        .eq("id", input.printingId)
        .eq("card_id", cardId)
        .maybeSingle();
      printingId = printing?.id ?? null;
    }
    const got = input.got !== false;
    requesterId = got ? viewerId : otherId;
    holderId = got ? otherId : viewerId;
  }

  const write = () =>
    admin
      .from("trades")
      .insert({
        ...(tradeId ? { id: tradeId } : {}),
        event_id: null,
        thread_id: conversationId,
        flare_id: flareId,
        requester_session_id: null,
        holder_session_id: null,
        requester_player_id: requesterId,
        holder_player_id: holderId,
        proposed_by: viewerId,
        card_id: cardId,
        printing_id: printingId,
        quantity: !have
          ? quantity
          : have.lines.length > 1
            ? have.lines.length
            : have.lines[0].quantity,
      })
      .select("id")
      .maybeSingle();
  let { data: inserted, error } = await write();
  /* A trade carries one Flare and a Flare one trade. When this Flare has
     an older trade and is up again, the new one is just as real, so it is
     written without the Flare rather than refused. */
  if (error?.code === "23505" && flareId && (await tradedBefore(flareId))) {
    flareId = null;
    ({ data: inserted, error } = await write());
  }

  if (error || !inserted) {
    if (error?.code === "23505") {
      /* The other person's tap, or our own retry, got here first. */
      if (tradeId && (await storedTrade(tradeId))) {
        return proposeThreadTrade(threadId, viewerId, input);
      }
      /* Two "We traded" racing in one conversation: the database holds
         the one-pending rule, and the loser reads as the pending one. */
      if (`${error.message ?? ""} ${error.details ?? ""}`.includes(ONE_PENDING_INDEX)) {
        return { ok: false, reason: "pending" };
      }
      /* One trade per Flare, whichever place it was confirmed in. */
      return { ok: false, reason: "already-traded" };
    }
    console.error("Could not write the conversation's trade", error);
    return { ok: false, reason: "unavailable" };
  }

  /* "We swapped": the offer names every card, so confirming moves them
     all. Tied before anything is confirmed: a tap that finds the offer
     already has a trade takes its own row back and moves nothing. */
  if (input.offerId) {
    const holds = await claimOffer(input.offerId, inserted.id, conversationId);
    if (holds !== inserted.id) {
      await dropUnconfirmed(inserted.id);
      return holds
        ? standingTrade(holds, viewerId)
        : { ok: false, reason: "unavailable" };
    }
  }
  if (have && have.lines.length > 1) {
    const written = await writeHaveLines(
      have,
      inserted.id,
      conversationId,
      requesterId,
    );
    if (!written) {
      await dropUnconfirmed(inserted.id);
      return { ok: false, reason: "unavailable" };
    }
  }

  /* Done at once: acknowledge closes the Flare when its author said
     it, moves the binders, posts the receipt and tells the other side. */
  const done = await acknowledge(
    {
      id: inserted.id,
      thread_id: conversationId,
      flare_id: flareId,
      requester_player_id: requesterId,
      holder_player_id: holderId,
      proposed_by: viewerId,
    },
    viewerId,
    false,
  );
  if (!done) return { ok: false, reason: "unavailable" };

  const row = await storedTrade(inserted.id);
  return row
    ? { ok: true, trade: await tradeView(row, viewerId) }
    : { ok: false, reason: "unavailable" };
}

/** Who was looking for the cards on an "I have it". */
function otherOf(have: HaveTrade, viewerId: string, otherId: string): string {
  return have.giverId === viewerId ? otherId : viewerId;
}

/** This Flare has a finished trade already, and is up again regardless. */
async function tradedBefore(flareId: string): Promise<boolean> {
  const admin = getSupabaseAdmin();
  const [{ data: flare }, { data: trade }] = await Promise.all([
    admin.from("flares").select("status").eq("id", flareId).maybeSingle(),
    admin
      .from("trades")
      .select("acknowledged_at, paid_at, disputed_at, confirmed_at")
      .eq("flare_id", flareId)
      .maybeSingle(),
  ]);
  if (!trade || flare?.status !== "open") return false;
  if (!trade.acknowledged_at && !trade.paid_at && !trade.disputed_at) return false;
  /* Seconds old is a second tap on the same trade, not a second trade. */
  return Date.now() - Date.parse(trade.confirmed_at) > SAME_TAP_MS;
}

/**
 * The other side's answer. Yes is the second hand on the trade, and the
 * moment it settles. No takes the claim back: the trade stops
 * counting, and the person who said it is told.
 */
export async function answerThreadTrade(
  tradeId: string,
  viewerId: string,
  yes: boolean,
): Promise<{ ok: true } | { ok: false; reason: ThreadTradeFailure }> {
  if (!isSupabaseConfigured()) return { ok: false, reason: "unavailable" };
  const admin = getSupabaseAdmin();

  const { data: trade } = await admin
    .from("trades")
    .select(
      "id, thread_id, flare_id, quantity, requester_player_id, holder_player_id, proposed_by, acknowledged_at, paid_at, disputed_at",
    )
    .eq("id", tradeId)
    .maybeSingle();

  if (
    !trade ||
    !trade.thread_id ||
    (trade.requester_player_id !== viewerId && trade.holder_player_id !== viewerId)
  ) {
    return { ok: false, reason: "not-found" };
  }
  /* Your own claim is not yours to confirm. */
  if (trade.proposed_by === viewerId) return { ok: false, reason: "not-found" };
  if (trade.acknowledged_at || trade.paid_at || trade.disputed_at) {
    return { ok: false, reason: "answered" };
  }

  const proposer = trade.proposed_by ?? null;

  if (!yes) {
    const done = await disputeTrade(
      tradeId,
      "The other side said this trade did not happen",
      viewerId,
    );
    if (!done) return { ok: false, reason: "unavailable" };
    if (proposer) {
      await notifyThreadTrade(trade.thread_id, tradeId, viewerId, proposer, "declined");
    }
    return { ok: true };
  }

  const done = await acknowledge(
    { ...trade, thread_id: trade.thread_id },
    viewerId,
    false,
  );
  return done ? { ok: true } : { ok: false, reason: "unavailable" };
}

/**
 * The second hand on a conversation trade: by a tap ("Yes, we did") or
 * by scanning the other side's code, which marks it face to face and
 * pays the full ladder (ember-rules.ts). Pays, closes the Flare when
 * its author is the one agreeing, and tells whoever said it.
 */
async function acknowledge(
  trade: {
    id: string;
    thread_id: string;
    flare_id: string | null;
    requester_player_id: string | null;
    holder_player_id: string | null;
    proposed_by: string | null;
  },
  viewerId: string,
  inPerson: boolean,
): Promise<"confirmed" | "already" | null> {
  const admin = getSupabaseAdmin();
  /* The other person: whoever said it first, or, when the one tap is
     yours (2026-12-03), the other chair. */
  const otherSide =
    trade.proposed_by && trade.proposed_by !== viewerId
      ? trade.proposed_by
      : trade.requester_player_id === viewerId
        ? trade.holder_player_id
        : trade.requester_player_id;
  const at = new Date().toISOString();
  const write = (fields: { acknowledged_at: string; in_person_at?: string }) =>
    admin
      .from("trades")
      .update(fields)
      .eq("id", trade.id)
      .is("acknowledged_at", null)
      .is("disputed_at", null)
      .select("id")
      .maybeSingle();

  let result = await write(
    inPerson ? { acknowledged_at: at, in_person_at: at } : { acknowledged_at: at },
  );
  /* Before the in-person migration has run the column is missing: the
     trade is still confirmed, at the two-tap rate, rather than refused. */
  if (result.error && inPerson && result.error.code === "42703") {
    result = await write({ acknowledged_at: at });
  }
  if (result.error) {
    console.error("Could not confirm the conversation's trade", result.error);
    return null;
  }
  if (!result.data) {
    /* The other tap confirmed it. It does the moving and the telling. */
    const row = await storedTrade(trade.id);
    return row?.acknowledged_at && !row.disputed_at ? "already" : null;
  }

  await awardTradeEmbers(trade.id, "acknowledged");
  await settleTradeBinders(trade.id);
  /* And off the Flares of whoever got them, both sides, both ways. */
  const closed = await closeReceivedWants(trade.id, () => receivedIn(trade.id));

  /* The box goes once it is settled; the chat keeps the record
     (2026-12-02): "✓ Traded Luffy". Loaded here, not at the top: the
     threads module already reads this one. */
  if (otherSide) {
    try {
      const { data: done } = await admin
        .from("trades")
        .select("card_id, quantity")
        .eq("id", trade.id)
        .maybeSingle();
      const { data: card } = done?.card_id
        ? await admin
            .from("cards")
            .select("exact_name")
            .eq("id", done.card_id)
            .maybeSingle()
        : { data: null };
      /* A swap names every card in it, read from the binder lines it
         left: "✓ Traded Robin, Shanks and Charizard". */
      const { data: swapped } = await admin
        .from("trade_binder_moves")
        .select("player_id, card_id, printing_id, quantity")
        .eq("trade_id", trade.id)
        .eq("kind", "in");
      const swapIds = [...new Set((swapped ?? []).map((row) => row.card_id))];
      const { data: swapCards } =
        swapIds.length > 1
          ? await admin.from("cards").select("id, exact_name").in("id", swapIds)
          : { data: null };
      const { sendCardsMessage } = await import("@/lib/local/threads");
      if (swapped && swapCards && swapCards.length > 1) {
        /*
         * THE RECEIPT, BOTH SIDES (2026-12-03). The founder, on "✓ Traded
         * Nico Robin, Yamato, Monkey.D.Luffy, …": "it should be a
         * scrollable list of the trade". The message carries each side's
         * cards, the sender's (this confirmer's) first, with give_count
         * saying where they end, so the chat draws "Maya gave" over "You
         * gave" as rows. A card's 'in' row belongs to the side that got
         * it, so the sender gave what the other side got. A copy count
         * draws as that many cards, capped, as an offer's does.
         */
        const lines = (receiver: string) =>
          swapped
            .filter((row) => row.player_id === receiver)
            .flatMap((row) =>
              Array.from({ length: Math.min(row.quantity ?? 1, 10) }, () => row),
            );
        const gave = lines(otherSide);
        const got = lines(viewerId);
        await sendCardsMessage(
          viewerId,
          otherSide,
          tradeDoneLine(cardList(swapCards.map((row) => row.exact_name)), 1),
          [...gave, ...got].map((row) => row.card_id),
          [...gave, ...got].map((row) => row.printing_id),
          gave.length,
        );
      } else {
        await sendCardsMessage(
          viewerId,
          otherSide,
          tradeDoneLine(card?.exact_name ?? "the card", done?.quantity ?? 1),
          done?.card_id ? [done.card_id] : [],
        );
      }
    } catch (error) {
      console.error("Could not note the confirmed trade in the chat", error);
    }
  }

  /* The Flare's author just agreed: their Flare is done. Only a card they
     were offering up is left to close here, unless the closing above has
     no table yet. */
  if (trade.flare_id && trade.requester_player_id === viewerId) {
    if (!closed || (await isShowcase(trade.flare_id))) {
      await closeFlareAsTraded(trade.flare_id, trade.id);
    }
  }

  if (otherSide) {
    await notifyThreadTrade(
      trade.thread_id,
      trade.id,
      viewerId,
      otherSide,
      "confirmed",
    );
  }
  return "confirmed";
}

async function isShowcase(flareId: string): Promise<boolean> {
  const { data } = await getSupabaseAdmin()
    .from("flares")
    .select("intent")
    .eq("id", flareId)
    .maybeSingle();
  return data?.intent === "showcase";
}
