import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

/**
 * The "+" in a conversation and two-sided offers, on the website
 * (2026-12-03). The app's half is held by its own tests.
 */

const read = (path: string) =>
  readFileSync(resolve(import.meta.dirname, "../..", path), "utf8");

const chat = read("src/components/local/chat-cards.tsx");
const screen = read("src/components/local/local-screen.tsx");

describe("the + in the message box", () => {
  it("sits left of the message box and bubbles a menu out of its corner", () => {
    expect(read("src/components/local/message-composer.tsx")).toMatch(
      /\{leading\}\s*<Textarea/,
    );
    expect(screen).toContain("<PlusMenu");
    expect(chat).toContain("origin-bottom-left");
    expect(chat).toContain("scale-[0.6] opacity-0");
    expect(chat).toContain("motion-reduce:transition-none");
    expect(chat).toContain('event.key === "Escape"');
    expect(chat).toContain('document.addEventListener("pointerdown", away)');
  });

  it("offers Binders, then Search for a card, in that order", () => {
    const binders = chat.indexOf("CHAT_CARDS_COPY.binders");
    const search = chat.indexOf("CHAT_CARDS_COPY.search}");
    expect(binders).toBeGreaterThan(-1);
    expect(search).toBeGreaterThan(binders);
  });

  it("picks from the Search tab's own search, art by art", () => {
    expect(chat).toContain("<EverythingSearch");
    expect(chat).toContain("onChatPick=");
    expect(read("src/components/feed/everything-search.tsx")).toContain(
      "onChatPick?: (card: CardResult) => void;",
    );
    expect(chat).toContain("CHAT_CARDS_COPY.addThis");
    /* The Showcase still opens the real card view, every art on it. */
    expect(read("src/components/players/add-showcase-form.tsx")).not.toContain(
      "onChatPick",
    );
  });

  it("keeps one tray across sources, then Send to chat or Offer", () => {
    expect(chat).toContain("pickedCount(count)");
    expect(chat.indexOf("CHAT_CARDS_COPY.sendToChat")).toBeLessThan(
      chat.indexOf("CHAT_CARDS_COPY.offer}"),
    );
    expect(screen).toContain("shareCardsAction(threadId");
    expect(screen).toContain('give: tray.filter((pick) => pick.from === "yours")');
  });
});

describe("the review, both sides", () => {
  /* Them on top, you below (founder, 2026-12-03). */
  it("draws You get then You give, each with its Add", () => {
    expect(chat.indexOf("title={YOU_GET}")).toBeLessThan(
      chat.indexOf("title={YOU_GIVE}"),
    );
    expect(chat).toContain("{ADD_TO_SIDE}");
    expect(chat).toContain("SIDE_EMPTY_GIVE");
    expect(chat).toContain("SIDE_EMPTY_GET");
    expect(chat).toContain("<OfferCardViewer");
    expect(chat).toContain("OFFER_NEEDS_A_CARD");
  });

  it("gives only from your binders, and asks for anything", () => {
    expect(screen).toContain('? ["yours"]');
    expect(screen).toContain('["theirs", "flares", "search"]');
    expect(screen).toContain("createThreadOfferAction(threadId");
    expect(screen).toMatch(/pick\.entryId \? \[\{ entryId: pick\.entryId/);
  });
});

describe("the offer in the chat", () => {
  it("shows two rows with the divider when the message says where the line falls", () => {
    const card = read("src/components/local/offer-message-card.tsx");
    expect(card).toMatch(
      /offerSides\(\s*cards,\s*view\.giveCount,\s*yours,\s*theirName,\s*view\.kind === "traded",\s*\)/,
    );
    expect(card).toContain("{OFFER_SIDES_DIVIDER}");
    expect(card).toContain("{OFFER_SIDE_EMPTY}");
    expect(screen).toContain("message.giveCount ?? null");
  });

  it("sends a catalogue card back as a card, never as its key", () => {
    expect(read("src/components/trades/trade-offer-editor.tsx")).toContain(
      "[{ cardId: asked.cardId, printingId: asked.printingId, quantity }]",
    );
  });
});
