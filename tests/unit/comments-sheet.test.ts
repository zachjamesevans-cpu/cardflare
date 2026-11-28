import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Comments that open at once, over the Feed (the founder, 2026-11-28:
 * "it takes 7 seconds just to load, and it opens up an entire new page,
 * when it should just swipe up from bottom to show comments, like
 * instagram does"), and a server that waits on the database less.
 */
const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");

describe("the comments-only request", () => {
  it("reads the thread and who may delete, not the whole post", () => {
    const route = read("src/app/api/v1/posts/[postId]/comments/route.ts");
    expect(route).toContain("listComments(postId, player.playerId)");
    expect(route).toContain("mayDeleteComment(");
    expect(route).not.toContain("postDetail(");
    expect(route).toContain("if (!player) return unauthorized();");
  });
});

describe("the app's comments sheet", () => {
  it("slides up over the Feed instead of opening the post screen", () => {
    const home = read("mobile/src/screens/home.tsx");
    expect(home).toContain("<CommentsSheet");
    expect(home).not.toMatch(
      /onOpenThread=\{\(\) => navigation\.navigate\("FlarePost"/,
    );
    expect(home).toContain("setCommentsFor(item.postId)");
  });

  it("draws what it has at once and asks only for the thread", () => {
    const sheet = read("mobile/src/comments-sheet.tsx");
    expect(sheet).toContain(
      "useState<ThreadComment[] | null>(() => peekComments(postId))",
    );
    expect(sheet).toContain("loadComments(postId)");
    /* Swipe down on its top, or tap above it, to close. */
    expect(sheet).toContain("PanResponder.create(");
    expect(sheet).toContain('accessibilityLabel="Close comments"');
    expect(read("mobile/src/api.ts")).toContain("/comments`");
  });

  it("is fetched ahead for the Feed's posts with comments, a couple at a time, never for a guest", () => {
    const cache = read("mobile/src/comment-cache.ts");
    expect(cache).toContain("const AT_ONCE = 2;");
    const home = read("mobile/src/screens/home.tsx");
    expect(home).toContain("if (threadsAhead && !guest) prefetchComments(");
  });

  it("is one comment line with the post screen", () => {
    expect(read("mobile/src/screens/flare-post.tsx")).toContain("<CommentLine");
    expect(read("mobile/src/comments-sheet.tsx")).toContain("<CommentLine");
  });
});

describe("the website's comments", () => {
  it("open in the site's sheet, fetched as the pointer comes near", () => {
    const social = read("src/components/feed/post-social.tsx");
    expect(social).toContain('title="Comments"');
    expect(social).toContain("onPointerEnter={fetchThread}");
    expect(social).toContain('aria-haspopup="dialog"');
  });
});

describe("the server's waits", () => {
  it("runs where the database is: Supabase is in us-east-2, Vercel's cle1", () => {
    const vercel = JSON.parse(read("vercel.json")) as { regions?: string[] };
    expect(vercel.regions).toEqual(["cle1"]);
  });

  it("reads a post's independent parts side by side", () => {
    const posts = read("src/lib/feed/posts.ts");
    expect(posts).toContain(
      `const [context, blocked, viewerSessions] = await Promise.all([`,
    );
    expect(posts).toContain(
      "const [{ data, error }, { data: post }] = await Promise.all([",
    );
    expect(posts).not.toContain("const remaining = await remainingByFlare(context);");
  });
});
