import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import {
  activeQuery,
  cleanMentions,
  distinctLabel,
  editWithMentions,
  insertMention,
  liveMentions,
  mentionLabel,
  mentionSegments,
  variantTag,
  type CardMention,
} from "@/lib/cards/card-mentions";

/** Card mentions (2026-12-22): "@Roronoa Zoro" tied to the exact printing. */

const read = (path: string) =>
  readFileSync(resolve(import.meta.dirname, "../..", path), "utf8");
const ZORO = "11111111-1111-4111-8111-111111111111";
const ZORO_AA = "22222222-2222-4222-8222-222222222222";
const SHANKS = "33333333-3333-4333-8333-333333333333";

describe("opening a query", () => {
  it("opens at the start, after a space or a bracket, and holds a multi word name", () => {
    expect(activeQuery("@zo", 3)).toEqual({ start: 0, query: "zo" });
    expect(activeQuery("run @trafalgar la", 17)).toEqual({
      start: 4,
      query: "trafalgar la",
    });
    expect(activeQuery("(@op09-004", 10)).toEqual({ start: 1, query: "op09-004" });
    expect(activeQuery("hey @", 5)).toEqual({ start: 4, query: "" });
  });

  it("never reads an email address, a line break or a space straight after @ as one", () => {
    expect(activeQuery("mail me at zach@example.com", 27)).toBeNull();
    expect(activeQuery("@zoro\nnext", 10)).toBeNull();
    /* One space after the "@" is a slip, still the query (2026-12-23). */
    expect(activeQuery("@ zoro", 6)).toEqual({ start: 0, query: " zoro" });
    expect(activeQuery("@  zoro", 7)).toBeNull();
    expect(activeQuery("no at here", 10)).toBeNull();
  });
});

describe("the label", () => {
  it("is the name, with a short variant only when the printing says one", () => {
    expect(mentionLabel("Roronoa Zoro", "OP-01 · SR")).toBe("Roronoa Zoro");
    expect(mentionLabel("Shanks", "OP-01 · SEC · Alt art")).toBe("Shanks (AA)");
    expect(mentionLabel("Luffy", "OP-05 · SP")).toBe("Luffy (SP)");
    expect(variantTag("OP-09 · Manga")).toBe("Manga");
    expect(variantTag(null)).toBeNull();
  });

  it("tells two different cards with the same label apart by number", () => {
    const existing: CardMention[] = [
      { label: "Shanks", cardId: SHANKS, printingId: null },
    ];
    expect(distinctLabel("Shanks", "OP06-007", existing, ZORO, null)).toBe(
      "Shanks OP06-007",
    );
    expect(distinctLabel("Shanks", "OP01-120", existing, SHANKS, null)).toBe("Shanks");
  });
});

describe("putting a card in", () => {
  it("replaces the query, adds a space, and leaves the cursor after it", () => {
    const text = "Honestly run @zor instead";
    const result = insertMention(text, 13, 17, "Roronoa Zoro");
    expect(result.text).toBe("Honestly run @Roronoa Zoro instead");
    expect(result.text.slice(0, result.cursor)).toBe("Honestly run @Roronoa Zoro ");
  });

  it("works at the end of the text, with emoji before it", () => {
    /* Emoji are two UTF-16 units each, as the text field counts them. */
    const text = "🔥🔥 @sha";
    const result = insertMention(text, text.indexOf("@"), text.length, "Shanks (AA)");
    expect(result.text).toBe("🔥🔥 @Shanks (AA) ");
    expect(result.cursor).toBe(result.text.length);
  });
});

describe("drawing and keeping mentions", () => {
  const mentions: CardMention[] = [
    { label: "Yamato", cardId: ZORO, printingId: null },
    { label: "Roronoa Zoro (AA)", cardId: ZORO, printingId: ZORO_AA },
  ];
  const text = "Would you trade your @Yamato for my @Roronoa Zoro (AA)? 😀";

  it("cuts the text into plain runs and the mentions, in order", () => {
    const segments = mentionSegments(text, mentions);
    expect(segments.map((s) => s.text).join("")).toBe(text);
    expect(segments.filter((s) => s.mention).map((s) => s.text)).toEqual([
      "@Yamato",
      "@Roronoa Zoro (AA)",
    ]);
  });

  it("drops a mention whose words were edited, never showing a wrong card", () => {
    const edited = "Would you trade your @Yamatoo for my @Roronoa Zoro (AA)?";
    expect(liveMentions(edited, mentions).map((m) => m.label)).toEqual([
      "Roronoa Zoro (AA)",
    ]);
  });

  it("takes a whole mention with one backspace at its end", () => {
    const before = "I have @Shanks for you";
    const tagged: CardMention[] = [
      { label: "Shanks", cardId: SHANKS, printingId: null },
    ];
    const after = "I have @Shank for you";
    const result = editWithMentions(before, after, tagged);
    expect(result.text).toBe("I have  for you");
    expect(result.mentions).toEqual([]);
  });

  it("keeps mentions when typing before or after them", () => {
    const tagged: CardMention[] = [
      { label: "Shanks", cardId: SHANKS, printingId: null },
    ];
    const result = editWithMentions("I have @Shanks", "Yes I have @Shanks!", tagged);
    expect(result.mentions).toHaveLength(1);
  });
});

describe("what a server keeps", () => {
  it("keeps only well-formed mentions the text contains, at most ten", () => {
    const raw = [
      { label: "Yamato", cardId: ZORO, printingId: null },
      { label: "Ghost", cardId: ZORO, printingId: null },
      { label: "Bad id", cardId: "not-a-uuid", printingId: null },
      { label: "<script>", cardId: ZORO, printingId: "javascript:alert(1)" },
      "nonsense",
    ];
    expect(cleanMentions("my @Yamato and @Bad id", raw)).toEqual([
      { label: "Yamato", cardId: ZORO, printingId: null },
    ]);
    expect(cleanMentions("text", "not a list")).toEqual([]);
  });

  it("is the same rule on both platforms", () => {
    expect(read("mobile/src/card-mentions.ts")).toBe(
      read("src/lib/cards/card-mentions.ts"),
    );
  });
});

describe("a card put in between two others", () => {
  it("keeps the mentions in the order the text reads", async () => {
    const { orderMentions } = await import("@/lib/cards/card-mentions");
    const a = { label: "Yamato", cardId: ZORO, printingId: null };
    const b = { label: "Shanks", cardId: SHANKS, printingId: null };
    const c = { label: "Roronoa Zoro", cardId: ZORO, printingId: ZORO_AA };
    const text = "@Yamato then @Roronoa Zoro then @Shanks";
    expect(orderMentions(text, [a, b, c]).map((m) => m.label)).toEqual([
      "Yamato",
      "Roronoa Zoro",
      "Shanks",
    ]);
  });
});

describe("a printing as a person reads it", () => {
  it("drops what the catalogue says twice, and names the variant", async () => {
    const { shortPrinting, variantTag: tag } =
      await import("@/lib/cards/card-mentions");
    expect(shortPrinting("OP01 · Secret Rare · Alt Art · Secret Rare · altArt")).toBe(
      "OP01 · Secret Rare · Alt Art",
    );
    expect(tag("OP01 · Secret Rare · Alt Art · Secret Rare · altArt")).toBe("AA");
    expect(tag("OP01 · Secret Rare · Manga Alt Art · Secret Rare · mangaAltArt")).toBe(
      "Manga",
    );
    expect(tag("OP01 · Secret Rare · Foil · Secret Rare · foil")).toBeNull();
  });
});
