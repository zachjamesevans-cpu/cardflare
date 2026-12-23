import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

/** 2026-12-23: @ card mentions the Instagram way (branch mention-inline-list). */

const read = (path: string) =>
  readFileSync(resolve(import.meta.dirname, "../..", path), "utf8");

describe("mentions in the comments sheet", () => {
  const input = read("mobile/src/card-mention-input.tsx");
  const sheet = read("mobile/src/comments-sheet.tsx");

  it("swaps the comments for the card list in the same room, no floating menu", () => {
    expect(sheet).toContain("onSuggestions={setSuggestions}");
    expect(sheet).toContain("<MentionList suggestions={suggestions} />");
    expect(sheet).not.toContain("menuReach=");
    expect(input).toContain(
      "{onSuggestions ? null : <MentionMenu picks={picks} onPick={pick} reach={menuReach} />}",
    );
    /* The comments stay mounted underneath, so their scroll is kept. */
    expect(sheet).toContain("accessibilityElementsHidden={mentionMode}");
  });

  it("shows a centred Comments title", () => {
    expect(sheet).toContain(">Comments</Text>");
  });

  it("never rebuilds the field, so a send keeps the keyboard up", () => {
    expect(input).not.toContain("key={epoch}");
    expect(input).toContain("value.length === 0 ? { height: CONTROL_HEIGHT } : null");
  });

  it("keeps the @ on a published mention", () => {
    expect(input).not.toMatch(/^\s*\{segment\.text\.slice\(1\)\}$/m);
  });
});
