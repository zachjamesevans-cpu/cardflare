import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

/**
 * 2026-12-23, the founder: "@'ing a card in the retail version doesn't
 * work ... its just white text. it does work in demo mode though." The
 * comment schema had no `mentions` key, so zod stripped them on the way
 * in. Messages had it all along.
 */
const read = (path: string) =>
  readFileSync(resolve(import.meta.dirname, "../..", path), "utf8");

describe("a comment's card mentions reach the database", () => {
  it("are accepted by the comment action and handed to addComment", () => {
    const route = read("src/app/api/v1/posts/[postId]/route.ts");
    const comment = route.slice(route.indexOf('action: z.literal("comment")'));
    expect(comment.slice(0, 400)).toContain("mentions: z.unknown().optional(),");
    expect(route).toContain("body.mentions ?? null,");
  });

  it("are sent by the app with the comment", () => {
    expect(read("mobile/src/api.ts")).toContain(
      '{ action: "comment", body, mentions }',
    );
  });
});
