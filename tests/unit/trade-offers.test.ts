import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import { cardList, offerLine, offerStatusLine } from "@/lib/trades/trade-offer-copy";

/**
 * Two-way trade offers (2026-12-02). The founder: "attach one of my
 * binders to that offer so they can select things, then choose things
 * they want and send an offer back", any binder (PC included), feedback
 * other than a pop-up, a smoother pick in somebody's binder, and History
 * gone from the profile's foot.
 */

const read = (path: string) =>
  readFileSync(resolve(import.meta.dirname, "../..", path), "utf8");

describe("the words", () => {
  it("say each step in the chat", () => {
    expect(offerLine("sent", "Kaito", ["Shanks", "Yamato"], null)).toBe(
      "Kaito sent a trade offer for Shanks and Yamato.",
    );
    expect(offerLine("changed", "Maya", ["Charizard"], null)).toBe(
      "Maya changed the offer: wants Charizard.",
    );
    expect(offerLine("agreed", "Maya", [], null)).toBe(
      "Maya accepted the trade. Confirm it once you've swapped.",
    );
    expect(cardList(["a", "b", "c", "d", "e"])).toBe("a, b and 3 more");
    expect(offerStatusLine("countered", true, "Maya")).toBe("Your move.");
    expect(offerStatusLine("open", false, "Maya")).toBe("Waiting on Maya.");
  });

  it("are word for word the same on both platforms", () => {
    expect(read("mobile/src/trade-offer-copy.ts")).toBe(
      read("src/lib/trades/trade-offer-copy.ts"),
    );
  });
});

describe("the rules on the server", () => {
  const server = read("src/lib/trades/trade-offers.ts");

  it("starts only from a binder the viewer may see, never their own, never across a block", () => {
    expect(server).toContain(
      'if (ownerId === viewerId) return { ok: false, reason: "yours" };',
    );
    expect(server).toContain("if (await blockedBetween(viewerId, ownerId))");
    expect(server).toContain("if (!(open?.forTrade ? open : brought))");
  });

  it("attaches only the viewer's own binders, any of them", () => {
    expect(server).toContain('.eq("player_id", playerId)');
    expect(server).toMatch(/await ownedBy\(\s*viewerId/);
  });

  it("lets only the side whose turn it is move, and only while it is open", () => {
    expect(server).toContain(
      'if (row.turn_player_id !== viewerId) return { ok: false, reason: "not-your-turn" };',
    );
    expect(server).toContain(
      'if (row.status === "agreed" || row.status === "declined")',
    );
  });

  it("shows attached binders only while the offer is live", () => {
    expect(server).toContain("theirBinders: live ? theirBinders : [],");
  });

  it("keeps chats working before the SQL is run", () => {
    expect(server).toContain('error?.code === "42P01"');
    expect(read("supabase/migrations/20261202090000_trade_offers.sql")).toContain(
      "alter table public.trade_offers enable row level security;",
    );
  });
});

describe("both platforms", () => {
  it("pick with one tap and say Sent in the bar, not a pop-up", () => {
    const binder = read("mobile/src/screens/binder.tsx");
    expect(binder).toContain("onTap={");
    expect(binder).toContain("<OfferBar");
    expect(read("mobile/src/send-offer.tsx")).toContain("sentToLine(sentTo.name)");
    expect(read("src/components/binder/binder-page.tsx")).toContain("<AttachBinders");
  });

  it("show the offer in the chat and open both binders", () => {
    expect(read("mobile/src/screens/thread.tsx")).toContain("<TradeOfferCard");
    expect(read("src/components/local/local-screen.tsx")).toContain("<TradeOfferCard");
    expect(read("mobile/App.tsx")).toContain('name="TradeOffer"');
    expect(read("src/app/offers/[offerId]/page.tsx")).toContain("<TradeOfferEditor");
  });
});

describe("We traded, one line (2026-12-02)", () => {
  it("is a single strip with ✓ and ✕, and no QR code", () => {
    const strip = read("mobile/src/trade-strip.tsx");
    expect(strip).toContain('icon="checkmark"');
    expect(strip).toContain('icon="close"');
    expect(strip).not.toContain('icon="scan-outline"');
    expect(strip).not.toContain('icon="qr-code-outline"');
    expect(read("mobile/src/screens/thread.tsx")).toContain("<TradeStrip");
    expect(read("src/components/local/thread-trade-block.tsx")).toContain(
      "<TradeLine waiting",
    );
  });

  it("leaves its line in the chat once confirmed", async () => {
    const { tradeDoneLine } = await import("@/lib/trades/thread-trade-copy");
    expect(tradeDoneLine("Luffy", 1)).toBe("✓ Traded Luffy");
    expect(tradeDoneLine("Luffy", 3)).toBe("✓ Traded Luffy ×3");
    expect(read("src/lib/trades/thread-trades.ts")).toContain("tradeDoneLine(");
  });

  /* Founder, 2026-12-03: "a confirm trade button on the trade block". */
  it("puts Confirm trade on the agreed trade's card in the chat", () => {
    for (const path of [
      "mobile/src/offer-message-card.tsx",
      "src/components/local/offer-message-card.tsx",
    ]) {
      expect(read(path), path).toContain("CONFIRM_TRADE");
      expect(read(path), path).toContain("TRADE_CONFIRMED");
    }
    for (const path of [
      "mobile/src/screens/thread.tsx",
      "src/components/local/local-screen.tsx",
    ]) {
      expect(read(path), path).toContain('offer?.status === "agreed"');
      expect(read(path), path).toContain(
        "quantity: offer.youGet.length + offer.youGive.length,",
      );
    }
  });
});

describe("answering an offer twice at once (2026-12-17)", () => {
  it("writes only if the offer is still what was checked, and sends nothing otherwise", () => {
    const source = read("src/lib/trades/trade-offers.ts");
    const answer = source.slice(
      source.indexOf("export async function answerOffer("),
      source.indexOf("async function checkSides("),
    );
    /* Compare-and-set on status, round and turn: a second Accept (or an
       Accept racing a Decline) matches no row. */
    expect(answer).toContain('.eq("status", row.status)');
    expect(answer).toContain('.eq("round", row.round)');
    expect(answer).toContain('.eq("turn_player_id", viewerId)');
    expect(answer).toContain('.select("id")');
    /* The no-row branch returns before the chat line is sent. */
    const noRow = answer.indexOf("written.length === 0");
    expect(noRow).toBeGreaterThan(0);
    expect(noRow).toBeLessThan(answer.indexOf("await sendCardsMessage("));
  });
});
