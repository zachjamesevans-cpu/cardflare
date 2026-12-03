"use server";

import { offerLineInput } from "@/lib/trades/offer-lines";
import { z } from "zod";
import { revalidatePath } from "next/cache";

import { LIMITS } from "@/lib/api/throttle";
import { setCardNote } from "@/lib/flares/card-note-server";
import type { Slab } from "@/lib/flares/slab";
import { setCardSlab } from "@/lib/flares/slab-server";
import { offerFailureMessage } from "@/lib/feed/offer-copy";
import { getViewer, type Viewer } from "@/lib/auth/session";
import { text } from "@/lib/form-value";
import { checkRateLimit } from "@/lib/rate-limit";
import { playerForUser } from "@/lib/players/accounts";
import {
  addComment,
  deleteComment,
  likePost,
  listComments,
  mayDeleteComment,
  offerFromFeed,
  offerItems,
  postDetail,
  postOwnerId,
  unlikePost,
  type PostCard,
  type PostComment,
} from "./posts";
import type { ViewerComment } from "./post-schema";

/**
 * The website's side of a social Flare post.
 *
 * Every action re-derives the player from the session, never from the
 * form: a Server Action is a public POST endpoint. Guests get nothing
 * here - they can read a post in a room, but liking, commenting and
 * offering from the Feed are things an account does.
 */

const MINUTE = 60_000;
/** Hearts an hour, per account. Toggling is cheap; a script is not. */
const LIKE_LIMIT = { limit: 60, windowMs: 60 * MINUTE };
/** Comments an hour, per account. A conversation, not a firehose. */
const COMMENT_LIMIT = { limit: 20, windowMs: 60 * MINUTE };

async function viewerPlayer(
  viewer: Viewer,
): Promise<{ id: string; displayName: string } | null> {
  if (viewer.kind === "anonymous") return null;
  if (viewer.kind === "player") {
    return { id: viewer.playerId, displayName: viewer.playerName };
  }
  const player = await playerForUser(viewer.user.id);
  return player ? { id: player.id, displayName: player.display_name } : null;
}

/** A heart on or off. Returns whether the write landed. */
export async function togglePostLikeAction(
  postId: string,
  liked: boolean,
): Promise<boolean> {
  const player = await viewerPlayer(await getViewer());
  if (!player || !postId) return false;

  if (
    !checkRateLimit(`post-like:${player.id}`, LIKE_LIMIT.limit, LIKE_LIMIT.windowMs)
      .allowed
  ) {
    return false;
  }

  /*
   * No revalidatePath here. The heart is already flipped on screen and
   * the count follows it; rebuilding the whole Feed for every tap of a
   * heart was the most expensive way to say nothing new. The next load
   * reads the real count.
   */
  return liked ? likePost(postId, player.id) : unlikePost(postId, player.id);
}

/**
 * Every card on a post, for the "View all N" sheet when the Feed's rail
 * carried only the first twenty. Null when it cannot be read; the sheet
 * then keeps the cards it has.
 */
export async function loadPostCardsAction(postId: string): Promise<PostCard[] | null> {
  const player = await viewerPlayer(await getViewer());
  if (!player || !postId) return null;
  const post = await postDetail(postId, player.id);
  return post?.cards ?? null;
}

/** The thread, opened on demand rather than shipped with every post. */
export async function loadPostThreadAction(postId: string): Promise<ViewerComment[]> {
  const player = await viewerPlayer(await getViewer());
  if (!player || !postId) return [];
  const [thread, owner] = await Promise.all([
    listComments(postId, player.id),
    postOwnerId(postId),
  ]);
  return thread.map((comment) => ({
    ...comment,
    mine: comment.playerId === player.id,
    deletable: mayDeleteComment(player.id, comment.playerId, owner),
  }));
}

/**
 * Takes a comment down, for its author or the post's owner. The lib
 * checks which; a refusal comes back as false.
 */
export async function deletePostCommentAction(
  postId: string,
  commentId: string,
): Promise<boolean> {
  const player = await viewerPlayer(await getViewer());
  if (!player || !postId || !commentId) return false;
  const outcome = await deleteComment(postId, commentId, player.id);
  if (outcome.ok) revalidatePath("/feed");
  return outcome.ok;
}

/** One line under the post. Returns the line as the thread will show it. */
export async function addPostCommentAction(
  postId: string,
  body: string,
): Promise<ViewerComment | null> {
  const player = await viewerPlayer(await getViewer());
  if (!player || !postId) return null;

  if (
    !checkRateLimit(
      `post-comment:${player.id}`,
      COMMENT_LIMIT.limit,
      COMMENT_LIMIT.windowMs,
    ).allowed
  ) {
    return null;
  }

  const comment = await addComment(postId, player.id, player.displayName, body);
  if (!comment) return null;
  revalidatePath("/feed");
  return { ...comment, mine: true, deletable: true };
}

/**
 * "I have this", from the card's large view in the Feed.
 *
 * A form action so it can sit inside the zoom the same way the room's
 * offer does. The page repaints behind it: the card reads OFFERED, the
 * thread carries the note.
 */
export async function offerFromFeedAction(formData: FormData): Promise<void> {
  const player = await viewerPlayer(await getViewer());
  if (!player) return;

  const postId = text(formData, "postId");
  const flareId = text(formData, "flareId");
  if (!postId || !flareId) return;

  /* The room's own cap on hands raised, per account here since the
     Feed has no room identity to key on until the offer makes one. */
  if (
    !checkRateLimit(
      `offer-feed:${player.id}`,
      LIMITS.offer.limit,
      LIMITS.offer.windowMs,
    ).allowed
  ) {
    return;
  }

  const outcome = await offerFromFeed(
    postId,
    flareId,
    player.id,
    player.displayName,
    text(formData, "note"),
  );
  if (!outcome.ok) console.error(`Feed offer refused: ${outcome.reason}`);

  revalidatePath("/feed");
}

/**
 * "I have these", from a post's full list: several cards, each with how
 * many, in one offer with one optional message. Quantities are capped
 * on the server at what is still wanted; a card answered meanwhile is
 * named in `refused` so the sheet can say so.
 */
export async function offerItemsAction(
  postId: string,
  items: { flareId: string; quantity: number }[],
  message: string,
  /** Cards of yours from the review's "+" (2026-12-03): one offer. */
  give: unknown = [],
): Promise<
  | { ok: true; offered: number; refused: string[]; threadId: string | null }
  | { ok: false; message: string; refused: string[] }
> {
  const player = await viewerPlayer(await getViewer());
  if (!player) return { ok: false, message: "Sign in first.", refused: [] };
  if (!postId || items.length === 0) {
    return { ok: false, message: "Pick a card first.", refused: [] };
  }

  if (
    !checkRateLimit(
      `offer-feed:${player.id}`,
      LIMITS.offer.limit,
      LIMITS.offer.windowMs,
    ).allowed
  ) {
    return { ok: false, message: offerFailureMessage("too-many"), refused: [] };
  }

  const giveLines = z.array(offerLineInput).max(30).safeParse(give);
  if (!giveLines.success) {
    return { ok: false, message: offerFailureMessage("not-yours"), refused: [] };
  }
  const outcome = await offerItems(
    postId,
    player.id,
    player.displayName,
    items,
    message,
    {
      give: giveLines.data,
    },
  );
  revalidatePath("/feed");
  if (!outcome.ok) {
    return {
      ok: false,
      message: offerFailureMessage(outcome.reason),
      refused: outcome.refused ?? [],
    };
  }
  return {
    ok: true,
    offered: outcome.offered,
    refused: outcome.refused ?? [],
    threadId: outcome.threadId ?? null,
  };
}

/**
 * The note on one card of your own post, from "Add a note" / "Edit
 * note" under the card. The owner check is in setCardNote.
 */
export async function setCardNoteAction(
  flareId: string,
  note: string | null,
): Promise<{ ok: true; note: string | null } | { ok: false; message: string }> {
  const player = await viewerPlayer(await getViewer());
  if (!player || !flareId) return { ok: false, message: "Sign in first." };
  if (!checkRateLimit(`card-note:${player.id}`, 60, 60 * 60_000).allowed) {
    return { ok: false, message: "That is a lot at once. Try again in a moment." };
  }
  const result = await setCardNote(player.id, flareId, note);
  if (!result.ok) {
    return {
      ok: false,
      message:
        result.reason === "not-yours"
          ? "That card is not yours."
          : "Could not save that. Try again in a moment.",
    };
  }
  revalidatePath("/feed");
  return { ok: true, note: result.note };
}

/**
 * "Graded?" under your own card on offer: its grader and grade, or back
 * to raw with null. The owner check is in setCardSlab.
 */
export async function setCardSlabAction(
  flareId: string,
  slab: Slab | null,
): Promise<{ ok: true; slab: Slab | null } | { ok: false; message: string }> {
  const player = await viewerPlayer(await getViewer());
  if (!player || !flareId) return { ok: false, message: "Sign in first." };
  if (!checkRateLimit(`card-slab:${player.id}`, 60, 60 * 60_000).allowed) {
    return { ok: false, message: "That is a lot at once. Try again in a moment." };
  }
  const result = await setCardSlab(player.id, flareId, slab);
  if (!result.ok) {
    return {
      ok: false,
      message:
        result.reason === "not-yours"
          ? "That card is not yours."
          : result.reason === "not-showcase"
            ? "Only a card you have can be graded."
            : result.reason === "invalid"
              ? "Pick a grader and a grade."
              : "Could not save that. Try again in a moment.",
    };
  }
  revalidatePath("/feed");
  return { ok: true, slab: result.slab };
}
