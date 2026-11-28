import { getPostComments, type ThreadComment } from "./api";

/**
 * Each post's comments, asked for once and kept, so the comments sheet
 * opens full. The founder (2026-11-28): "it takes 7 seconds just to load
 * ... it should just swipe up from bottom to show comments, like
 * instagram does."
 *
 * - `prefetchComments` is called by the Feed for the posts on it that
 *   have comments, a couple at a time, so most sheets open already
 *   filled.
 * - `peekComments` answers at once when they are in.
 * - `loadComments` asks (or shares the ask already out), and keeps the
 *   answer a minute before asking again.
 * - `keepComments` stores what the sheet changed (a comment posted or
 *   deleted), so reopening shows it.
 */
const FRESH_MS = 60 * 1000;
/** Prefetches out at once: the Feed's own requests come first. */
const AT_ONCE = 2;

const kept = new Map<string, { at: number; comments: ThreadComment[] }>();
const asking = new Map<string, Promise<ThreadComment[]>>();

export function peekComments(postId: string): ThreadComment[] | null {
  return kept.get(postId)?.comments ?? null;
}

export function keepComments(postId: string, comments: ThreadComment[]): void {
  kept.set(postId, { at: Date.now(), comments });
}

export function loadComments(postId: string): Promise<ThreadComment[]> {
  const out = asking.get(postId);
  if (out) return out;
  const promise = getPostComments(postId)
    .then((comments) => {
      keepComments(postId, comments);
      return comments;
    })
    .finally(() => asking.delete(postId));
  asking.set(postId, promise);
  return promise;
}

const fresh = (postId: string) => {
  const hit = kept.get(postId);
  return hit !== undefined && Date.now() - hit.at < FRESH_MS;
};

let queue: string[] = [];
let running = 0;

function pump(): void {
  while (running < AT_ONCE && queue.length > 0) {
    const postId = queue.shift() as string;
    if (fresh(postId) || asking.has(postId)) continue;
    running += 1;
    void loadComments(postId)
      .catch(() => undefined)
      .finally(() => {
        running -= 1;
        pump();
      });
  }
}

/** Fetches these posts' comments in the background, newest ask first. */
export function prefetchComments(postIds: readonly string[]): void {
  const wanted = postIds.filter((postId) => !fresh(postId) && !asking.has(postId));
  if (wanted.length === 0) return;
  queue = [...wanted, ...queue.filter((postId) => !wanted.includes(postId))];
  pump();
}
