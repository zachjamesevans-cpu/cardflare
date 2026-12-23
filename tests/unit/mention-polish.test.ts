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

  it("opens the card page straight over the comments, no preview in between", () => {
    const app = read("mobile/App.tsx");
    const card = read("mobile/src/screens/card.tsx");
    expect(sheet).not.toContain("<MentionPreview");
    expect(sheet).toContain('navigation.navigate("Comments", { postId, cards });');
    expect(app).toContain('name="Comments"');
    expect(app).toContain('animation: route.params.origin ? "none" : "fade",');
    expect(input).toContain(
      "onOpenCard(mention, { x: event.nativeEvent.pageX, y: event.nativeEvent.pageY });",
    );
    /* The keyboard back up on return only if it was up. */
    expect(sheet).toContain("reopenKeyboard.current = keyboardHeight > 0;");
    /* The mentioned printing on the first frame, matched by id. */
    expect(card).toContain("(art.printingIds ?? []).includes(printingId)");
    expect(read("mobile/src/art-carousel.tsx")).toContain(
      "contentOffset={{ x: index * step, y: 0 }}",
    );
    /* No spinner when the art is known. */
    expect(card).toContain("if (!page && known && !missing && !error) {");
  });

  it("keeps the send arrow in place, muted while empty", () => {
    expect(sheet).toContain(
      "<SendArrow onPress={send} disabled={draft.trim().length === 0} />",
    );
  });
});
