import "server-only";

import { cleanMentions, type CardMention } from "@/lib/cards/card-mentions";
import { cardFacts } from "./repository";

import { slabOf, type Slab } from "@/lib/flares/slab";
import { sendCardsMessage } from "@/lib/local/threads";
import { haveItBody } from "@/lib/local/offer-message";
import { checkOwnGive, createCardsOffer } from "@/lib/trades/trade-offers";
import type { OfferLine } from "@/lib/trades/offer-lines";
import { huntStartPosts } from "@/lib/feed/hunt-starts";
import { randomUUID } from "node:crypto";

import { cardArt, printingLabel, type CardPrinting } from "@/lib/cards/schema";
import { foundLast } from "@/lib/feed/card-copy";
import { binderSessionFor } from "@/lib/lists/haves";
import {
  heldCards,
  PRINTING_COLUMNS,
  toPrinting,
  type PrintingRow,
} from "@/lib/lists/repository";
import { offerTrade } from "@/lib/matching/repository";
import { heldFirst } from "@/lib/matching/held-first";
import { heldByCard, MAX_OFFER_MESSAGE, matchFor } from "@/lib/matching/schema";
import { afterResponse } from "@/lib/after-response";
import { offeredLine } from "@/lib/feed/offer-copy";
import { notifyOfferReceived, notifyPostComment } from "@/lib/notifications/notify";
import { blockedBetween, blockedSet } from "@/lib/players/safety";
import { avatarWearFor } from "@/lib/players/equips";
import { avatarPathFor, avatarSrc } from "@/lib/players/profile-image";
import { sessionsForPlayers } from "@/lib/players/accounts";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase/admin";
import {
  answersFor,
  foundInPosts,
  socialForPosts,
  type PostSocial,
} from "./post-queries";
import { POST_COMMENT_MAX, type CardState, type PostComment } from "./post-schema";
import { wornFrame } from "@/lib/players/worn-frame";
import { isObjectionable } from "@/lib/moderation/objectionable";

/**
 * A Flare post as something people can answer under, not just walk to.
 *
 * The founder: "Flare posts in the Feed should behave more like an
 * Instagram-style post, but still stay focused on trading." So: a heart,
 * a short thread, and the one action that matters, "I have this" on a
 * particular card. Nothing else - no likes on comments, no replies to
 * replies, no posting from the Feed. The thread is about one hunt.
 *
 * "I have this" is the room's offer, made from the Feed. It writes the
 * same `flare_responses` row the room writes, so the author sees the
 * hand raised where they always have and can confirm the trade with the
 * responder named; it then says so in the thread as an OFFER line. One
 * offer system, two doors.
 */

export { POST_COMMENT_MAX, type CardState, type PostComment } from "./post-schema";

/** One card of the post, as the app's post screen draws it. */
export interface PostCard {
  cardId: string;
  cardName: string;
  cardNumber: string;
  imageUrl: string | null;
  flareId: string;
  state: CardState;
  youOffered: boolean;
  match: "exact" | "other-printing" | null;
  /** The printing asked for, or null for any. */
  printingId: string | null;
  printingLabel: string | null;
  /** Copies asked for, and copies still wanted. */
  quantity: number;
  remaining: number;
  /** The hunt request this card answers, when the post is in a hunt. */
  huntRequestId: string | null;
  /** Why this card, in the poster's words (flares.card_note). */
  cardNote: string | null;
  /** A card on offer that is graded (lib/flares/slab.ts). */
  slab: Slab | null;
}

export interface PostDetail extends PostSocial {
  postId: string;
  author: {
    playerId: string | null;
    displayName: string;
    avatarUrl: string | null;
    frame: string | null;
    ring: string | null;
    aura: string | null;
  };
  /** The room it was posted in, when it was. */
  code: string | null;
  storeName: string | null;
  eventName: string | null;
  deckLabel: string | null;
  /** Which way the post points. */
  direction: "want" | "showcase";
  /** What they wrote with it. */
  caption: string | null;
  /** The hunt the post belongs to; `started` for its first post (hunt-starts.ts). */
  hunt: { id: string; name: string; started?: boolean } | null;
  /** Copies still wanted across the cards, and whether none are. */
  remainingCopies: number;
  completed: boolean;
  cards: PostCard[];
  /** The viewer's own post. Likes and comments still work; offers do not. */
  yours: boolean;
  thread: PostComment[];
  /**
   * A STORE's post rather than a player's: the shop that wrote it and
   * what it said. Null on every Flare. The app's post screen draws the
   * store's header from this and the same thread under it.
   */
  store: StorePostHeader | null;
  /**
   * A PICKUP rather than a Flare: the cards a friend put in one binder
   * that day (2026-11-29). Null on every Flare and store post. The post
   * screen draws the binder line and the cards, then the same thread.
   */
  pickup: PickupHeader | null;
}

/** A pickup's own fields, for the post screen (binder_pickups). */
export interface PickupHeader {
  binderId: string | null;
  /** The binder's name; "Trade" for the Trade binder. */
  binderName: string;
  /** The binder's cover, for its tile at the head of the row. */
  binderCover: string;
  postedAt: string;
  cards: {
    cardId: string;
    cardName: string;
    cardNumber: string;
    imageUrl: string | null;
  }[];
}

export interface StorePostHeader {
  storeId: string;
  name: string;
  logoUrl: string | null;
  verified: boolean;
  title: string;
  body: string | null;
  imageUrl: string | null;
  postedAt: string;
}

interface PostContext {
  ownerSessionId: string | null;
  ownerPlayerId: string | null;
  eventId: string | null;
  deckLabel: string | null;
  direction: "want" | "showcase";
  caption: string | null;
  huntId: string | null;
  flares: {
    id: string;
    cardId: string;
    status: string;
    printingId: string | null;
    quantity: number;
    foundQuantity: number;
    huntRequestId: string | null;
    cardNote: string | null;
    slab: Slab | null;
  }[];
  /** Set when the id names a store's post; see storePostContext. */
  store: StorePostHeader | null;
  /** Set when the id names a pickup; see pickupPostContext. */
  pickup: PickupHeader | null;
}

/**
 * A store post behind an id, or null.
 *
 * Likes and comments key on a bare post id on purpose, so a store's
 * post takes the same heart and thread a Flare does. It has no Flares,
 * no owner session and no player to notify - the store wrote it - so
 * the context is the empty shape with the store's header attached.
 */
async function storePostContext(postId: string): Promise<PostContext | null> {
  const admin = getSupabaseAdmin();
  const { data: post } = await admin
    .from("store_posts")
    .select("id, store_id, title, body, image, event_id, published_at")
    .eq("id", postId)
    .is("archived_at", null)
    .maybeSingle();
  if (!post) return null;

  const { data: store } = await admin
    .from("stores")
    .select("id, name, logo_image, verified_at")
    .eq("id", post.store_id)
    .maybeSingle();
  if (!store) return null;

  return {
    ownerSessionId: null,
    ownerPlayerId: null,
    eventId: post.event_id,
    deckLabel: null,
    direction: "showcase",
    caption: null,
    huntId: null,
    flares: [],
    store: {
      storeId: store.id,
      name: store.name,
      logoUrl: avatarSrc(store.logo_image),
      verified: store.verified_at !== null,
      title: post.title,
      body: post.body,
      imageUrl: avatarSrc(post.image),
      postedAt: post.published_at,
    },
    pickup: null,
  };
}

/**
 * A pickup behind an id, or null: the cards a player put in one binder on
 * one day. Its owner is the player, so a comment notifies them, and a
 * private binder's pickup answers nothing at all.
 */
async function pickupPostContext(postId: string): Promise<PostContext | null> {
  const admin = getSupabaseAdmin();
  const { data: row, error } = await admin
    .from("binder_pickups")
    .select("id, player_id, binder_id, card_ids, updated_at")
    .eq("id", postId)
    .maybeSingle();
  if (error || !row) return null;

  const [binder, trade, cards] = await Promise.all([
    row.binder_id
      ? admin
          .from("binders")
          .select("name, is_public, cover")
          .eq("id", row.binder_id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    row.binder_id
      ? Promise.resolve({ data: null })
      : admin
          .from("player_binders")
          .select("is_public")
          .eq("player_id", row.player_id)
          .maybeSingle(),
    cardFacts(row.card_ids ?? []),
  ]);
  const isPublic = row.binder_id
    ? Boolean(binder.data?.is_public)
    : Boolean(trade.data?.is_public);
  if (!isPublic) return null;

  return {
    ownerSessionId: null,
    ownerPlayerId: row.player_id,
    eventId: null,
    deckLabel: null,
    direction: "showcase",
    caption: null,
    huntId: null,
    flares: [],
    store: null,
    pickup: {
      binderId: row.binder_id,
      binderName: binder.data?.name ?? "Trade",
      binderCover: binder.data?.cover ?? "charcoal",
      postedAt: row.updated_at,
      cards: (row.card_ids ?? []).flatMap((cardId) => {
        const card = cards.get(cardId);
        return card ? [{ cardId, ...card }] : [];
      }),
    },
  };
}

/**
 * The post behind an id, or null for an id that names nothing.
 *
 * Every write below starts here: a like on a post that does not exist
 * is a row nobody can ever read, and a comment is worse, because the
 * author it would notify is nobody.
 */
async function postContext(postId: string): Promise<PostContext | null> {
  const admin = getSupabaseAdmin();

  /* The post row is read alongside the Flares: one round, not two. */
  const [{ data, error }, { data: post }] = await Promise.all([
    admin
      .from("flares")
      .select(
        "id, card_id, status, event_id, player_session_id, player_id, deck_label, printing_id, quantity, found_quantity, hunt_request_id, note, card_note, grader, grade, intent",
      )
      .eq("posted_batch", postId)
      .order("created_at")
      .limit(60),
    admin
      .from("flare_posts")
      .select("caption, intent, hunt_id")
      .eq("id", postId)
      .maybeSingle(),
  ]);

  if (error) {
    console.error("Could not read the post", error);
    return null;
  }

  const rows = data ?? [];
  const first = rows[0];
  /* No Flares under this id: it may be a store's post. */
  if (!first) return (await storePostContext(postId)) ?? pickupPostContext(postId);

  const ownerSessionId = first.player_session_id;
  /* An area Flare names its account directly and has no room session;
     a board Flare names the session. Read the account from whichever
     the row carries, or the post's author is "A player" with no face -
     which is what the founder saw. */
  let ownerPlayerId: string | null = first.player_id ?? null;
  if (!ownerPlayerId && ownerSessionId) {
    const { data: session } = await admin
      .from("player_sessions")
      .select("player_id")
      .eq("id", ownerSessionId)
      .maybeSingle();
    ownerPlayerId = session?.player_id ?? null;
  }

  /* The post row (read above), when the batch has one. Older batches
     have none, and the first flare's words and way stand in. */
  return {
    ownerSessionId,
    ownerPlayerId,
    eventId: first.event_id,
    deckLabel: first.deck_label ?? null,
    direction: (post?.intent ?? first.intent) === "showcase" ? "showcase" : "want",
    caption: post?.caption ?? first.note ?? null,
    huntId: post?.hunt_id ?? null,
    store: null,
    pickup: null,
    flares: rows.map((row) => ({
      id: row.id,
      cardId: row.card_id,
      status: row.status,
      printingId: row.printing_id,
      quantity: row.quantity,
      foundQuantity: row.found_quantity ?? 0,
      huntRequestId: row.hunt_request_id ?? null,
      cardNote: row.card_note ?? null,
      slab: slabOf(row.grader, row.grade),
    })),
  };
}

/**
 * A heart. Already-liked is a no-op, not an error. Not across a block,
 * the comment box's rule: the post is not there for them.
 */
export async function likePost(postId: string, playerId: string): Promise<boolean> {
  if (!isSupabaseConfigured()) return false;
  const context = await postContext(postId);
  if (!context) return false;
  if (
    context.ownerPlayerId &&
    context.ownerPlayerId !== playerId &&
    (await blockedBetween(context.ownerPlayerId, playerId))
  ) {
    return false;
  }

  const { error } = await getSupabaseAdmin()
    .from("flare_post_likes")
    .upsert(
      { post_id: postId, player_id: playerId },
      { onConflict: "post_id,player_id" },
    );

  if (error) {
    console.error("Could not like the post", error);
    return false;
  }
  return true;
}

export async function unlikePost(postId: string, playerId: string): Promise<boolean> {
  if (!isSupabaseConfigured()) return false;

  const { error } = await getSupabaseAdmin()
    .from("flare_post_likes")
    .delete()
    .eq("post_id", postId)
    .eq("player_id", playerId);

  if (error) {
    console.error("Could not unlike the post", error);
    return false;
  }
  return true;
}

/** Names, faces and dressing for the people in a thread. */
async function facesFor(playerIds: string[]): Promise<
  Map<
    string,
    {
      displayName: string;
      avatarUrl: string | null;
      frame: string | null;
      ring: string | null;
      aura: string | null;
    }
  >
> {
  const out = new Map<
    string,
    {
      displayName: string;
      avatarUrl: string | null;
      frame: string | null;
      ring: string | null;
      aura: string | null;
    }
  >();
  const ids = [...new Set(playerIds)];
  if (ids.length === 0) return out;

  const [{ data }, wear] = await Promise.all([
    getSupabaseAdmin()
      .from("players")
      .select(
        "id, display_name, avatar_url, avatar_animated, tier, equipped_avatar_frame",
      )
      .in("id", ids),
    avatarWearFor(ids),
  ]);

  for (const row of data ?? []) {
    out.set(row.id, {
      displayName: row.display_name,
      avatarUrl: avatarSrc(avatarPathFor(row)),
      frame: wornFrame(row),
      ring: wear.get(row.id)?.ring ?? null,
      aura: wear.get(row.id)?.aura ?? null,
    });
  }
  return out;
}

/** The thread under a post, oldest first, the way a conversation reads. */
export async function listComments(
  postId: string,
  /** Whose thread it is drawn for: a blocked person's lines are left out. */
  viewerId: string | null = null,
): Promise<PostComment[]> {
  if (!isSupabaseConfigured()) return [];

  const admin = getSupabaseAdmin();
  const readThread = (columns: string) =>
    admin
      .from("flare_post_comments")
      .select(columns)
      .eq("post_id", postId)
      .order("created_at")
      .limit(200);
  type CommentRow = {
    id: string;
    created_at: string;
    player_id: string;
    flare_id: string | null;
    kind: "comment" | "offer";
    body: string;
    mentions?: unknown;
  };
  const BASE = "id, created_at, player_id, flare_id, kind, body";
  const [first, blocked] = await Promise.all([
    readThread(`${BASE}, mentions`),
    viewerId ? blockedSet(viewerId) : Promise.resolve(new Set<string>()),
  ]);
  /* Before migration 20261222090000: the same read without mentions. */
  const { data: rawRows, error } =
    first.error && mentionsColumnMissing(first.error) ? await readThread(BASE) : first;
  const raw = (rawRows ?? []) as unknown as CommentRow[];
  const data = (raw ?? []).filter((row) => !blocked.has(row.player_id));

  if (error) {
    console.error("Could not read the thread", error);
    return [];
  }

  const rows = data ?? [];
  if (rows.length === 0) return [];

  const flareIds = rows.flatMap((row) => (row.flare_id ? [row.flare_id] : []));
  const [faces, named] = await Promise.all([
    facesFor(rows.map((row) => row.player_id)),
    flareIds.length > 0
      ? admin.from("flares").select("id, card_id").in("id", flareIds)
      : Promise.resolve({ data: [] as { id: string; card_id: string }[] }),
  ]);
  const cardIds = (named.data ?? []).map((row) => row.card_id);
  const { data: cards } =
    cardIds.length > 0
      ? await admin.from("cards").select("id, exact_name").in("id", cardIds)
      : { data: [] as { id: string; exact_name: string }[] };
  const cardByFlare = new Map(
    (named.data ?? []).map((row) => [
      row.id,
      (cards ?? []).find((card) => card.id === row.card_id)?.exact_name ?? null,
    ]),
  );

  return rows.map((row) => {
    const face = faces.get(row.player_id);
    return {
      id: row.id,
      createdAt: row.created_at,
      playerId: row.player_id,
      displayName: face?.displayName ?? "A player",
      avatarUrl: face?.avatarUrl ?? null,
      frame: face?.frame ?? null,
      ring: face?.ring ?? null,
      kind: row.kind,
      body: row.body,
      cardName: row.flare_id ? (cardByFlare.get(row.flare_id) ?? null) : null,
      ...mentionsOf(row.body, row.mentions),
    };
  });
}

/** Mentions read back, cleaned again; nothing at all when there are none. */
function mentionsOf(body: string, raw: unknown): { mentions?: CardMention[] } {
  const kept = cleanMentions(body, raw);
  return kept.length > 0 ? { mentions: kept } : {};
}

/** The mentions column, read or written before its migration has run. */
function mentionsColumnMissing(error: { code?: string; message?: string }): boolean {
  return (
    error.code === "42703" ||
    error.code === "PGRST204" ||
    /mentions/.test(error.message ?? "")
  );
}

/** The same hygiene a Flare note gets: one line of ordinary characters. */
function cleanBody(body: string, max: number): string {
  return body.replace(/\s+/g, " ").trim().slice(0, max);
}

/**
 * A comment under a post. The author hears about it once per commenter
 * per post - the same rule messages use - and never about their own.
 */
export async function addComment(
  postId: string,
  playerId: string,
  displayName: string,
  body: string,
  answer: { kind: "offer"; flareId: string } | null = null,
  /** Cards mentioned in it, as the client sent them (cleaned before kept). */
  mentions: unknown = null,
): Promise<PostComment | null> {
  if (!isSupabaseConfigured()) return null;

  const context = await postContext(postId);
  if (!context) return null;
  /* Not under the post of somebody blocked either way: the comment is
     refused exactly as a failed write is, so nothing says why. */
  if (
    context.ownerPlayerId &&
    context.ownerPlayerId !== playerId &&
    (await blockedBetween(context.ownerPlayerId, playerId))
  ) {
    return null;
  }

  const id = await writeComment(postId, playerId, body, answer, mentions);
  if (!id) return null;

  /* An offer already tells the author through the room's own notice;
     a second buzz for the same tap would be noise. */
  if (!answer && context.ownerPlayerId && context.ownerPlayerId !== playerId) {
    await notifyPostComment(
      postId,
      context.ownerPlayerId,
      playerId,
      displayName,
      cleanBody(body, POST_COMMENT_MAX),
      context.pickup ? "pickup" : "Flare",
    );
  }

  const [comment] = await listComments(postId).then((thread) =>
    thread.filter((row) => row.id === id),
  );
  return comment ?? null;
}

/** The player behind a post, or null for a store's post or none. */
export async function postOwnerId(postId: string): Promise<string | null> {
  if (!isSupabaseConfigured()) return null;
  return (await postContext(postId))?.ownerPlayerId ?? null;
}

export type DeleteCommentOutcome =
  { ok: true } | { ok: false; reason: "not-found" | "not-allowed" | "unavailable" };

/**
 * Who may take a line down: the person who wrote it, or the person
 * whose post it sits under. Pure, so the rule is tested on its own.
 */
export function mayDeleteComment(
  viewerId: string,
  commentAuthorId: string,
  postOwnerId: string | null,
): boolean {
  return (
    viewerId === commentAuthorId || (postOwnerId !== null && viewerId === postOwnerId)
  );
}

/**
 * Takes a comment down, for its author or for the post's owner. The id
 * is checked against the post it is said to be under, so a comment id
 * cannot be fished for from another post. Anybody else reads as
 * not-allowed; a comment that is not there reads as not-found.
 */
export async function deleteComment(
  postId: string,
  commentId: string,
  viewerId: string,
): Promise<DeleteCommentOutcome> {
  if (!isSupabaseConfigured()) return { ok: false, reason: "unavailable" };
  const admin = getSupabaseAdmin();

  const { data: comment, error } = await admin
    .from("flare_post_comments")
    .select("id, post_id, player_id")
    .eq("id", commentId)
    .maybeSingle();
  if (error) {
    console.error("Could not read the comment", error);
    return { ok: false, reason: "unavailable" };
  }
  if (!comment || comment.post_id !== postId) return { ok: false, reason: "not-found" };

  /* The post's owner only matters when the viewer did not write it. */
  const ownerId =
    comment.player_id === viewerId
      ? null
      : ((await postContext(postId))?.ownerPlayerId ?? null);
  if (!mayDeleteComment(viewerId, comment.player_id, ownerId)) {
    return { ok: false, reason: "not-allowed" };
  }

  const { error: deleteError } = await admin
    .from("flare_post_comments")
    .delete()
    .eq("id", commentId)
    .eq("post_id", postId);
  if (deleteError) {
    console.error("Could not delete the comment", deleteError);
    return { ok: false, reason: "unavailable" };
  }
  return { ok: true };
}

/**
 * The row alone. An offer writes its thread line through this and
 * never re-reads the thread: the tap that used to take five seconds
 * spent part of them fetching every comment to hand back the one it
 * had just written, which nobody read.
 */
async function writeComment(
  postId: string,
  playerId: string,
  body: string,
  answer: { kind: "offer"; flareId: string } | null,
  mentions: unknown = null,
): Promise<string | null> {
  const clean = cleanBody(body, POST_COMMENT_MAX);
  if (clean.length === 0) return null;
  /* Slurs and explicit words are refused (moderation/objectionable.ts). */
  if (isObjectionable(clean)) return null;

  const row = {
    post_id: postId,
    player_id: playerId,
    body: clean,
    kind: (answer ? "offer" : "comment") as "offer" | "comment",
    flare_id: answer?.flareId ?? null,
  };
  /* Card mentions (card-mentions.ts): only what the text holds. */
  const kept = cleanMentions(clean, mentions);
  const insert = (values: typeof row & { mentions?: CardMention[] }) =>
    getSupabaseAdmin().from("flare_post_comments").insert(values).select("id").single();
  let { data, error } = await insert(
    kept.length > 0 ? { ...row, mentions: kept } : row,
  );
  /* Before migration 20261222090000 the column is not there: the
     comment still goes, its mentions read as plain words. */
  if (error && kept.length > 0 && mentionsColumnMissing(error)) {
    ({ data, error } = await insert(row));
  }

  if (error || !data) {
    console.error("Could not add the comment", error);
    return null;
  }
  return data.id;
}

export type FeedOfferOutcome =
  | { ok: true }
  | { ok: false; reason: "not-found" | "own-flare" | "at-cap" | "unavailable" };

/**
 * "Offer this card", from the Feed: one card, through the same door
 * several cards go through, so the author hears about it the same way
 * and there is one path to keep fast.
 */
export async function offerFromFeed(
  postId: string,
  flareId: string,
  playerId: string,
  displayName: string,
  note: string,
): Promise<FeedOfferOutcome> {
  const outcome = await offerItems(
    postId,
    playerId,
    displayName,
    [{ flareId, quantity: 1 }],
    note,
  );
  if (outcome.ok) return { ok: true };
  switch (outcome.reason) {
    case "own-flare":
    case "at-cap":
    case "unavailable":
      return { ok: false, reason: outcome.reason };
    default:
      return { ok: false, reason: "not-found" };
  }
}

/**
 * The whole post, for the app's post screen: the author, every card
 * with its state, the counts and the thread. The website draws the same
 * from the Feed item plus `listComments`.
 */
export async function postDetail(
  postId: string,
  viewerId: string,
): Promise<PostDetail | null> {
  if (!isSupabaseConfigured()) return null;

  /* The post, who the viewer blocks and the viewer's sessions depend on
     nothing of each other: one round. Each round is a trip to the
     database, and the post screen used to wait on ten of them. */
  const [context, blocked, viewerSessions] = await Promise.all([
    postContext(postId),
    blockedSet(viewerId),
    sessionsForPlayers([viewerId]),
  ]);
  if (!context) return null;
  /* A post by somebody blocked either way is not there for the viewer,
     the same as on the Feed. */
  if (
    context.ownerPlayerId &&
    context.ownerPlayerId !== viewerId &&
    blocked.has(context.ownerPlayerId)
  ) {
    return null;
  }

  const admin = getSupabaseAdmin();
  const viewerSessionIds = new Set(viewerSessions.keys());
  const [ownSession] = [...viewerSessionIds];

  const shown = context.flares.filter((flare) => flare.status !== "cancelled");
  const cardIds = [...new Set(shown.map((flare) => flare.cardId))];

  const wantedPrintings = [
    ...new Set(shown.flatMap((flare) => (flare.printingId ? [flare.printingId] : []))),
  ];
  const [
    cards,
    printings,
    answers,
    social,
    thread,
    faces,
    binder,
    { event, store },
    [huntName, huntStarts],
    remaining,
    pickedPrintings,
  ] = await Promise.all([
    admin
      .from("cards")
      .select("id, exact_name, canonical_card_number")
      .in("id", cardIds),
    admin.from("card_printings").select(PRINTING_COLUMNS).in("card_id", cardIds),
    answersFor(
      shown.map((flare) => flare.id),
      viewerSessionIds,
    ),
    socialForPosts([postId], viewerId),
    listComments(postId, viewerId),
    context.ownerPlayerId ? facesFor([context.ownerPlayerId]) : new Map(),
    ownSession ? heldCards(ownSession) : Promise.resolve([]),
    /* The room, then its store, chained so neither waits on the rest. */
    (async () => {
      const event = context.eventId
        ? await admin
            .from("events")
            .select("name, join_code, store_id")
            .eq("id", context.eventId)
            .maybeSingle()
        : { data: null };
      const store = event.data?.store_id
        ? await admin
            .from("stores")
            .select("name")
            .eq("id", event.data.store_id)
            .maybeSingle()
        : { data: null };
      return { event, store };
    })(),
    context.huntId
      ? Promise.all([
          admin
            .from("hunts")
            .select("name")
            .eq("id", context.huntId)
            .maybeSingle()
            .then((result) => result.data?.name ?? null),
          huntStartPosts([context.huntId]),
        ])
      : Promise.resolve([null, new Map<string, string>()] as const),
    remainingByFlare(context),
    wantedPrintings.length > 0
      ? admin.from("card_printings").select(PRINTING_COLUMNS).in("id", wantedPrintings)
      : Promise.resolve({ data: [] }),
  ]);

  const cardById = new Map((cards.data ?? []).map((row) => [row.id, row]));
  /* Every printing per card, so the art is the best imaged one rather than
     whichever row came first, which could have no scan and draw black. */
  const byCard = new Map<string, CardPrinting[]>();
  for (const row of (printings.data ?? []) as PrintingRow[]) {
    byCard.set(row.card_id, [...(byCard.get(row.card_id) ?? []), toPrinting(row)]);
  }
  const held = heldByCard(binder);
  const printingById = new Map(
    ((pickedPrintings.data ?? []) as PrintingRow[]).map(
      (row) => [row.id, toPrinting(row)] as const,
    ),
  );

  const seen = new Set<string>();
  const drawn: PostCard[] = [];
  for (const flare of shown) {
    if (seen.has(flare.cardId)) continue;
    seen.add(flare.cardId);
    const card = cardById.get(flare.cardId);
    const answer = answers.get(flare.id);
    const printing = flare.printingId ? printingById.get(flare.printingId) : undefined;
    const name = card?.exact_name ?? "Unknown card";
    drawn.push({
      cardId: flare.cardId,
      cardName: name,
      cardNumber: card?.canonical_card_number ?? "",
      imageUrl: cardArt(printing?.imageUrl, byCard.get(flare.cardId) ?? [], name),
      flareId: flare.id,
      state:
        flare.status === "traded" || (remaining.get(flare.id) ?? 1) === 0
          ? "found"
          : answer?.offered
            ? "offered"
            : "open",
      youOffered: answer?.youOffered ?? false,
      match: matchFor({ cardId: flare.cardId, printingId: null }, held),
      printingId: flare.printingId,
      printingLabel: printing ? printingLabel(printing, name) : null,
      quantity: flare.quantity,
      remaining: remaining.get(flare.id) ?? 0,
      huntRequestId: flare.huntRequestId,
      cardNote: flare.cardNote,
      slab: flare.slab,
    });
  }
  /* Cards you hold first, the order the found ones are then moved
     past below; the sort is stable, so this order survives it. Your
     own post is left as you posted it. */
  const postCards = heldFirst(
    drawn,
    (card) => context.ownerPlayerId !== viewerId && card.match !== null,
  );
  const remainingCopies = postCards.reduce((sum, card) => sum + card.remaining, 0);

  const author = context.ownerPlayerId ? faces.get(context.ownerPlayerId) : undefined;
  const counts = social.get(postId) ?? { likes: 0, comments: 0, liked: false };

  return {
    postId,
    author: {
      playerId: context.ownerPlayerId,
      displayName: author?.displayName ?? "A player",
      avatarUrl: author?.avatarUrl ?? null,
      frame: author?.frame ?? null,
      ring: author?.ring ?? null,
      aura: author?.aura ?? null,
    },
    code: event.data?.join_code ?? null,
    storeName: store.data?.name ?? null,
    eventName: event.data?.name ?? null,
    deckLabel: context.deckLabel,
    direction: context.direction,
    caption: context.caption,
    hunt: huntName
      ? {
          id: context.huntId as string,
          name: huntName,
          started: huntStarts.get(context.huntId as string) === postId,
        }
      : null,
    remainingCopies,
    completed: context.direction === "want" && remainingCopies === 0,
    cards: [...postCards].sort(foundLast),
    yours: context.ownerPlayerId === viewerId,
    thread,
    store: context.store,
    pickup: context.pickup,
    ...counts,
  };
}

/**
 * Copies still wanted of every card in a post, from the hunt request
 * when the card is in one and from the flare's own count otherwise,
 * never above what the flare itself asked for.
 */
async function remainingByFlare(context: PostContext): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  const requestIds = context.flares.flatMap((flare) =>
    flare.huntRequestId ? [flare.huntRequestId] : [],
  );
  const { data } =
    requestIds.length > 0
      ? await getSupabaseAdmin()
          .from("hunt_requests")
          .select("id, quantity_needed, quantity_found")
          .in("id", requestIds)
      : {
          data: [] as { id: string; quantity_needed: number; quantity_found: number }[],
        };
  const requestById = new Map((data ?? []).map((row) => [row.id, row]));

  for (const flare of context.flares) {
    if (flare.status !== "open") {
      out.set(flare.id, 0);
      continue;
    }
    const request = flare.huntRequestId
      ? requestById.get(flare.huntRequestId)
      : undefined;
    out.set(
      flare.id,
      request
        ? Math.max(
            0,
            Math.min(flare.quantity, request.quantity_needed - request.quantity_found),
          )
        : Math.max(0, flare.quantity - flare.foundQuantity),
    );
  }
  return out;
}

export type OfferItemsOutcome =
  /** `threadId`: the conversation the offer went to, when it went to one. */
  | { ok: true; offered: number; threadId?: string | null }
  | {
      ok: false;
      reason:
        | "not-found"
        | "own-flare"
        | "at-cap"
        | "unavailable"
        | "nothing-left"
        | "too-many"
        /** A card from the "+" that is not in the viewer's binders. */
        | "not-yours";
    };

/**
 * "I have these", from a post: one offer carrying several cards.
 *
 * Every line is the room's own offer row, under the account's one room
 * identity, sharing an offer batch so the author reads it as one hand
 * raised for three cards. Each quantity is capped at what is still
 * wanted of that card AT THE MOMENT OF THE OFFER - a request answered
 * while the offer was being written is refused for that line, and the
 * caller hears which. Offering never counts as collecting: the copies
 * stay wanted until the author says they have them.
 */
export async function offerItems(
  postId: string,
  playerId: string,
  displayName: string,
  items: { flareId: string; quantity: number }[],
  message: string,
  options: {
    /**
     * Cards of the viewer's from the review's "+" (2026-12-03): with
     * them, the Flare's cards and these go as ONE trade offer and one
     * message (trade-offers.ts `createCardsOffer`).
     */
    give?: OfferLine[];
    /** Write the offers but no message: a hunt sends its own, once. */
    quiet?: boolean;
  } = {},
): Promise<
  OfferItemsOutcome & {
    refused?: string[];
    /** The cards offered, for a caller that writes the message itself. */
    asked?: { cardId: string; printingId: string | null; quantity: number }[];
  }
> {
  if (!isSupabaseConfigured()) return { ok: false, reason: "unavailable" };
  if (items.length === 0) return { ok: false, reason: "nothing-left" };
  const give = options.give ?? [];
  /* Yours, checked before anything is written: never half an offer. */
  if (give.length > 0 && !(await checkOwnGive(playerId, give))) {
    return { ok: false, reason: "not-yours" };
  }

  const context = await postContext(postId);
  if (!context) return { ok: false, reason: "not-found" };
  if (context.ownerPlayerId === playerId) return { ok: false, reason: "own-flare" };
  /* No offers across a block: the post is not there for them. */
  if (
    context.ownerPlayerId &&
    (await blockedBetween(context.ownerPlayerId, playerId))
  ) {
    return { ok: false, reason: "not-found" };
  }

  const session = await binderSessionFor(playerId, displayName, true);
  if (!session) return { ok: false, reason: "unavailable" };
  if (session.id === context.ownerSessionId) return { ok: false, reason: "own-flare" };

  const note = cleanBody(message, MAX_OFFER_MESSAGE) || null;
  const batch = randomUUID();
  const admin = getSupabaseAdmin();

  /*
   * A hand can always go up on an open card. It used to be refused once
   * the copies were all found or spoken for, and the founder's phone
   * showed four cards "answered while you were writing" on a Flare he
   * was looking at: "ppl should still be able to make offers or say
   * they have something even if someone already did." The only card
   * that takes no offer is one that is no longer up at all. Copies are
   * capped at what the Flare asked for.
   */
  let offered = 0;
  const refused: string[] = [];
  for (const item of items) {
    const flare = context.flares.find((row) => row.id === item.flareId);
    if (!flare || flare.status !== "open") {
      refused.push(item.flareId);
      continue;
    }
    const quantity = Math.max(1, Math.min(flare.quantity, Math.round(item.quantity)));

    if (context.eventId) {
      const outcome = await offerTrade(
        item.flareId,
        context.eventId,
        session.id,
        note,
        quantity,
        batch,
      );
      if (!outcome.ok) {
        if (outcome.reason === "at-cap")
          return { ok: false, reason: "at-cap", refused };
        refused.push(item.flareId);
        continue;
      }
    } else {
      const { error } = await admin.from("flare_responses").upsert(
        {
          flare_id: item.flareId,
          responder_session_id: session.id,
          message: note,
          quantity,
          offer_batch: batch,
        },
        { onConflict: "flare_id,responder_session_id" },
      );
      if (error) {
        console.error("Could not record the offer", error);
        refused.push(item.flareId);
        continue;
      }
    }
    offered += 1;
  }

  if (offered === 0) return { ok: false, reason: "nothing-left", refused };

  /*
   * The thread line names the cards: "Offered Ace, Luffy ×2 and Sabo."
   * One read for the names, one write for the line, and the author's
   * notice goes out AFTER the response. Push and email used to be
   * awaited inside the tap, eight seconds allowed for the push alone,
   * which is where "I have this" spent most of its five seconds.
   */
  const sent = items.filter((item) => !refused.includes(item.flareId));
  const cardIds = [
    ...new Set(
      sent.flatMap((item) => {
        const flare = context.flares.find((row) => row.id === item.flareId);
        return flare ? [flare.cardId] : [];
      }),
    ),
  ];
  const { data: cards } = await admin
    .from("cards")
    .select("id, exact_name")
    .in("id", cardIds);
  const nameOf = new Map((cards ?? []).map((row) => [row.id, row.exact_name]));
  const named = sent.map((item) => {
    const flare = context.flares.find((row) => row.id === item.flareId);
    return {
      name: (flare && nameOf.get(flare.cardId)) ?? "a card",
      quantity: Math.max(1, Math.min(flare?.quantity ?? 1, Math.round(item.quantity))),
    };
  });

  /*
   * THE OFFER GOES TO MESSAGES. The founder (2026-11-27), on offers that
   * landed as a comment on the post while binder offers went to the
   * pair's conversation: "do you think these offers should go to
   * messages going forward?", then "yes go". Offers are negotiation, so
   * they are private, and every offer is in one place for both people:
   * the cards (in the Flare's printing) drawn in the chat, the note as
   * the message, and the message's own notification to the poster. The
   * post still reads OFFERED for everyone else.
   */
  const first = sent[0];
  const flareOf = (flareId: string) => context.flares.find((row) => row.id === flareId);
  const asked = sent.flatMap((item) => {
    const flare = flareOf(item.flareId);
    return flare
      ? [
          {
            cardId: flare.cardId,
            printingId: flare.printingId,
            quantity: Math.max(1, Math.min(flare.quantity, Math.round(item.quantity))),
          },
        ]
      : [];
  });
  if (options.quiet && context.ownerPlayerId) {
    return { ok: true, offered, refused, threadId: null, asked };
  }
  /* With cards from the "+": one trade offer and one message, all cards. */
  if (give.length > 0 && context.ownerPlayerId) {
    const combined = await createCardsOffer({
      viewerId: playerId,
      otherId: context.ownerPlayerId,
      asked,
      give,
      note,
    });
    return combined.ok
      ? { ok: true, offered, refused, threadId: combined.threadId }
      : {
          ok: false,
          reason: combined.reason === "not-yours" ? "not-yours" : "unavailable",
        };
  }
  const threadId = context.ownerPlayerId
    ? await sendCardsMessage(
        playerId,
        context.ownerPlayerId,
        /* "I have it", not an offer (2026-12-03). */
        haveItBody(
          named.map((card) =>
            card.quantity > 1 ? `${card.name} ×${card.quantity}` : card.name,
          ),
          [],
          note,
        ),
        sent.flatMap((item) => {
          const flare = flareOf(item.flareId);
          return flare ? [flare.cardId] : [];
        }),
        sent.flatMap((item) => {
          const flare = flareOf(item.flareId);
          return flare ? [flare.printingId] : [];
        }),
      )
    : null;

  /* A guest's post has no Messages: the line in its thread and the
     notice, as before. */
  if (!threadId) {
    await writeComment(
      postId,
      playerId,
      message.trim() || offeredLine(named),
      first ? { kind: "offer", flareId: first.flareId } : null,
    );
    if (first) {
      afterResponse(() =>
        notifyOfferReceived(first.flareId, session.id, displayName, note, {
          count: offered,
        }),
      );
    }
  }

  return { ok: true, offered, refused, threadId };
}

/** Re-exported so the Feed's enrichment and the app route share one door. */
export { answersFor, foundInPosts, socialForPosts };
