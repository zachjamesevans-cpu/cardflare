import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

/** 2026-12-23: the @ card mention made to feel immediate (branch mention-polish). */

const read = (path: string) =>
  readFileSync(resolve(import.meta.dirname, "../..", path), "utf8");

describe("the mention polish", () => {
  const input = read("mobile/src/card-mention-input.tsx");
  const sheet = read("mobile/src/comments-sheet.tsx");
  const art = read("mobile/src/mention-art.ts");

  it("answers a search asked before at once, and waits only 120ms for a new one", () => {
    expect(input).toContain("const known = searched.get(search.toLowerCase());");
    expect(input).toContain("const SEARCH_PAUSE_MS = 120;");
  });

  it("knows a mention's art before it is tapped, and warms it on disk", () => {
    expect(art).toContain('Image.prefetch(value.imageUrl, "disk")');
    expect(input).toContain(
      "for (const mention of mentions) void prefetchMention(mention);",
    );
    expect(input).toContain("setKnown(artFor(mention));");
  });

  it("never drops the keyboard when a card name is tapped", () => {
    expect(sheet).not.toMatch(
      /onTouchStart=\{\(\) => \{\s*if \(keyboardHeight > 0\) Keyboard\.dismiss\(\);\s*\}\}\s*>\s*\{thread/,
    );
    expect(sheet).toContain("keyboardHeight={keyboardHeight}");
  });

  it("rises from the tapped name on a spring and goes back to it", () => {
    expect(input).toContain(
      "onOpenCard(mention, { x: event.nativeEvent.pageX, y: event.nativeEvent.pageY });",
    );
    expect(input).toContain(
      "withSpring(1, { damping: 26, stiffness: 300, mass: 0.9 })",
    );
    expect(input).toContain(
      "withTiming(0, { duration: 220, easing: Easing.out(Easing.cubic) }",
    );
    expect(input).toContain("View card details");
  });

  it("keeps the send arrow in place, muted while empty", () => {
    expect(sheet).toContain(
      "<SendArrow onPress={send} disabled={draft.trim().length === 0} />",
    );
  });
});
