import "server-only";

import { cleanMentions, type CardMention } from "@/lib/cards/card-mentions";
import { listLocals } from "@/lib/players/locals";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase/admin";
import { notifyMessageReceived } from "@/lib/notifications/notify";
import { blockedBetween, blockedSet, blockState } from "@/lib/players/safety";
import { haveTradeStates, type HaveTradeState } from "@/lib/trades/have-trades";
import { latestThreadTrade, type ThreadTrade } from "@/lib/trades/thread-trades";
import { conversationIdFor, pairThreadId } from "./pairs";
import { MESSAGE_MAX_LENGTH } from "./shared";
import { CHAT_CARDS_MAX } from "./chat-cards-copy";
import { sharedCardsBody } from "./offer-message";
import { avatarSrc } from "@/lib/players/profile-image";
import type { FlareMessageInsert, FlareMessageRow } from "@/lib/supabase/types";
import { isObjectionable } from "@/lib/moderation/objectionable";

/**
 * Conversations between two accounts.
 *
 * They began tied to one Flare — every thread started from a card
 * somebody publicly asked for, so every conversation had a subject.
 * The founder's revision (2026-10-01): "I should be able to go on
 * someone's profile and message them directly about anything." So a
 * thread may now have no anchor at all: a direct message, one per
 * pair of people, opened from a profile. Same table, same rules.
 *
 * ACCOUNTS ON BOTH ENDS. The author is resolved from the Flare's
 * session the moment the first message arrives and denormalised onto
 * the thread, so the conversation outlives the 30-day session that
 * posted the Flare. A guest's Flare shows in Local but cannot be
 * messaged — the server refuses here, whatever a client renders.
 *
 * NOTHING ENDS A CONVERSATION BUT A BLOCK. Threads used to be
 * endable by either side, and an ended thread took no more messages,
 * ever. The founder, unable to write to somebody from her profile:
 * "Messages should act more like instagram DM's. I can't even message
 * her again because it says the convo is closed." So a conversation is
 * always open, the way a DM is, and "stop messaging me" is the block,
 * which closes every door in both directions (`blockedBetween`). The
 * `closed_at` column stays for history; nothing reads it as a refusal.
 */

export type ThreadFailure =
  | "unavailable"
  | "not-found"
  | "no-account"
  | "yourself"
  | "closed"
  | "not-yours"
  | "empty"
  /* A word the filter does not let through: said as itself, because
     "something went wrong" had people sending it again and again. */
  | "refused"
  /* The caller's `mayCreate` said no: too many NEW conversations. */
  | "rate-limited";

/**
 * What a caller may say about opening a conversation.
 *
 * `mayCreate` is asked only when a new thread row is about to be made,
 * never when an existing one is found: the "new conversations per hour"
 * ceiling (LIMITS.threadOpen) is about starting conversations, and
 * tapping Message on somebody you already talk to starts nothing.
 */
export interface OpenThreadOptions {
  mayCreate?: () => boolean;
}

export interface ThreadSummary {
  threadId: string;
  /** What it is about: a posted Flare, a saved want, or the two people. */
  kind: "flare" | "want" | "direct";
  /** The posted Flare it is about, or null. */
  flareId: string | null;
  /** The saved want a nearby match opened it on, or null. */
  wantId: string | null;
  /** The card, or null for a direct message. */
  cardName: string | null;
  cardNumber: string | null;
  imageUrl: string | null;
  /** The person on the other end, as Local shows them. */
  withName: string;
  withPlayerId: string;
  /** Which side of the table the viewer sits on. */
  role: "author" | "responder";
  lastMessageAt: string;
  lastMessagePreview: string | null;
  unread: number;
  closed: boolean;
  /** Their face, for the row: site-relative, or null for the initials face. */
  withAvatarUrl: string | null;
  /** The last message was the viewer's, so the row says "You: ". */
  lastFromYou: boolean;
}

export interface ThreadMessage {
  id: string;
  body: string;
  /** Cards mentioned in the body (card-mentions.ts); absent when none. */
  mentions?: CardMention[];
  sentAt: string;
  /** True when the viewer sent it. */
  yours: boolean;
  /** The card this message offered or asked about, drawn as a bubble above it. */
  card: {
    cardId: string;
    name: string;
    number: string;
    imageUrl: string | null;
  } | null;
  /**
   * Every card it carries, in order (an offer on a trade binder carries
   * several); `card` is the first, for the builds that read only it.
   */
  cards: { cardId: string; name: string; number: string; imageUrl: string | null }[];
  /**
   * A two-sided offer's step (2026-12-03): how many of `cards`, from the
   * first, the sender gives; the rest they get. Null on everything else.
   */
  giveCount: number | null;
  /**
   * On a plain "I have it": "open" while either side may still say "We
   * traded" on it, "done" once its cards have changed hands. Absent on
   * everything else, and while a block stands between the two.
   */
  haveTrade?: HaveTradeState;
}

function trimmedBody(raw: string): string | null {
  const body = raw.trim();
  if (body.length === 0 || body.length > MESSAGE_MAX_LENGTH) return null;
  return body;
}

/** The account behind a room session, when the session belongs to one. */
async function accountBehindSession(sessionId: string | null): Promise<string | null> {
  if (!sessionId) return null;

  const { data } = await getSupabaseAdmin()
    .from("player_sessions")
    .select("player_id")
    .eq("id", sessionId)
    .maybeSingle();

  return data?.player_id ?? null;
}

/**
 * Opens (or reuses) the thread for a Flare and sends the first message.
 *
 * Answering the same Flare twice is the same conversation — the unique
 * index makes the second open a reuse, and a racing double-tap lands as
 * two messages in one thread rather than two threads.
 */
export async function openFlareThread(
  flareId: string,
  responderPlayerId: string,
  rawBody: string,
  options: OpenThreadOptions = {},
): Promise<{ ok: true; threadId: string } | { ok: false; reason: ThreadFailure }> {
  if (!isSupabaseConfigured()) return { ok: false, reason: "unavailable" };

  const body = trimmedBody(rawBody);
  if (!body) return { ok: false, reason: "empty" };

  const admin = getSupabaseAdmin();

  const { data: flare } = await admin
    .from("flares")
    .select("id, player_session_id, player_id, card_id, printing_id")
    .eq("id", flareId)
    .maybeSingle();

  if (!flare) return { ok: false, reason: "not-found" };

  /*
   * Who to write to, from either shape of Flare.
   *
   * An area Flare names its account outright — it could not have been
   * posted without one. A board Flare names the session it was posted
   * under, and the account behind that session may not exist at all: a
   * guest's Flare is honestly posted and honestly unanswerable, which is
   * what "no-account" tells the caller.
   */
  const authorPlayerId =
    flare.player_id ?? (await accountBehindSession(flare.player_session_id));
  if (!authorPlayerId) return { ok: false, reason: "no-account" };
  if (authorPlayerId === responderPlayerId) return { ok: false, reason: "yourself" };
  /* A block reads as a closed door, in both directions and without
     saying which side closed it. */
  if (await blockedBetween(authorPlayerId, responderPlayerId)) {
    return { ok: false, reason: "closed" };
  }

  const { data: existing } = await admin
    .from("flare_threads")
    .select("id, closed_at")
    .eq("flare_id", flareId)
    .eq("responder_player_id", responderPlayerId)
    .maybeSingle();

  let threadId = existing?.id ?? null;

  if (!threadId) {
    if (options.mayCreate && !options.mayCreate()) {
      return { ok: false, reason: "rate-limited" };
    }
    const { data: made, error } = await admin
      .from("flare_threads")
      .insert({
        flare_id: flareId,
        author_player_id: authorPlayerId,
        responder_player_id: responderPlayerId,
      })
      .select("id")
      .maybeSingle();

    if (error && error.code === "23505") {
      /* The double-tap race: the other insert won; use its thread. */
      const { data: raced } = await admin
        .from("flare_threads")
        .select("id")
        .eq("flare_id", flareId)
        .eq("responder_player_id", responderPlayerId)
        .maybeSingle();
      threadId = raced?.id ?? null;
    } else {
      threadId = made?.id ?? null;
    }
  }

  if (!threadId) return { ok: false, reason: "unavailable" };

  /* The anchor says "already talking about this card"; the message goes
     to the pair's one conversation, carrying the card. */
  const conversation = await pairThreadId(authorPlayerId, responderPlayerId);
  if (!conversation) return { ok: false, reason: "unavailable" };

  const sent = await appendMessage(
    conversation,
    responderPlayerId,
    authorPlayerId,
    body,
    {
      flareCardId: flare.card_id,
      flarePrintingId: flare.printing_id,
    },
  );

  return sent === "sent"
    ? { ok: true, threadId: conversation }
    : { ok: false, reason: sent };
}

/**
 * "I have this", outside a room: opens (or reuses) the thread on a
 * saved want and sends the first message.
 *
 * Nearby matching's door. A want is a private note on the wanter's own
 * list, so the thread is the FIRST the wanter hears of the match; the
 * holder chose to be found by opening it. Same shape as a Flare's
 * thread from here on: one conversation per pair, either side can end
 * it, the message notice rings the wanter.
 */
export async function openWantThread(
  wantId: string,
  responderPlayerId: string,
  rawBody: string,
  options: OpenThreadOptions = {},
): Promise<{ ok: true; threadId: string } | { ok: false; reason: ThreadFailure }> {
  if (!isSupabaseConfigured()) return { ok: false, reason: "unavailable" };

  const body = trimmedBody(rawBody);
  if (!body) return { ok: false, reason: "empty" };

  const admin = getSupabaseAdmin();

  const { data: want } = await admin
    .from("player_wants")
    .select("id, player_id, card_id, printing_id")
    .eq("id", wantId)
    .maybeSingle();

  if (!want) return { ok: false, reason: "not-found" };
  if (want.player_id === responderPlayerId) return { ok: false, reason: "yourself" };
  if (await blockedBetween(want.player_id, responderPlayerId)) {
    return { ok: false, reason: "closed" };
  }

  const { data: existing } = await admin
    .from("flare_threads")
    .select("id, closed_at")
    .eq("want_id", wantId)
    .eq("responder_player_id", responderPlayerId)
    .maybeSingle();

  let threadId = existing?.id ?? null;

  if (!threadId) {
    if (options.mayCreate && !options.mayCreate()) {
      return { ok: false, reason: "rate-limited" };
    }
    const { data: made, error } = await admin
      .from("flare_threads")
      .insert({
        want_id: wantId,
        author_player_id: want.player_id,
        responder_player_id: responderPlayerId,
      })
      .select("id")
      .maybeSingle();

    if (error && error.code === "23505") {
      const { data: raced } = await admin
        .from("flare_threads")
        .select("id")
        .eq("want_id", wantId)
        .eq("responder_player_id", responderPlayerId)
        .maybeSingle();
      threadId = raced?.id ?? null;
    } else {
      threadId = made?.id ?? null;
    }
  }

  if (!threadId) return { ok: false, reason: "unavailable" };

  const conversation = await pairThreadId(want.player_id, responderPlayerId);
  if (!conversation) return { ok: false, reason: "unavailable" };

  const sent = await appendMessage(
    conversation,
    responderPlayerId,
    want.player_id,
    body,
    {
      flareCardId: want.card_id,
      flarePrintingId: want.printing_id,
    },
  );

  return sent === "sent"
    ? { ok: true, threadId: conversation }
    : { ok: false, reason: sent };
}

/**
 * A direct message: the conversation between two people, about nothing
 * in particular. Opened from a profile, with no first message — the
 * composer is the next screen, and a thread nobody wrote in is never
 * listed (see listThreads), so opening and leaving costs nothing.
 *
 * One per pair, whichever side opened it: the unique index orders the
 * two ids, and this looks the pair up both ways before inserting. Only
 * a block refuses it.
 */
export async function openDirectThread(
  fromPlayerId: string,
  toPlayerId: string,
  options: OpenThreadOptions = {},
): Promise<{ ok: true; threadId: string } | { ok: false; reason: ThreadFailure }> {
  if (!isSupabaseConfigured()) return { ok: false, reason: "unavailable" };
  if (fromPlayerId === toPlayerId) return { ok: false, reason: "yourself" };
  if (await blockedBetween(fromPlayerId, toPlayerId)) {
    return { ok: false, reason: "closed" };
  }

  const admin = getSupabaseAdmin();

  const { data: other } = await admin
    .from("players")
    .select("id")
    .eq("id", toPlayerId)
    .maybeSingle();
  if (!other) return { ok: false, reason: "not-found" };

  const find = () =>
    admin
      .from("flare_threads")
      .select("id, closed_at")
      .is("flare_id", null)
      .is("want_id", null)
      .or(
        `and(author_player_id.eq.${fromPlayerId},responder_player_id.eq.${toPlayerId}),and(author_player_id.eq.${toPlayerId},responder_player_id.eq.${fromPlayerId})`,
      )
      .maybeSingle();

  const { data: existing } = await find();
  if (existing) return { ok: true, threadId: existing.id };
  if (options.mayCreate && !options.mayCreate()) {
    return { ok: false, reason: "rate-limited" };
  }

  /* The person written to sits in the author's chair, so the role reads
     the same way it does on a Flare: the one who was approached. */
  const { data: made, error } = await admin
    .from("flare_threads")
    .insert({ author_player_id: toPlayerId, responder_player_id: fromPlayerId })
    .select("id")
    .maybeSingle();

  if (error && error.code === "23505") {
    const { data: raced } = await find();
    return raced
      ? { ok: true, threadId: raced.id }
      : { ok: false, reason: "unavailable" };
  }

  return made ? { ok: true, threadId: made.id } : { ok: false, reason: "unavailable" };
}

/**
 * The threads one person already has open on a set of Flares, keyed by
 * Flare. "Wanted from you" uses it so a second tap on the same card
 * opens the conversation instead of sending "I have this" twice.
 */
export async function threadsOnFlaresFor(
  responderPlayerId: string,
  flareIds: string[],
): Promise<Map<string, string>> {
  if (!isSupabaseConfigured() || flareIds.length === 0) return new Map();

  const { data } = await getSupabaseAdmin()
    .from("flare_threads")
    .select("id, flare_id")
    .eq("responder_player_id", responderPlayerId)
    .in("flare_id", flareIds);

  /* Each anchor opens the pair's one conversation. */
  const pairs = new Map<string, string>();
  for (const row of data ?? []) {
    if (!row.flare_id) continue;
    const conversation = await conversationIdFor(row.id);
    if (conversation) pairs.set(row.flare_id, conversation);
  }
  return pairs;
}

/** The two ends of a thread, or null when the viewer is neither. */
async function threadForViewer(
  threadId: string,
  viewerId: string,
): Promise<{
  id: string;
  flareId: string | null;
  wantId: string | null;
  authorId: string;
  responderId: string;
  closed: boolean;
} | null> {
  const { data } = await getSupabaseAdmin()
    .from("flare_threads")
    .select("id, flare_id, want_id, author_player_id, responder_player_id, closed_at")
    .eq("id", threadId)
    .maybeSingle();

  if (!data) return null;
  if (data.author_player_id !== viewerId && data.responder_player_id !== viewerId) {
    /* Not yours reads as not found, so ids cannot be probed. */
    return null;
  }

  return {
    id: data.id,
    flareId: data.flare_id,
    wantId: data.want_id,
    authorId: data.author_player_id,
    responderId: data.responder_player_id,
    /* Nothing ends a conversation now; the field stays for older builds. */
    closed: false,
  };
}

/** How a send went: the one refusal worth naming is the word filter's. */
type Sent = "sent" | "refused" | "unavailable";

async function appendMessage(
  threadId: string,
  senderId: string,
  recipientId: string,
  body: string,
  context?: {
    flareCardId?: string;
    /** The Flare's or want's printing; null when any printing will do. */
    flarePrintingId?: string | null;
    cardIds?: string[];
    /** One per card in cardIds, same order; null = any printing. */
    printingIds?: (string | null)[];
    /** A two-sided offer: how many of cardIds the sender gives. */
    giveCount?: number | null;
    /** Cards mentioned in the body, already cleaned (card-mentions.ts). */
    mentions?: CardMention[];
  },
): Promise<Sent> {
  /* Every message passes here: slurs and explicit words are refused
     (moderation/objectionable.ts), and the sender is told why. */
  if (isObjectionable(body)) return "refused";
  const admin = getSupabaseAdmin();
  const now = new Date().toISOString();

  /* Every card the message carries; the first is also `card_id`, which
     is all the builds before many-card messages read. */
  const cardIds =
    context?.cardIds && context.cardIds.length > 0
      ? context.cardIds
      : context?.flareCardId
        ? [context.flareCardId]
        : [];
  /* The art each card was offered in, so the chat draws the alt art the
     binder or the Flare showed rather than the plainest printing. */
  const printingIds =
    context?.cardIds && context.cardIds.length > 0
      ? cardIds.map((_, index) => context.printingIds?.[index] ?? null)
      : context?.flareCardId
        ? [context?.flarePrintingId ?? null]
        : [];

  const row = {
    thread_id: threadId,
    sender_player_id: senderId,
    body,
    card_id: cardIds[0] ?? null,
    card_ids: cardIds,
    printing_ids: printingIds,
  };
  const giveCount = context?.giveCount ?? null;
  const mentions = context?.mentions ?? [];
  const sided: FlareMessageInsert = {
    ...row,
    ...(giveCount === null ? {} : { give_count: giveCount }),
    ...(mentions.length > 0 ? { mentions } : {}),
  };
  let { error } = await admin.from("flare_messages").insert(sided);
  /* Before migrations 20261209090000 (give_count) or 20261222090000
     (mentions) a column is not there: the message still goes, drawn as
     a one-sided offer, its mentions as plain words. */
  if (error && (giveCount !== null || mentions.length > 0) && missingColumn(error)) {
    ({ error } = await admin.from("flare_messages").insert(row));
  }

  if (error) {
    console.error("Could not send the message", error);
    return "unavailable";
  }

  await admin.from("flare_threads").update({ last_message_at: now }).eq("id", threadId);

  await notifyMessageReceived(threadId, senderId, recipientId, body, {
    flareCardId: cardIds[0],
  });

  return "sent";
}

/**
 * A message carrying cards, into the pair's one conversation: an offer
 * on somebody's trade binder (`src/lib/binder/offers.ts`). The caller
 * has checked the block and the cards; this only writes and rings.
 */
export async function sendCardsMessage(
  senderId: string,
  recipientId: string,
  body: string,
  cardIds: string[],
  printingIds: (string | null)[] = [],
  /** A two-sided offer's step: how many of cardIds the sender gives. */
  giveCount: number | null = null,
): Promise<string | null> {
  if (!isSupabaseConfigured()) return null;
  const conversation = await pairThreadId(recipientId, senderId);
  if (!conversation) return null;
  const sent = await appendMessage(conversation, senderId, recipientId, body, {
    cardIds,
    printingIds,
    giveCount,
  });
  return sent === "sent" ? conversation : null;
}

/** A column a migration adds, read or written before it has run. */
function missingColumn(error: { code?: string; message?: string }): boolean {
  return (
    error.code === "42703" ||
    error.code === "PGRST204" ||
    /give_count|mentions/.test(error.message ?? "")
  );
}

export type ShareCardsFailure =
  "unavailable" | "not-found" | "closed" | "empty" | "refused";

/**
 * "Send to chat" from the message box's "+" (2026-12-03): cards from
 * your binders or the whole catalogue, as one message the other side
 * can open card by card. Talking about a card gives nothing away, so
 * any card in the catalogue may be sent; each must exist, and an art
 * must be one of its own.
 */
export async function shareCardsInThread(
  threadId: string,
  senderId: string,
  picks: { cardId: string; printingId: string | null }[],
  note: string | null,
): Promise<{ ok: true; threadId: string } | { ok: false; reason: ShareCardsFailure }> {
  if (!isSupabaseConfigured()) return { ok: false, reason: "unavailable" };
  const thread = await threadForViewer(threadId, senderId);
  if (!thread) return { ok: false, reason: "not-found" };
  const recipient = thread.authorId === senderId ? thread.responderId : thread.authorId;
  if (await blockedBetween(senderId, recipient)) return { ok: false, reason: "closed" };

  const wanted = picks.slice(0, CHAT_CARDS_MAX);
  const cardIds = [...new Set(wanted.map((pick) => pick.cardId))];
  if (cardIds.length === 0) return { ok: false, reason: "empty" };
  const admin = getSupabaseAdmin();
  const printingIds = [
    ...new Set(wanted.flatMap((pick) => (pick.printingId ? [pick.printingId] : []))),
  ];
  const [{ data: cards }, { data: printings }] = await Promise.all([
    admin.from("cards").select("id, exact_name").in("id", cardIds),
    printingIds.length
      ? admin.from("card_printings").select("id, card_id").in("id", printingIds)
      : Promise.resolve({ data: [] as { id: string; card_id: string }[] }),
  ]);
  const nameOf = new Map((cards ?? []).map((card) => [card.id, card.exact_name]));
  const cardOfPrinting = new Map((printings ?? []).map((row) => [row.id, row.card_id]));
  const kept = wanted.filter((pick) => nameOf.has(pick.cardId));
  if (kept.length === 0) return { ok: false, reason: "empty" };

  const body = sharedCardsBody(
    kept.map((pick) => nameOf.get(pick.cardId) ?? "a card"),
    note?.trim().slice(0, 280) || null,
  ).slice(0, MESSAGE_MAX_LENGTH);
  const conversation = (await conversationIdFor(threadId)) ?? threadId;
  const sent = await appendMessage(conversation, senderId, recipient, body, {
    cardIds: kept.map((pick) => pick.cardId),
    printingIds: kept.map((pick) =>
      pick.printingId && cardOfPrinting.get(pick.printingId) === pick.cardId
        ? pick.printingId
        : null,
    ),
  });
  return sent === "sent"
    ? { ok: true, threadId: conversation }
    : { ok: false, reason: sent };
}

export async function sendThreadMessage(
  threadId: string,
  senderId: string,
  rawBody: string,
  /** Cards mentioned, as the client sent them (cleaned before kept). */
  mentions: unknown = null,
): Promise<{ ok: true } | { ok: false; reason: ThreadFailure }> {
  if (!isSupabaseConfigured()) return { ok: false, reason: "unavailable" };

  const body = trimmedBody(rawBody);
  if (!body) return { ok: false, reason: "empty" };

  const thread = await threadForViewer(threadId, senderId);
  if (!thread) return { ok: false, reason: "not-found" };

  const recipient = thread.authorId === senderId ? thread.responderId : thread.authorId;
  if (await blockedBetween(senderId, recipient)) return { ok: false, reason: "closed" };

  /* An anchor id from an old link writes to the pair's conversation. */
  const conversation = (await conversationIdFor(threadId)) ?? threadId;
  const sent = await appendMessage(conversation, senderId, recipient, body, {
    mentions: cleanMentions(body, mentions),
  });
  return sent === "sent" ? { ok: true } : { ok: false, reason: sent };
}

/**
 * What "End conversation" used to do, kept answering for the builds
 * still on phones that show the button. It ends nothing any more (see
 * the note at the top of this file): the thread is the viewer's, and
 * the answer is the same "ok" the button expects, so an old build does
 * not show an error for a door that no longer exists.
 */
export async function closeThread(
  threadId: string,
  viewerId: string,
): Promise<{ ok: true } | { ok: false; reason: ThreadFailure }> {
  if (!isSupabaseConfigured()) return { ok: false, reason: "unavailable" };
  const thread = await threadForViewer(threadId, viewerId);
  if (!thread) return { ok: false, reason: "not-found" };
  return { ok: true };
}

/** How many conversations the Messages list shows, and how it pages to fill them. */
const LIST_SIZE = 50;
const LIST_PAGE = 50;
const LIST_MAX_PAGES = 4;

/**
 * How many messages the list reads at once to find each conversation's
 * newest, and how many times it reads before asking one conversation
 * at a time. The window is well under what one read may return, so a
 * short answer means every message in those conversations was seen.
 */
const NEWEST_WINDOW = 200;
const NEWEST_ROUNDS = 3;

interface ThreadRow {
  id: string;
  author_player_id: string;
  responder_player_id: string;
  last_message_at: string;
}

/** The columns of a message the list draws a row's preview from. */
type NewestMessageRow = Pick<
  FlareMessageRow,
  "thread_id" | "sender_player_id" | "body"
>;

/**
 * The first message met for each conversation. Handed messages newest
 * first, that is each conversation's newest: the picking half of the
 * list's one read, kept pure so it can be tested without a database.
 */
export function newestPerThread<Row extends { thread_id: string }>(
  messages: readonly Row[],
): Map<string, Row> {
  const newest = new Map<string, Row>();
  for (const message of messages) {
    if (!newest.has(message.thread_id)) newest.set(message.thread_id, message);
  }
  return newest;
}

/**
 * Every conversation the player is part of, most recent talk first:
 * one row per person, the way Instagram's Messages reads. Only the
 * pair's own conversation is listed; a thread on a Flare or a want is
 * an anchor that holds no messages of its own (see `./pairs`).
 */
export async function listThreads(playerId: string): Promise<ThreadSummary[]> {
  if (!isSupabaseConfigured()) return [];

  const admin = getSupabaseAdmin();

  const threadPage = (page: number) =>
    admin
      .from("flare_threads")
      .select("id, author_player_id, responder_player_id, last_message_at")
      .or(`author_player_id.eq.${playerId},responder_player_id.eq.${playerId}`)
      .is("flare_id", null)
      .is("want_id", null)
      .order("last_message_at", { ascending: false })
      .range(page * LIST_PAGE, page * LIST_PAGE + LIST_PAGE - 1);

  /* The block list and the first page do not wait on each other. */
  const [blocked, firstPage] = await Promise.all([blockedSet(playerId), threadPage(0)]);

  /*
   * Walked a page at a time, newest talk first, until the list is full.
   * A conversation opened from a profile and never written in still has
   * a row (and a fresh last_message_at), so it is skipped rather than
   * counted: an afternoon of tapping Message cannot push real
   * conversations off the end of the list.
   */
  const rows: ThreadRow[] = [];
  const latest = new Map<string, { body: string; fromYou: boolean }>();
  for (let page = 0; page < LIST_MAX_PAGES && rows.length < LIST_SIZE; page += 1) {
    const { data: threads, error } = page === 0 ? firstPage : await threadPage(page);

    if (error) {
      console.error("Could not list the threads", error);
      if (page === 0) return [];
      break;
    }

    /* A blocked person's conversation is not listed, either way round. */
    const pageRows = (threads ?? []).filter(
      (row) =>
        !blocked.has(row.author_player_id) && !blocked.has(row.responder_player_id),
    );

    const newest = await newestMessages(pageRows);
    pageRows.forEach((row) => {
      const message = newest.get(row.id);
      if (!message || rows.length >= LIST_SIZE) return;
      latest.set(row.id, {
        body: message.body,
        fromYou: message.sender_player_id === playerId,
      });
      rows.push(row);
    });

    if ((threads ?? []).length < LIST_PAGE) break;
  }
  if (rows.length === 0) return [];

  const threadIds = rows.map((row) => row.id);
  const otherIds = [
    ...new Set(
      rows.map((row) =>
        row.author_player_id === playerId
          ? row.responder_player_id
          : row.author_player_id,
      ),
    ),
  ];

  const [{ data: others }, { data: waiting }] = await Promise.all([
    admin.from("players").select("id, display_name, avatar_url").in("id", otherIds),
    /* Only the unread ones, so the count is right however long a chat is. */
    admin
      .from("flare_messages")
      .select("thread_id")
      .in("thread_id", threadIds)
      .neq("sender_player_id", playerId)
      .is("read_at", null)
      .limit(5000),
  ]);

  const otherById = new Map((others ?? []).map((row) => [row.id, row]));

  const unread = new Map<string, number>();
  for (const message of waiting ?? []) {
    unread.set(message.thread_id, (unread.get(message.thread_id) ?? 0) + 1);
  }

  return rows.flatMap((row) => {
    /* Opened and never written in: a profile's Message button was
       tapped and the person walked away. Nothing to list. */
    const last = latest.get(row.id);
    if (!last) return [];

    const otherId =
      row.author_player_id === playerId
        ? row.responder_player_id
        : row.author_player_id;
    const other = otherById.get(otherId);

    return [
      {
        threadId: row.id,
        kind: "direct" as const,
        flareId: null,
        wantId: null,
        cardName: null,
        cardNumber: null,
        imageUrl: null,
        withName: other?.display_name ?? "A player",
        withPlayerId: otherId,
        withAvatarUrl: avatarSrc(other?.avatar_url),
        role:
          row.author_player_id === playerId
            ? ("author" as const)
            : ("responder" as const),
        lastMessageAt: row.last_message_at,
        lastMessagePreview: last.body,
        lastFromYou: last.fromYou,
        unread: unread.get(row.id) ?? 0,
        closed: false,
      },
    ];
  });
}

/**
 * Each conversation's own newest message, for one page of the list.
 *
 * One read for the whole page: the newest messages across its
 * conversations, newest first, and the first one met for each is that
 * conversation's newest. The read is a window, and one busy chat can
 * fill it: read once and trusted, that used to leave quieter
 * conversations with no preview, so they vanished. So a window that
 * comes back full is read again for the conversations it did not
 * reach, which leaves the busy one out, and whatever is still not
 * reached after a few rounds is asked for by itself, by the
 * (thread_id, created_at) index, exactly as every conversation used
 * to be. A window that came back short of full held every message
 * there was, so a conversation it did not reach was never written in
 * and there is nothing to ask.
 */
async function newestMessages(
  pageRows: ThreadRow[],
): Promise<Map<string, NewestMessageRow>> {
  const admin = getSupabaseAdmin();
  const newest = new Map<string, NewestMessageRow>();

  let missed = pageRows;
  for (let round = 0; round < NEWEST_ROUNDS && missed.length > 0; round += 1) {
    const { data: batch, error } = await admin
      .from("flare_messages")
      .select("thread_id, sender_player_id, body")
      .in(
        "thread_id",
        missed.map((row) => row.id),
      )
      .order("created_at", { ascending: false })
      .limit(NEWEST_WINDOW);

    /* A failed read reached nothing: ask each one, as before. */
    if (error) break;

    for (const [threadId, message] of newestPerThread<NewestMessageRow>(batch ?? [])) {
      newest.set(threadId, message);
    }
    if ((batch ?? []).length < NEWEST_WINDOW) return newest;
    missed = missed.filter((row) => !newest.has(row.id));
  }

  const asked = await Promise.all(
    missed.map((row) =>
      admin
        .from("flare_messages")
        .select("thread_id, sender_player_id, body")
        .eq("thread_id", row.id)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
    ),
  );
  asked.forEach(({ data: message }, index) => {
    if (message) newest.set(missed[index].id, message);
  });
  return newest;
}

/**
 * One thread's messages, oldest first — and reading is what marks them
 * read: the other side's unread messages get their timestamp, and the
 * inbox notice for this thread is cleared so the NEXT message can ring
 * again.
 */
/**
 * Somewhere public to meet, suggested rather than asked for.
 *
 * CardFlare's mission is the in-person trade at a store or a card
 * event, and never at anybody's home. So a thread carries one store to
 * suggest: a local you BOTH go to when there is one, otherwise one of
 * the viewer's own, with the next night on its calendar. Nothing here
 * is an address; a store is a name and a code, as everywhere else.
 */
export interface MeetSuggestion {
  storeName: string;
  joinCode: string;
  nextEventName: string | null;
  nextEventAt: string | null;
  timeZone: string;
  /** True when the store is one both people have saved. */
  shared: boolean;
}

async function meetSuggestion(
  viewerId: string,
  otherId: string,
): Promise<MeetSuggestion | null> {
  const [mine, theirs] = await Promise.all([listLocals(viewerId), listLocals(otherId)]);
  if (mine.length === 0) return null;

  const theirIds = new Set(theirs.map((local) => local.storeId));
  const shared = mine.filter((local) => theirIds.has(local.storeId));
  const pool = shared.length > 0 ? shared : mine;

  /* The one with a night coming soonest wins; a store with nothing on
     the calendar still beats no suggestion at all. */
  const pick = [...pool].sort((a, b) => {
    if (a.nextEventAt && b.nextEventAt) return a.nextEventAt < b.nextEventAt ? -1 : 1;
    if (a.nextEventAt) return -1;
    if (b.nextEventAt) return 1;
    return 0;
  })[0];
  if (!pick) return null;

  return {
    storeName: pick.name,
    joinCode: pick.joinCode,
    nextEventName: pick.nextEventName,
    nextEventAt: pick.nextEventAt,
    timeZone: pick.timeZone,
    shared: shared.length > 0,
  };
}

export interface ThreadRead {
  ok: boolean;
  closed: boolean;
  /**
   * Either has blocked the other: nothing can be sent, and the screen
   * says so in place of the composer. Which side blocked is not said.
   * The blocker keeps the history; the person blocked does not.
   */
  blocked: boolean;
  /** What it is about: a posted Flare, a saved want, or the two people. */
  kind: "flare" | "want" | "direct";
  /**
   * The conversation actually read: the pair's one chat, which may not
   * be the id asked for when an old link held an anchor's id.
   */
  threadId: string | null;
  cardName: string | null;
  withName: string | null;
  withPlayerId: string | null;
  /** Their face for the header, or null for the initials face. */
  withAvatarUrl: string | null;
  /** Their @handle, under the name in the header, Instagram-style. */
  withHandle: string | null;
  messages: ThreadMessage[];
  /** A public place to suggest meeting, or null when neither side has a local. */
  meet: MeetSuggestion | null;
  /**
   * The newest "We traded" said in this conversation, as the viewer
   * sees it, or null. See `src/lib/trades/thread-trades.ts`.
   */
  trade: ThreadTrade | null;
  /**
   * True when there may be messages before the oldest one returned: the
   * thread view offers "Load older", which asks again with `before` set
   * to that oldest message's time.
   */
  hasOlder: boolean;
}

/** How many messages one read of a conversation returns. */
export const THREAD_PAGE_SIZE = 200;

/** The columns of a message `readThread` draws from. */
type ThreadMessageRow = Pick<
  FlareMessageRow,
  | "id"
  | "sender_player_id"
  | "body"
  | "created_at"
  | "card_id"
  | "card_ids"
  | "printing_ids"
> & { give_count?: number | null; mentions?: unknown };

export async function readThread(
  threadId: string,
  viewerId: string,
  /**
   * An ISO time: only messages sent before it, for "Load older". A
   * plain read (the newest page) leaves it out.
   */
  before?: string | null,
): Promise<ThreadRead> {
  const empty: ThreadRead = {
    ok: false,
    closed: false,
    blocked: false,
    kind: "direct",
    threadId: null,
    cardName: null,
    withName: null,
    withPlayerId: null,
    withAvatarUrl: null,
    withHandle: null,
    messages: [],
    meet: null,
    trade: null,
    hasOlder: false,
  };
  if (!isSupabaseConfigured()) return empty;

  /* Checked on the id asked for, so an anchor cannot be probed into
     somebody else's conversation; then read as the pair's one chat. */
  const asked = await threadForViewer(threadId, viewerId);
  if (!asked) return empty;
  const conversationId = (await conversationIdFor(threadId)) ?? threadId;

  const admin = getSupabaseAdmin();
  const otherId = asked.authorId === viewerId ? asked.responderId : asked.authorId;

  const block = await blockState(viewerId, otherId);
  const blocked = block.blocked || block.blockedBy;
  /* Blocked BY them: the conversation is closed to you, history and
     all. The blocker still reads what was said. */
  const hideHistory = block.blockedBy && !block.blocked;

  /* give_count arrives with migration 20261209090000; before it, the
     same read without it, and every offer is drawn one-sided. */
  const readPage = async (columns: string) => {
    let page = admin
      .from("flare_messages")
      .select(columns)
      .eq("thread_id", conversationId);
    if (before) page = page.lt("created_at", before);
    return page.order("created_at", { ascending: false }).limit(200);
  };
  const readMessages = async (): Promise<{ data: ThreadMessageRow[] | null }> => {
    const base =
      "id, sender_player_id, body, created_at, card_id, card_ids, printing_ids";
    /* With mentions (migration 20261222090000), then without. */
    const mentioned = await readPage(`${base}, give_count, mentions`);
    if (!mentioned.error)
      return { data: mentioned.data as unknown as ThreadMessageRow[] };
    const sided = await readPage(`${base}, give_count`);
    if (!sided.error) return { data: sided.data as unknown as ThreadMessageRow[] };
    if (!missingColumn(sided.error))
      console.error("Could not read the messages", sided.error);
    const plain = await readPage(base);
    return { data: (plain.data as unknown as ThreadMessageRow[] | null) ?? null };
  };

  const [{ data: messages }, { data: other }, meet, trade] = await Promise.all([
    hideHistory ? Promise.resolve({ data: [] as ThreadMessageRow[] }) : readMessages(),
    admin
      .from("players")
      .select("display_name, avatar_url, handle")
      .eq("id", otherId)
      .maybeSingle(),
    blocked ? null : meetSuggestion(viewerId, otherId).catch(() => null),
    hideHistory ? null : latestThreadTrade(conversationId, viewerId).catch(() => null),
  ]);

  /* The newest 200, drawn oldest first. */
  const ordered = [...(messages ?? [])].reverse();

  /* The cards messages were about, one query each for facts and art. */
  const carried = (message: { card_id: string | null; card_ids: string[] | null }) =>
    message.card_ids && message.card_ids.length > 0
      ? message.card_ids
      : message.card_id
        ? [message.card_id]
        : [];
  const cardIds = [...new Set(ordered.flatMap(carried))];
  const printingOf = (
    message: { card_ids: string[] | null; printing_ids: (string | null)[] | null },
    index: number,
  ): string | null =>
    message.card_ids && message.card_ids.length > 0
      ? (message.printing_ids?.[index] ?? null)
      : (message.printing_ids?.[0] ?? null);
  const printingIds = [
    ...new Set(
      ordered.flatMap((message) =>
        carried(message).flatMap((_, index) => {
          const printing = printingOf(message, index);
          return printing ? [printing] : [];
        }),
      ),
    ),
  ];
  const artByPrinting = new Map<string, string>();
  if (printingIds.length > 0) {
    const { data: printings } = await admin
      .from("card_printings")
      .select("id, image_url")
      .in("id", printingIds)
      .not("image_url", "is", null);
    for (const row of printings ?? []) {
      if (row.image_url) artByPrinting.set(row.id, row.image_url);
    }
  }
  const cardById = new Map<
    string,
    { name: string; number: string; imageUrl: string | null }
  >();
  if (cardIds.length > 0) {
    const [{ data: cards }, { data: art }] = await Promise.all([
      admin
        .from("cards")
        .select("id, exact_name, canonical_card_number")
        .in("id", cardIds),
      admin
        .from("card_printings")
        .select("card_id, image_url")
        .in("card_id", cardIds)
        .not("image_url", "is", null),
    ]);
    const artByCard = new Map<string, string>();
    for (const row of art ?? []) {
      if (!artByCard.has(row.card_id) && row.image_url) {
        artByCard.set(row.card_id, row.image_url);
      }
    }
    for (const card of cards ?? []) {
      cardById.set(card.id, {
        name: card.exact_name,
        number: card.canonical_card_number,
        imageUrl: artByCard.get(card.id) ?? null,
      });
    }
  }

  /* Which "I have it" can still be confirmed as a trade. Nothing can
     across a block, so then nothing is offered. */
  const haveTrades = blocked
    ? new Map<string, HaveTradeState>()
    : await haveTradeStates(conversationId, [viewerId, otherId], ordered).catch(
        () => new Map<string, HaveTradeState>(),
      );

  /* The read receipts, and the notification reset. Failures here are
     logged, never surfaced: the messages were already read. A notice
     rung on an old anchor id belongs to this chat too. */
  const now = new Date().toISOString();
  const { error: readError } = await admin
    .from("flare_messages")
    .update({ read_at: now })
    .eq("thread_id", conversationId)
    .neq("sender_player_id", viewerId)
    .is("read_at", null);
  if (readError) console.error("Could not mark the thread read", readError);

  const noticeKeys = [...new Set([conversationId, threadId])].map(
    (id) => `message:${id}:${viewerId}`,
  );
  const { error: noticeError } = await admin
    .from("notifications")
    .delete()
    .in("dedupe_key", noticeKeys);
  if (noticeError) console.error("Could not clear the message notice", noticeError);

  return {
    ok: true,
    closed: false,
    blocked,
    kind: "direct",
    threadId: conversationId,
    cardName: null,
    withName: other?.display_name ?? null,
    withPlayerId: otherId,
    withAvatarUrl: avatarSrc(other?.avatar_url),
    withHandle: other?.handle ?? null,
    messages: ordered.map((message) => {
      const cards = carried(message).flatMap((cardId, index) => {
        const card = cardById.get(cardId);
        if (!card) return [];
        const printing = printingOf(message, index);
        const imageUrl = (printing && artByPrinting.get(printing)) || card.imageUrl;
        return [{ cardId, ...card, imageUrl }];
      });
      const haveTrade = haveTrades.get(message.id);
      const mentions = cleanMentions(message.body, message.mentions);
      return {
        id: message.id,
        body: message.body,
        ...(mentions.length > 0 ? { mentions } : {}),
        sentAt: message.created_at,
        yours: message.sender_player_id === viewerId,
        card: cards[0] ?? null,
        cards,
        /* Counted against the cards that drew: a card gone from the
           catalogue cannot shift the line between the two sides. */
        giveCount:
          typeof message.give_count === "number" &&
          cards.length === carried(message).length
            ? message.give_count
            : null,
        ...(haveTrade ? { haveTrade } : {}),
      };
    }),
    meet,
    trade,
    hasOlder: (messages ?? []).length >= THREAD_PAGE_SIZE,
  };
}

/**
 * How many messages are waiting for the player across every
 * conversation: the number on the Messages row of the Inbox.
 */
export async function unreadMessages(playerId: string): Promise<number> {
  if (!isSupabaseConfigured()) return 0;

  const admin = getSupabaseAdmin();
  const [{ data: threads }, blocked] = await Promise.all([
    admin
      .from("flare_threads")
      .select("id, author_player_id, responder_player_id")
      .or(`author_player_id.eq.${playerId},responder_player_id.eq.${playerId}`),
    blockedSet(playerId),
  ]);

  /* Not a conversation with somebody blocked either way: Messages does
     not list it, so its unread would be a dot nothing could clear. */
  const ids = (threads ?? [])
    .filter(
      (row) =>
        !blocked.has(row.author_player_id) && !blocked.has(row.responder_player_id),
    )
    .map((row) => row.id);
  if (ids.length === 0) return 0;

  const { count } = await admin
    .from("flare_messages")
    .select("id", { count: "exact", head: true })
    .in("thread_id", ids)
    .neq("sender_player_id", playerId)
    .is("read_at", null);

  return count ?? 0;
}
