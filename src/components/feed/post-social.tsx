"use client";

import { useEffect, useEffectEvent, useRef, useState, useTransition } from "react";
import { Heart, MessageCircle, PackageCheck } from "lucide-react";

import dynamic from "next/dynamic";
import Link from "next/link";

import { PlayerAvatar } from "@/components/players/player-avatar";
import { Sheet } from "@/components/ui/sheet";
import { Spinner } from "@/components/ui/spinner";
import { useOpened } from "@/components/ui/use-opened";
import { cn } from "@/lib/cn";
import { OPEN_COMMENTS } from "@/lib/feed/open-comments";
import {
  addPostCommentAction,
  deletePostCommentAction,
  loadPostThreadAction,
  togglePostLikeAction,
} from "@/lib/feed/post-actions";
import { FlareMessage, type MessageTarget } from "@/components/feed/flare-message";
import { POST_COMMENT_MAX, type ViewerComment } from "@/lib/feed/post-schema";
import { safeAction } from "@/lib/safe-action";

/* The report sheet is only seen after "Report" is pressed, so its code
   is loaded on that press and not under every post in the Feed. */
const ReportSheet = dynamic(() =>
  import("@/components/players/report-sheet").then((m) => m.ReportSheet),
);

/**
 * The row under a Flare post: a heart with its count, a bubble with its
 * count, and the thread that opens under them.
 *
 * Instagram's shape, on purpose, and no more of it: no likes on
 * comments, no replies to replies. The thread is about one hunt, and
 * the OFFER lines in it are the point - an offer from a card
 * lands here with its note, so the author reads who is bringing what
 * in one place.
 *
 * The heart flips at once and the server settles it; the count follows
 * the flip so the number never lags the finger.
 */
export function PostSocial({
  postId,
  likes: initialLikes,
  liked: initialLiked,
  comments: initialComments,
  offers = 0,
  message = null,
}: {
  postId: string;
  likes: number;
  liked: boolean;
  comments: number;
  /** Hands raised on the post, beside the message action. */
  offers?: number;
  /** The third action: message the poster. Null on your own post. */
  message?: MessageTarget | null;
}) {
  const [liked, setLiked] = useState(initialLiked);
  const [likes, setLikes] = useState(initialLikes);
  const [count, setCount] = useState(initialComments);

  /* The server's word, remembered, so a change in it resets the heart:
     a row that comes to hold a different post must not keep the heart
     of the one it used to show. See the app's PostSocialRow. */
  const [seen, setSeen] = useState({ liked: initialLiked, likes: initialLikes });
  if (seen.liked !== initialLiked || seen.likes !== initialLikes) {
    setSeen({ liked: initialLiked, likes: initialLikes });
    setLiked(initialLiked);
    setLikes(initialLikes);
  }
  const [open, setOpen] = useState(false);
  const [thread, setThread] = useState<ViewerComment[] | null>(null);
  /* A comment's Report and Delete, the app's "⋯" menu as two quiet
     words at the line's end. Report opens the one report sheet. */
  const [reporting, setReporting] = useState<string | null>(null);
  /* Drawn from its first opening on: see the top. */
  const reportOpened = useOpened(reporting !== null);
  const [deleting, startDeleting] = useTransition();

  const removeComment = (commentId: string) => {
    if (deleting || !window.confirm("Delete this comment? It is gone for everyone.")) {
      return;
    }
    startDeleting(async () => {
      setError(null);
      const done = await safeAction(
        () => deletePostCommentAction(postId, commentId),
        false,
      );
      if (!done) {
        setError("Couldn't delete that comment. Try again.");
        return;
      }
      setThread((current) => (current ?? []).filter((row) => row.id !== commentId));
      setCount((current) => Math.max(0, current - 1));
    });
  };
  const [loading, startLoading] = useTransition();
  /* The thread's own: a like in flight must not hold the thread back. */
  const [threadLoading, startThreadLoading] = useTransition();
  const [draft, setDraft] = useState("");
  const [sending, startSending] = useTransition();
  /* A comment that did not post, or a thread that did not load, says
     so: a draft that silently stays put reads as a frozen button. */
  const [error, setError] = useState<string | null>(null);

  const toggleLike = () => {
    const next = !liked;
    setLiked(next);
    setLikes((current) => Math.max(0, current + (next ? 1 : -1)));
    startLoading(async () => {
      const done = await safeAction(() => togglePostLikeAction(postId, next), false);
      if (!done) {
        setLiked(!next);
        setLikes((current) => Math.max(0, current + (next ? -1 : 1)));
      }
    });
  };

  /* The thread, asked for as soon as a pointer comes near the button,
     so the sheet usually opens already filled. */
  const fetchThread = () => {
    if (thread !== null || threadLoading) return;
    setError(null);
    startThreadLoading(async () => {
      try {
        setThread(await loadPostThreadAction(postId));
      } catch {
        setThread(null);
      }
    });
  };

  const openThread = () => {
    setOpen(true);
    /* Already in, or already on its way from the pointer coming near. */
    if (thread !== null || threadLoading) return;
    setError(null);
    startThreadLoading(async () => {
      try {
        setThread(await loadPostThreadAction(postId));
      } catch {
        /* Stop the spinner: the sheet closes with the reason under the
           post, and opening it again tries again. */
        setThread(null);
        setOpen(false);
        setError("Couldn't load comments. Try again.");
      }
    });
  };

  /* "View offer" from a card's zoom: open this post's comments, where
     the offer is a line, and bring them into view. */
  const commentsButton = useRef<HTMLButtonElement>(null);
  const onAsk = useEffectEvent((event: Event) => {
    if ((event as CustomEvent<{ postId: string }>).detail?.postId !== postId) return;
    if (!open) openThread();
    commentsButton.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  });
  useEffect(() => {
    window.addEventListener(OPEN_COMMENTS, onAsk);
    return () => window.removeEventListener(OPEN_COMMENTS, onAsk);
  }, []);

  const send = () => {
    const body = draft.trim();
    if (!body || sending) return;
    setError(null);
    startSending(async () => {
      let comment: ViewerComment | null = null;
      try {
        comment = await addPostCommentAction(postId, body);
      } catch {
        comment = null;
      }
      if (!comment) {
        /* Refused (too many in an hour) or failed: the draft stays so
           nothing typed is lost, and the reason is on screen. */
        setError("Couldn't post that comment. Wait a moment and try again.");
        return;
      }
      setDraft("");
      setThread((current) => [...(current ?? []), comment]);
      setCount((current) => current + 1);
    });
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-4">
        <button
          type="button"
          onClick={toggleLike}
          aria-pressed={liked}
          aria-label={liked ? "Unlike" : "Like"}
          className={cn(
            "flex cursor-pointer items-center gap-1.5 text-sm font-medium transition-colors",
            liked ? "text-accent" : "text-text-secondary hover:text-text-primary",
          )}
        >
          <Heart className={cn("size-5", liked && "fill-current")} aria-hidden="true" />
          <span className="tabular-nums">{likes}</span>
        </button>
        <button
          type="button"
          ref={commentsButton}
          onClick={openThread}
          onPointerEnter={fetchThread}
          onFocus={fetchThread}
          aria-haspopup="dialog"
          aria-label="Show comments"
          className={cn(
            "flex cursor-pointer items-center gap-1.5 text-sm font-medium transition-colors",
            open ? "text-text-primary" : "text-text-secondary hover:text-text-primary",
          )}
        >
          <MessageCircle className="size-5" aria-hidden="true" />
          <span className="tabular-nums">{count}</span>
        </button>
        {message && <FlareMessage target={message} count={offers} />}
      </div>

      {error && !open && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}

      {/* The thread in a sheet over the Feed, not unfolded into it: the
          founder (2026-11-28), "it should just swipe up from bottom to
          show comments, like instagram does". On the web that is the
          site's sheet, faded in on a blur; the app's slides up. */}
      <Sheet
        open={open}
        onClose={() => setOpen(false)}
        title="Comments"
        footer={
          <div className="flex flex-col gap-2">
            <form
              onSubmit={(event) => {
                event.preventDefault();
                send();
              }}
              className="flex items-center gap-2"
            >
              <input
                type="text"
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                maxLength={POST_COMMENT_MAX}
                placeholder="Add a comment"
                aria-label="Add a comment"
                className="min-w-0 flex-1 rounded-[var(--radius-control)] border border-border bg-canvas px-3 py-2 text-sm text-text-primary placeholder:text-text-muted hover:border-border-strong focus:border-accent focus:outline-none"
              />
              <button
                type="submit"
                disabled={sending || draft.trim().length === 0}
                className="shrink-0 cursor-pointer rounded-[var(--radius-control)] border border-border bg-elevated px-3 py-2 text-sm font-semibold text-text-primary transition-colors hover:border-border-strong disabled:cursor-default disabled:opacity-60"
              >
                {sending ? "Posting…" : "Post"}
              </button>
            </form>
            {error && (
              <p role="alert" className="text-sm text-danger">
                {error}
              </p>
            )}
          </div>
        }
      >
        <div className="flex flex-col gap-3">
          {thread === null || (loading && thread === null) ? (
            <p
              role="status"
              className="flex items-center justify-center py-2 text-sm text-text-muted"
            >
              <Spinner size="sm" />
              <span className="sr-only">Loading comments</span>
            </p>
          ) : thread.length === 0 ? (
            <p className="text-sm text-text-muted">Nothing here yet. Say something.</p>
          ) : (
            <ul className="flex flex-col gap-3">
              {thread.map((comment) => (
                <li key={comment.id} className="flex items-start gap-2.5">
                  <Link href={`/p/${comment.playerId}`} className="shrink-0">
                    <PlayerAvatar
                      displayName={comment.displayName}
                      seed={comment.playerId}
                      avatarUrl={comment.avatarUrl}
                      frame={comment.frame}
                      ring={comment.ring}
                      size="sm"
                    />
                  </Link>
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <p className="text-sm text-text-secondary">
                      <Link
                        href={`/p/${comment.playerId}`}
                        className="font-semibold text-text-primary hover:underline"
                      >
                        {comment.displayName}
                      </Link>{" "}
                      {comment.kind === "offer" && (
                        /* The OFFER line: a hand up on a named card. */
                        <span className="inline-flex items-center gap-1 rounded-full border border-accent/30 bg-accent/10 px-2 py-0.5 align-middle text-[11px] font-semibold text-accent uppercase">
                          <PackageCheck className="size-3" aria-hidden="true" />
                          {comment.cardName
                            ? `Offered ${comment.cardName}`
                            : "Offered it"}
                        </span>
                      )}
                    </p>
                    <p className="text-sm break-words text-text-primary">
                      {comment.body}
                    </p>
                  </div>
                  {(!comment.mine || comment.deletable) && (
                    <div className="ml-auto flex shrink-0 gap-2 text-xs text-text-muted">
                      {!comment.mine && (
                        <button
                          type="button"
                          onClick={() => setReporting(comment.id)}
                          className="cursor-pointer hover:text-text-primary"
                        >
                          Report
                        </button>
                      )}
                      {comment.deletable && (
                        <button
                          type="button"
                          onClick={() => removeComment(comment.id)}
                          disabled={deleting}
                          className="cursor-pointer hover:text-text-primary disabled:cursor-default disabled:opacity-60"
                        >
                          Delete
                        </button>
                      )}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}

          {reportOpened && (
            <ReportSheet
              open={reporting !== null}
              onClose={() => setReporting(null)}
              kind="comment"
              targetId={reporting ?? ""}
            />
          )}
        </div>
      </Sheet>
    </div>
  );
}
