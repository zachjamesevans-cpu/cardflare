import "server-only";

import { offerMessageView } from "@/lib/local/offer-message";
import { sessionsForPlayers } from "@/lib/players/accounts";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { tradeIdFor } from "./trade-ids";

/**
 * "I have it" confirmed as a trade (2026-12-21).
 *
 * Answering a Flare writes a message and nothing else, so the two of them
 * could agree, meet and swap, and find no button anywhere that knew which
 * cards. Its bubble carries "We traded" now: the cards on it go from the
 * person who said it to the person who was looking, however many there
 * are, as one trade.
 *
 * An "I have it" sent with extras from the "+" is already a trade offer
 * (its message carries a give_count) and is confirmed as one.
 */

/** Where a plain "I have it" stands: still to be confirmed, or traded. */
export type HaveTradeState = "open" | "done";

export interface HaveMessage {
  id: string;
  body: string;
  sender_player_id: string;
  created_at: string;
  card_id: string | null;
  card_ids: string[] | null;
  printing_ids: (string | null)[] | null;
  give_count?: number | null;
}

const cardIdsOf = (message: HaveMessage): string[] =>
  message.card_ids && message.card_ids.length > 0
    ? message.card_ids
    : message.card_id
      ? [message.card_id]
      : [];

/** An "I have it" that no trade offer stands behind. */
export function isPlainHave(message: HaveMessage): boolean {
  if (typeof message.give_count === "number") return false;
  return (
    offerMessageView(message.body, cardIdsOf(message).length, null)?.kind === "have"
  );
}

/**
 * Which plain "I have it" messages are still to be confirmed. One is done
 * when its own trade exists, or when any of its cards already reached the
 * person looking in a trade said since: confirming it then would move a
 * card twice.
 */
export async function haveTradeStates(
  conversationId: string,
  playerIds: readonly [string, string],
  messages: readonly HaveMessage[],
): Promise<Map<string, HaveTradeState>> {
  const states = new Map<string, HaveTradeState>();
  const plain = messages.filter(isPlainHave);
  if (plain.length === 0) return states;

  const admin = getSupabaseAdmin();
  const sessions = [...(await sessionsForPlayers([...playerIds])).keys()];
  const recent = () =>
    admin
      .from("trades")
      .select("id, card_id, confirmed_at")
      .is("disputed_at", null)
      .order("confirmed_at", { ascending: false })
      .limit(200);
  /* Said here, or confirmed on a room's board by the same two people. */
  const [inChat, inRooms] = await Promise.all([
    recent().eq("thread_id", conversationId),
    sessions.length > 0
      ? recent().in("requester_session_id", sessions).in("holder_session_id", sessions)
      : Promise.resolve({ data: [], error: null }),
  ]);
  /* Unsure what has traded: no button, rather than one that moves a card
     twice. */
  const error = inChat.error ?? inRooms.error;
  if (error) {
    console.error("Could not read what has traded in a chat", error);
    return states;
  }
  const trades = [...(inChat.data ?? []), ...(inRooms.data ?? [])];
  const tradeIds = trades.map((trade) => trade.id);
  const { data: moves } =
    tradeIds.length > 0
      ? await admin
          .from("trade_binder_moves")
          .select("trade_id, player_id, card_id")
          .eq("kind", "in")
          .in("trade_id", tradeIds)
      : { data: [] };

  for (const message of plain) {
    const looking = playerIds.find((id) => id !== message.sender_player_id);
    const cards = new Set(cardIdsOf(message));
    const own = tradeIdFor("have", message.id);
    const traded = trades.some((trade) => {
      if (trade.id === own) return true;
      if (Date.parse(trade.confirmed_at) < Date.parse(message.created_at)) return false;
      const got = (moves ?? []).filter((move) => move.trade_id === trade.id);
      return got.length > 0
        ? got.some((move) => move.player_id === looking && cards.has(move.card_id))
        : cards.has(trade.card_id);
    });
    states.set(message.id, traded ? "done" : "open");
  }
  return states;
}

export interface HaveLine {
  cardId: string;
  printingId: string | null;
  quantity: number;
}

export interface HaveTrade {
  message: HaveMessage;
  /** Who said they have it: the cards leave them. */
  giverId: string;
  lines: HaveLine[];
}

/** A plain "I have it" of this conversation, with the cards it hands over. */
export async function haveTradeOf(
  messageId: string,
  conversationId: string,
  playerIds: readonly [string, string],
): Promise<HaveTrade | null> {
  const admin = getSupabaseAdmin();
  const columns =
    "id, thread_id, sender_player_id, body, created_at, card_id, card_ids, printing_ids";
  const read = (list: string) =>
    admin
      .from("flare_messages")
      .select(list)
      .eq("id", messageId)
      .eq("thread_id", conversationId)
      .maybeSingle();
  let { data, error } = await read(`${columns}, give_count`);
  /* Before the column exists nothing can be a two-sided offer. */
  if (error?.code === "42703") ({ data, error } = await read(columns));
  if (error || !data) return null;

  const message = data as unknown as HaveMessage;
  if (!playerIds.includes(message.sender_player_id) || !isPlainHave(message))
    return null;
  const giverId = message.sender_player_id;
  const lookingId = playerIds.find((id) => id !== giverId);
  if (!lookingId) return null;

  const copies = await copiesOffered(giverId, lookingId, cardIdsOf(message));
  const lines = new Map<string, HaveLine>();
  cardIdsOf(message).forEach((cardId, index) => {
    const printingId = message.printing_ids?.[index] ?? null;
    const key = `${cardId}|${printingId ?? ""}`;
    lines.set(key, { cardId, printingId, quantity: copies.get(key) ?? 1 });
  });
  return { message, giverId, lines: [...lines.values()] };
}

/**
 * How many copies of each card they said they can bring. The message only
 * names the cards; the count is on the offer each Flare was given.
 */
async function copiesOffered(
  giverId: string,
  lookingId: string,
  cardIds: string[],
): Promise<Map<string, number>> {
  const copies = new Map<string, number>();
  const admin = getSupabaseAdmin();
  const owners = await sessionsForPlayers([giverId, lookingId]);
  const sessionsOf = (playerId: string) =>
    [...owners].flatMap(([sessionId, owner]) =>
      owner === playerId ? [sessionId] : [],
    );
  const giverSessions = sessionsOf(giverId);
  if (giverSessions.length === 0) return copies;
  const asked = sessionsOf(lookingId);

  const { data: flares } = await admin
    .from("flares")
    .select("id, card_id, printing_id")
    .in("card_id", cardIds)
    .or(
      asked.length > 0
        ? `player_id.eq.${lookingId},player_session_id.in.(${asked
            .map((id) => `"${id}"`)
            .join(",")})`
        : `player_id.eq.${lookingId}`,
    )
    .order("created_at", { ascending: false })
    .limit(200);
  const flareIds = (flares ?? []).map((flare) => flare.id);
  if (flareIds.length === 0) return copies;
  const { data: offers } = await admin
    .from("flare_responses")
    .select("flare_id, quantity")
    .in("flare_id", flareIds)
    .in("responder_session_id", giverSessions)
    .order("created_at", { ascending: true });
  /* Oldest first, so the newest answer for a card is the one kept. */
  for (const offer of offers ?? []) {
    const flare = (flares ?? []).find((row) => row.id === offer.flare_id);
    if (!flare) continue;
    copies.set(
      `${flare.card_id}|${flare.printing_id ?? ""}`,
      Math.min(99, Math.max(1, offer.quantity)),
    );
  }
  return copies;
}
