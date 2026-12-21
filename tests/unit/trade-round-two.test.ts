import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";

import { carriesOffer, haveItBody } from "@/lib/local/offer-message";
import { REFUSED_WORD, sendFailureMessage } from "@/lib/local/message-refusal";
import { planClosures } from "@/lib/trades/closure-plan";
import { doneLine } from "@/lib/trades/trade-binder-copy";
import { compareDraft, leftOffLine } from "@/lib/trades/trade-compare-copy";
import { tradeIdFor } from "@/lib/trades/trade-ids";
import { planTrade } from "@/lib/trades/trade-match-plan";
import {
  OFFER_DROPPED,
  offerLine,
  offerProblem,
  offerStatusLine,
  WITHDRAW,
} from "@/lib/trades/trade-offer-copy";

vi.mock("@/lib/supabase/admin", () => ({
  isSupabaseConfigured: () => false,
  getSupabaseAdmin: () => {
    throw new Error("no database in a unit test");
  },
}));
const { withdrawnBy } = await import("@/lib/trades/trade-offers");
const { isPlainHave } = await import("@/lib/trades/have-trades");

const read = (path: string) => readFileSync(resolve(__dirname, "../..", path), "utf8");

const none = { flares: [], requests: [], wants: [] };
const flare = (over: object) => ({
  id: "f",
  cardId: "luffy",
  printingId: null,
  quantity: 1,
  found: 0,
  requestId: null,
  ...over,
});

describe("a traded card comes off what its new owner was looking for", () => {
  const got = (printingId: string | null, copies = 1) => [
    { cardId: "luffy", printingId, copies },
  ];

  it("closes a Flare for any printing with whichever one came", () => {
    const [need] = planClosures(got("alt"), { ...none, flares: [flare({})] });
    expect(need.flares).toEqual([{ id: "f", copies: 1 }]);
  });

  it("leaves a Flare for another printing up, and one when nobody said which", () => {
    const flares = [flare({ printingId: "manga" })];
    expect(planClosures(got("alt"), { ...none, flares })).toEqual([]);
    expect(planClosures(got(null), { ...none, flares })).toEqual([]);
  });

  it("counts down one that wants more, and keeps its saved want", () => {
    const [need] = planClosures(got(null, 2), {
      ...none,
      flares: [flare({ quantity: 4 })],
      wants: [{ id: "w", cardId: "luffy", printingId: null, quantity: 4 }],
    });
    expect(need.flares).toEqual([{ id: "f", copies: 2 }]);
    expect(need.want).toBeNull();
  });

  it("clears a saved want once nothing is left of it", () => {
    const [need] = planClosures(got(null), {
      ...none,
      wants: [{ id: "w", cardId: "luffy", printingId: null, quantity: 1 }],
    });
    expect(need.want).toEqual({ id: "w", copies: 1, clear: true });
  });

  it("touches nothing about a card they were not looking for", () => {
    expect(
      planClosures([{ cardId: "zoro", printingId: null, copies: 1 }], {
        ...none,
        flares: [flare({})],
      }),
    ).toEqual([]);
  });
});

describe("one thing confirms into one trade", () => {
  const id = "3f1d2c4b-0000-4000-8000-000000000001";
  it("works the id out, the same for both people and different per kind", () => {
    expect(tradeIdFor("offer", id)).toBe(tradeIdFor("offer", id.toUpperCase()));
    expect(tradeIdFor("offer", id)).not.toBe(tradeIdFor("have", id));
    expect(tradeIdFor("have", id)).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
  });
});

describe('an "I have it" can be confirmed', () => {
  const message = (body: string, give_count: number | null = null) => ({
    id: "m",
    body,
    sender_player_id: "maya",
    created_at: "2026-12-21",
    card_id: "luffy",
    card_ids: ["luffy"],
    printing_ids: null,
    give_count,
  });

  it("by its own button when it is plain, by its offer when it has extras", () => {
    const plain = haveItBody(["Luffy"], [], null);
    const extras = haveItBody(["Luffy"], ["Zoro"], null);
    expect(isPlainHave(message(plain))).toBe(true);
    expect(isPlainHave(message(extras, 2))).toBe(false);
    expect(isPlainHave(message("I like Luffy"))).toBe(false);
    /* The offer's state is drawn on the message that carries it. */
    expect(carriesOffer(plain, 1, null)).toBe(false);
    expect(carriesOffer(extras, 2, 2)).toBe(true);
  });

  it("with the same button on both platforms, and nothing under the title", () => {
    for (const card of [
      read("src/components/local/offer-message-card.tsx"),
      read("mobile/src/offer-message-card.tsx"),
    ]) {
      expect(card).toContain('have && "confirm" in have ? (');
      expect(card).toContain("WE_TRADED");
    }
    for (const chat of [
      read("src/components/local/local-screen.tsx"),
      read("mobile/src/screens/thread.tsx"),
    ]) {
      expect(chat).toContain("{ messageId, quantity: 1 }");
      expect(chat).toMatch(/carriesOffer\(/);
    }
  });
});

describe("withdrawing an offer", () => {
  const row = (over: object) => ({
    status: "declined" as const,
    round: 1,
    proposer_id: "zach",
    receiver_id: "maya",
    turn_player_id: "maya",
    ...over,
  });

  it("is told apart from a decline by whose turn it was left on", () => {
    expect(withdrawnBy(row({}))).toBeNull();
    expect(withdrawnBy(row({ turn_player_id: "zach" }))).toBe("zach");
    expect(withdrawnBy(row({ round: 2, turn_player_id: "zach" }))).toBeNull();
    expect(withdrawnBy(row({ round: 2 }))).toBe("maya");
    expect(withdrawnBy(row({ status: "open", turn_player_id: "zach" }))).toBeNull();
  });

  it("says withdrawn, never declined, in the chat and on the card", () => {
    expect(offerLine("withdrawn", "Maya", [], null)).toBe("Maya withdrew the offer.");
    expect(offerStatusLine("declined", false, "Maya", "you")).toBe("You withdrew it.");
    expect(offerStatusLine("declined", false, "Maya", "them")).toBe(
      "Maya withdrew it.",
    );
    expect(offerStatusLine("declined", false, "Maya", null)).toBe("Declined.");
  });

  it("only lands while it is still their move to make", () => {
    const server = read("src/lib/trades/trade-offers.ts");
    const fn = server.slice(server.indexOf("export async function withdrawOffer("));
    for (const guard of [
      '.eq("status", row.status)',
      '.eq("round", row.round)',
      '.eq("turn_player_id", row.turn_player_id)',
    ])
      expect(fn.slice(0, 1800)).toContain(guard);
  });

  it("is offered on both platforms, and a failed answer says so", () => {
    expect(WITHDRAW).toBe("Withdraw offer");
    for (const file of [
      "src/components/trades/trade-offer-card.tsx",
      "src/components/trades/trade-offer-editor.tsx",
      "mobile/src/trade-offer-card.tsx",
      "mobile/src/screens/trade-offer.tsx",
    ])
      expect(read(file), file).toContain("{WITHDRAW}");
    expect(offerProblem("closed")).toBe("This offer is finished.");
    expect(offerProblem(null)).toBe(OFFER_DROPPED);
    expect(read("mobile/src/trade-offer-card.tsx")).toContain("setError(offerProblem(");
  });
});

describe("a room's trade moves the binders", () => {
  it("says what it did in Traded tonight, with the chat's own lines", () => {
    expect(read("src/components/trades/traded-tonight.tsx")).toContain(
      "<RoomTradeBinders",
    );
    expect(read("src/components/trades/room-trade-binders.tsx")).toContain(
      "<BinderLines",
    );
    expect(read("mobile/src/screens/room.tsx")).toContain("<BinderStrip");
    const server = read("src/lib/trades/repository.ts");
    expect(server.match(/await settleTradeBinders\(/g)?.length).toBeGreaterThanOrEqual(
      2,
    );
  });

  it("puts everything one Undo returns on one line", () => {
    const out = [{ name: "Luffy", quantity: 1, binderName: "Trades" }];
    const found = [{ name: "Zoro", quantity: 2 }];
    expect(doneLine({ out: [], found: [] })).toBeNull();
    expect(doneLine({ out })).toBe("Took Luffy out of Trades");
    expect(doneLine({ out: [], found })).toBe("Marked Zoro ×2 found");
    expect(doneLine({ out, found })).toBe(
      "Took Luffy out of Trades. Marked Zoro ×2 found.",
    );
  });

  it("no longer promises Embers or a code to scan", () => {
    for (const file of [
      "src/components/trades/traded-tonight.tsx",
      "src/components/trades/history.tsx",
      "src/components/local/thread-trade-block.tsx",
      "mobile/src/screens/room.tsx",
      "mobile/src/screens/thread.tsx",
      "mobile/src/trade-history.tsx",
    ]) {
      const source = read(file);
      expect(source, file).not.toContain("pays you both");
      expect(source, file).not.toContain("so it earned nothing");
    }
  });
});

describe("Trade with Maya", () => {
  const want = (cardId: string, printingId: string | null = null, quantity = 1) => ({
    cardId,
    printingId,
    quantity,
  });
  const entry = (over: object) => ({
    entryId: "e",
    cardId: "luffy",
    printingId: null,
    quantity: 1,
    forTrade: true,
    ...over,
  });
  const empty = {
    myWants: [],
    theirWants: [],
    theirEntries: [],
    myCards: [],
    myEntries: [],
  };

  it("counts a card once however many binders or printings it is in", () => {
    const both = planTrade({
      ...empty,
      myWants: [want("luffy"), want("luffy", "alt")],
      theirEntries: [
        entry({ entryId: "a" }),
        entry({ entryId: "b", printingId: "alt" }),
      ],
    });
    expect(both.get).toHaveLength(1);
  });

  it("offers the printing asked for, and from a trade binder first", () => {
    const plan = planTrade({
      ...empty,
      theirWants: [want("luffy", "alt", 3)],
      myCards: [{ cardId: "luffy", printingId: "alt" }],
      myEntries: [
        entry({ entryId: "base", quantity: 9 }),
        entry({ entryId: "pc", printingId: "alt", quantity: 9, forTrade: false }),
        entry({ entryId: "trade", printingId: "alt", quantity: 2 }),
      ],
    });
    expect(plan.give).toEqual([
      expect.objectContaining({ entryId: "trade", quantity: 2, match: "exact" }),
    ]);
  });

  it("keeps a card that is in no binder, and says it stays off the offer", () => {
    const plan = planTrade({
      ...empty,
      theirWants: [want("luffy")],
      myCards: [{ cardId: "luffy", printingId: null }],
    });
    expect(plan.give[0].entryId).toBeNull();
    expect(leftOffLine(["Luffy"])).toBe(
      "Luffy is not in your binders, so it won't be on the offer. Add it to a binder first.",
    );
    expect(leftOffLine([])).toBeNull();
  });

  it("never calls the card they are hunting theirs", () => {
    expect(compareDraft("Maya", ["Zoro"], ["Luffy"])).toBe(
      "Hi Maya, up for a trade? I'm after your Zoro. I have the Luffy you're looking for.",
    );
  });

  it("is the same screen on both platforms, and says when it did not load", () => {
    expect(read("mobile/src/trade-compare-copy.ts")).toBe(
      read("src/lib/trades/trade-compare-copy.ts"),
    );
    const web = read("src/components/trades/trade-compare.tsx");
    const app = read("mobile/src/screens/trade-compare.tsx");
    for (const screen of [web, app]) {
      expect(screen).toContain("COMPARE_FAILED");
      /* Them on top, you below; Message first, Send offer last. */
      expect(screen.indexOf("nothingToGet(first)")).toBeLessThan(
        screen.indexOf("nothingToGive(first)"),
      );
      expect(screen.lastIndexOf("messageThem(first)")).toBeLessThan(
        screen.lastIndexOf("SEND_OFFER"),
      );
    }
    expect(web).toContain("createThreadOfferAction(thread.threadId");
    expect(app).toContain("createThreadOffer({");
    /* Both platforms ask the same function. */
    expect(read("src/app/api/v1/trades/match/[playerId]/route.ts")).toContain(
      "tradeMatch(player.playerId, id.data)",
    );
    expect(read("src/app/p/[playerId]/trade/page.tsx")).toContain(
      "tradeMatch(me.playerId, playerId)",
    );
  });
});

describe("the website's chat keeps up", () => {
  const chat = read("src/components/local/local-screen.tsx");

  it("asks every five seconds while in front, by a plain GET", () => {
    expect(chat).toContain("const THREAD_POLL_MS = 5000;");
    expect(chat).toContain('document.visibilityState !== "visible"');
    expect(chat).toContain('document.addEventListener("visibilitychange", back);');
    expect(chat).toContain("`/api/v1/local/threads/${encodeURIComponent(threadId)}`");
    expect(chat).toContain("if (answer === shown.current) return;");
    expect(chat).not.toContain("No live socket in v1");
  });

  it("lets a cookie read a conversation and nothing else", () => {
    const route = read("src/app/api/v1/local/threads/[threadId]/route.ts");
    expect(route.match(/await reader\(request\)/g)).toHaveLength(1);
    expect(route.slice(route.indexOf("export async function POST"))).toContain(
      "await apiPlayer(request)",
    );
  });
});

describe("a chat that never loses what was typed", () => {
  it("clears the box only of what was sent, on both platforms", () => {
    for (const file of [
      "src/components/local/local-screen.tsx",
      "mobile/src/screens/thread.tsx",
    ])
      expect(read(file), file).toContain(
        'setDraft((now) => (tidyMessage(now) === body ? "" : now));',
      );
  });

  it("keeps unsent words, and drops opening words nobody touched", async () => {
    const { draftFor, keepDraft, startDraft } =
      await import("@/components/local/drafts");
    keepDraft("a", "on my way");
    expect(draftFor("a")).toBe("on my way");
    startDraft("b", "Hi Maya");
    keepDraft("b", "Hi Maya");
    startDraft("b", "Hi again");
    expect(draftFor("b")).toBe("Hi again");
    keepDraft("b", "");
    expect(draftFor("b")).toBe("");
  });

  it("says when a word is refused", () => {
    expect(sendFailureMessage("refused")).toBe(REFUSED_WORD);
    expect(read("src/lib/local/threads.ts")).toContain(
      'if (isObjectionable(body)) return "refused";',
    );
    expect(read("mobile/src/screens/thread.tsx")).toContain(
      'setError(serverMessage(caught) ?? "Could not send that. Try again.");',
    );
  });

  it("wraps every action a chat or a trade sends", () => {
    for (const file of [
      "src/components/local/local-screen.tsx",
      "src/components/local/chat-cards.tsx",
      "src/components/trades/history.tsx",
      "src/components/trades/log-trade-sheet.tsx",
      "src/components/trades/trade-compare.tsx",
      "src/components/trades/trade-offer-card.tsx",
      "src/components/trades/trade-offer-editor.tsx",
      "src/components/trades/room-trade-binders.tsx",
    ])
      expect(read(file), file).not.toMatch(/await (?!safeAction)\w+Action\(/);
  });
});
