import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import * as web from "@/lib/local/offer-message";
import * as app from "../../mobile/src/offer-message";
import {
  catalogueKey,
  checkGive,
  cleanGet,
  offerLineInput,
  swapMoves,
} from "@/lib/trades/offer-lines";
import { sidedOfferLine } from "@/lib/trades/trade-offer-copy";
import { pickedCount } from "@/lib/local/chat-cards-copy";

/**
 * The "+" in a conversation's message box and two-sided offers
 * (2026-12-03). The founder: pick cards from your binders or the whole
 * catalogue, then Send to chat or Offer; an offer says who gives what,
 * and only cards in your own binders can go on "You give".
 */

const read = (path: string) =>
  readFileSync(resolve(import.meta.dirname, "../..", path), "utf8");

const A = "00000000-0000-4000-8000-00000000000a";
const B = "00000000-0000-4000-8000-00000000000b";
const MINE = "00000000-0000-4000-8000-000000000001";
const THEIRS = "00000000-0000-4000-8000-000000000002";
const CARD = "00000000-0000-4000-8000-0000000000c1";
const ART = "00000000-0000-4000-8000-0000000000d1";

describe("You give: only your own binders, enforced on the server", () => {
  const owned = new Map([[MINE, 3]]);

  it("keeps an entry in your own binder, capped at what it holds", () => {
    expect(checkGive([{ entryId: MINE, quantity: 9 }], owned)).toEqual({
      ok: true,
      lines: [{ entryId: MINE, quantity: 3 }],
    });
  });

  it("refuses an entry from somebody else's binder outright", () => {
    expect(checkGive([{ entryId: THEIRS, quantity: 1 }], owned)).toEqual({
      ok: false,
      reason: "not-yours",
    });
  });

  it("refuses a catalogue card nobody asked you for", () => {
    expect(checkGive([{ cardId: CARD, printingId: null, quantity: 1 }], owned)).toEqual(
      { ok: false, reason: "not-yours" },
    );
  });

  it("lets a catalogue card stay when the other side asked for it", () => {
    const asked = [{ cardId: CARD, printingId: ART, quantity: 1 }];
    expect(
      checkGive([{ cardId: CARD, printingId: ART, quantity: 2 }], owned, asked),
    ).toEqual({ ok: true, lines: [{ cardId: CARD, printingId: ART, quantity: 2 }] });
  });

  it("is what the server runs on every offer and every change", () => {
    const server = read("src/lib/trades/trade-offers.ts");
    expect(server).toContain(
      "const give = checkGive(input.give, quantities(owned), input.asked);",
    );
    expect(server).toContain(
      "if (!give.ok) return { ok: false, reason: give.reason };",
    );
    /* Ownership is read from the binders table, by player. */
    expect(server).toMatch(
      /\.from\("binders"\)\s*\.select\("id"\)\s*\.eq\("player_id", playerId\)/,
    );
    /* A new offer: nobody has asked the viewer for anything yet. */
    expect(server).toMatch(/give: input\.give,\s*get: input\.get,\s*asked: \[\],/);
  });

  it("checks each line's shape at the door, both platforms' routes", () => {
    expect(offerLineInput.safeParse({ entryId: MINE, quantity: 1 }).success).toBe(true);
    expect(
      offerLineInput.safeParse({ cardId: CARD, printingId: null, quantity: 1 }).success,
    ).toBe(true);
    expect(
      offerLineInput.safeParse({ entryId: "catalogue:x:any", quantity: 1 }).success,
    ).toBe(false);
    for (const path of [
      "src/app/api/v1/offers/route.ts",
      "src/app/api/v1/offers/[offerId]/route.ts",
      "src/lib/trades/trade-offer-actions.ts",
    ]) {
      expect(read(path)).toContain("offerLineInput");
    }
  });
});

describe("You get: their binders or the catalogue", () => {
  it("keeps their entries and real catalogue cards, drops the rest", () => {
    const known = new Map([[CARD, new Set([ART])]]);
    expect(
      cleanGet(
        [
          { entryId: THEIRS, quantity: 1 },
          { entryId: MINE, quantity: 1 },
          { cardId: CARD, printingId: ART, quantity: 1 },
          { cardId: CARD, printingId: ART, quantity: 1 },
          { cardId: A, printingId: null, quantity: 1 },
        ],
        new Map([[THEIRS, 1]]),
        known,
      ),
    ).toEqual([
      { entryId: THEIRS, quantity: 1 },
      { cardId: CARD, printingId: ART, quantity: 1 },
    ]);
  });
});

describe("an accepted two-sided offer moves cards both ways", () => {
  const entries = new Map([
    [MINE, { binder_id: "binder-a", card_id: "card-mine", printing_id: null }],
    [THEIRS, { binder_id: "binder-b", card_id: "card-theirs", printing_id: "p1" }],
  ]);

  it("takes each side's cards out of the giver's binder and in to the other", () => {
    const moves = swapMoves(
      {
        proposer_id: A,
        receiver_id: B,
        /* A gets B's card and a catalogue card A asked for. */
        proposer_gets: [
          { entryId: THEIRS, quantity: 1 },
          { cardId: CARD, printingId: ART, quantity: 2 },
        ],
        /* B gets A's card. */
        receiver_gets: [{ entryId: MINE, quantity: 1 }],
      },
      entries,
    );
    expect(moves).toEqual([
      {
        giver: B,
        receiver: A,
        cardId: "card-theirs",
        printingId: "p1",
        quantity: 1,
        binderId: "binder-b",
      },
      {
        giver: B,
        receiver: A,
        cardId: CARD,
        printingId: ART,
        quantity: 2,
        /* Looked for in B's binders up for trade (planGave). */
        binderId: null,
      },
      {
        giver: A,
        receiver: B,
        cardId: "card-mine",
        printingId: null,
        quantity: 1,
        binderId: "binder-a",
      },
    ]);
  });

  it("is how the confirmed trade settles the binders", () => {
    const binders = read("src/lib/trades/trade-binders.ts");
    expect(binders).toContain("return swapMoves(offer, byId);");
    expect(binders).toContain("planGave(");
  });
});

describe("the chat's words", () => {
  it("says who gives what on the sent line", () => {
    expect(sidedOfferLine("sent", "Maya", ["Luffy"], ["Shanks", "Ace"], null)).toBe(
      "Maya sent a trade offer: Luffy for Shanks and Ace.",
    );
    expect(sidedOfferLine("sent", "Maya", ["Luffy"], [], "hi")).toBe(
      "Maya sent a trade offer: Luffy.\nhi",
    );
    expect(sidedOfferLine("sent", "Maya", [], ["Ace"], null)).toBe(
      "Maya sent a trade offer: asks for Ace.",
    );
    expect(sidedOfferLine("changed", "Maya", ["Luffy"], ["Ace"], null)).toBe(
      "Maya changed the offer.",
    );
    expect(pickedCount(3)).toBe("3 picked");
  });

  for (const [name, lib] of [
    ["website", web],
    ["app", app],
  ] as const) {
    it(`draws a two-sided offer as two rows on the ${name}`, () => {
      const body = sidedOfferLine(
        "sent",
        "Jordan",
        ["Shanks", "Yamato"],
        ["Zard"],
        "Friday?",
      );
      const view = lib.offerMessageView(body, 3, 2);
      expect(view).toMatchObject({
        kind: "trade-offer",
        giveCount: 2,
        note: "Friday?",
      });
      expect(view?.summary).toBeNull();
      /* Them on top, you below, whoever sent it (2026-12-03). */
      const sides = lib.offerSides(["s", "y", "z"], 2, false, "Jordan");
      expect(sides).toEqual([
        { label: "Jordan gives", cards: ["s", "y"], start: 0 },
        { label: "You give", cards: ["z"], start: 2 },
      ]);
      expect(lib.offerSides(["z"], 0, true, "Jordan")).toEqual([
        { label: "Jordan gives", cards: ["z"], start: 0 },
        { label: "You give", cards: [], start: 0 },
      ]);
      expect(lib.offerSides(["a", "b"], 1, true, "Jordan")).toEqual([
        { label: "Jordan gives", cards: ["b"], start: 1 },
        { label: "You give", cards: ["a"], start: 0 },
      ]);
      /* A finished trade's receipt: both sides, in the past. */
      const receipt = lib.offerMessageView("✓ Traded Robin, Shanks and Ace", 3, 2);
      expect(receipt).toMatchObject({ kind: "traded", giveCount: 2, summary: null });
      expect(lib.offerSides(["r", "s", "a"], 2, false, "Maya", true)).toEqual([
        { label: "Maya gave", cards: ["r", "s"], start: 0 },
        { label: "You gave", cards: ["a"], start: 2 },
      ]);
      expect(lib.tradedWith("Maya")).toBe("With Maya");
      /* An older receipt, without the split, stays the line. */
      expect(lib.offerMessageView("✓ Traded Robin and Ace", 2)?.summary).toBe(
        "✓ Traded Robin and Ace",
      );
      /* An old one-sided offer still reads as it did. */
      expect(
        lib.offerMessageView("Maya sent a trade offer for Ace.", 1)?.giveCount,
      ).toBe(undefined);
    });

    it(`draws cards sent to talk about as the Cards card on the ${name}`, () => {
      const body = lib.sharedCardsBody(["Luffy"], "this one?");
      expect(body).toBe("Shared: Luffy.\n\nthis one?");
      expect(lib.offerMessageView(body, 1)).toEqual({
        kind: "cards",
        title: "Cards",
        summary: null,
        note: "this one?",
      });
      expect(
        lib.offerMessageView(lib.sharedCardsBody(["A", "B"], null), 2)?.note,
      ).toBeNull();
    });
  }

  it("keeps the twins together", () => {
    expect(read("mobile/src/chat-cards-copy.ts")).toBe(
      read("src/lib/local/chat-cards-copy.ts"),
    );
    expect(read("mobile/src/trade-offer-copy.ts")).toBe(
      read("src/lib/trades/trade-offer-copy.ts"),
    );
    const strip = (text: string) => text.split("\n").slice(5).join("\n");
    expect(strip(read("mobile/src/offer-message.ts"))).toBe(
      strip(read("src/lib/local/offer-message.ts")),
    );
  });

  it("has no em dash in the words people read", () => {
    for (const path of [
      "src/lib/local/chat-cards-copy.ts",
      "src/lib/trades/trade-offer-copy.ts",
      "src/lib/local/offer-message.ts",
    ]) {
      expect(read(path)).not.toContain("—");
    }
  });
});

describe("sending cards to the chat", () => {
  const threads = read("src/lib/local/threads.ts");

  it("checks the conversation, the block and that every card exists", () => {
    expect(threads).toContain("export async function shareCardsInThread(");
    expect(threads).toMatch(
      /const thread = await threadForViewer\(threadId, senderId\);/,
    );
    expect(threads).toContain(
      'if (await blockedBetween(senderId, recipient)) return { ok: false, reason: "closed" };',
    );
    expect(threads).toContain(
      "const kept = wanted.filter((pick) => nameOf.has(pick.cardId));",
    );
  });

  it("has a door on both platforms", () => {
    expect(read("src/app/api/v1/local/threads/[threadId]/cards/route.ts")).toContain(
      "shareCardsInThread(",
    );
    expect(read("src/lib/local/actions.ts")).toContain("shareCardsInThread(");
    expect(read("mobile/src/api.ts")).toContain("export const shareCardsInChat");
  });

  it("keeps chats working before the give_count migration has run", () => {
    expect(threads).toContain("missingColumn(error)");
    const sql = read("supabase/migrations/20261209090000_offer_sides.sql");
    expect(sql).toContain("add column if not exists give_count smallint");
    expect(sql).not.toMatch(/drop column|drop table/i);
  });
});

describe("both platforms", () => {
  it("have the + left of the message box with Binders and Search for a card", () => {
    const menu = read("mobile/src/plus-menu.tsx");
    expect(menu).toContain("CHAT_CARDS_COPY.binders");
    expect(menu).toContain("CHAT_CARDS_COPY.search");
    expect(menu).toContain('transformOrigin: "0% 100%"');
    expect(menu).toContain("Animated.spring(grow");
    expect(read("mobile/src/screens/thread.tsx")).toContain("<PlusMenu");
  });

  it("pick into one tray and go on to Send to chat or Offer", () => {
    const pick = read("mobile/src/screens/chat-pick.tsx");
    expect(pick).toContain("CHAT_CARDS_COPY.sendToChat");
    expect(pick).toContain("CHAT_CARDS_COPY.offer");
    expect(pick).toContain("<SearchLabScreen chatPick");
    expect(read("mobile/src/screens/card.tsx")).toContain("CHAT_CARDS_COPY.addThis");
    /* A catalogue card never lands on You give in the app either. */
    expect(read("mobile/src/chat-pick.ts")).toContain(
      'if (target === "give" && card.from !== "you") return false;',
    );
  });

  it("review an offer with both sides, each with its Add", () => {
    const draft = read("mobile/src/screens/offer-draft.tsx");
    expect(draft).toContain("YOU_GIVE");
    expect(draft).toContain("YOU_GET");
    expect(draft).toContain("ADD_TO_SIDE");
    expect(draft).toContain("REMOVE_FROM_OFFER");
    expect(draft).toContain("disabled={empty}");
  });

  it("draw a two-sided offer card in the chat", () => {
    expect(read("mobile/src/offer-message-card.tsx")).toContain("offerSides(");
    expect(read("mobile/src/screens/thread.tsx")).toContain("item.giveCount ?? null");
  });

  it("show a two-sided offer in demo mode", () => {
    expect(read("mobile/src/demo/demo-world.ts")).toMatch(
      /\["shanksSec", "yamatoSec", "charizardBase"\],\s*2,/,
    );
    expect(read("mobile/src/demo/demo-offers.ts")).toContain(
      "export function demoCreateThreadOffer",
    );
  });

  it("send catalogue cards back as card and art, never as their key", () => {
    expect(catalogueKey(CARD, null)).toBe(`catalogue:${CARD}:any`);
    expect(read("mobile/src/screens/trade-offer.tsx")).toContain(
      'key.startsWith("catalogue:") ? [] : [{ entryId: key, quantity }]',
    );
  });
});

describe("your private collection (founder, 2026-12-03)", () => {
  const server = read("src/lib/trades/trade-offers.ts");

  it("lists every binder of yours to pick from, private ones too", () => {
    /* Your own: every visibility. Theirs: only what a visitor may open. */
    expect(read("src/app/api/v1/binders/route.ts")).toContain(
      "listBinders(player.playerId, player.playerId)",
    );
    expect(read("src/lib/local/chat-cards-actions.ts")).toContain(
      "listBinders(owner?.data ?? me, me)",
    );
    expect(read("mobile/src/binder-shelves.tsx")).toContain(
      "const { binders } = await listBinders();",
    );
  });

  it("offers a card from a private binder without ever attaching the binder", () => {
    expect(server).toContain("async function forTradeOnly(");
    expect(server).toContain("...(await forTradeOnly(sides.giveBinderIds))");
    expect(server).toContain("forTradeOnly(sides.giveBinderIds),");
    /* The card is read through the line; a binder the viewer may not
       see is never named on it. */
    expect(server).toContain(
      'out.set(card.entryId, named ? card : { ...card, binderId: "" });',
    );
    expect(server).toContain(
      "cardsOfLines(youGetLines, new Set(theirBinders.map((binder) => binder.id))),",
    );
  });

  it("still only shows the other side's binders they keep public", () => {
    /* You get: their binders a visitor may open, plus what is already on
       the offer; never a private binder's other cards. */
    expect(server).toContain(
      "const open = (await listBinders(input.otherId, input.viewerId)).map(",
    );
    expect(server).toContain(
      "theirIds.includes(entry.binderId) || alreadyOffered.has(entryId)",
    );
  });

  it("has a private binder in demo mode", () => {
    expect(read("mobile/src/demo/demo-offers.ts")).toContain(
      'export const DEMO_PRIVATE_BINDER_ID = "demo-your-private";',
    );
  });
});
