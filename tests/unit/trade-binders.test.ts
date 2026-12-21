import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import { inLine, outLine } from "@/lib/trades/trade-binder-copy";

/**
 * A confirmed trade moves the cards in the binders (2026-12-02). The
 * founder: "once i log and complete a trade with someone, that card gets
 * removed from my binder right?" The giver's copies come out with an
 * Undo; the receiver picks a binder in one tap.
 */

const read = (path: string) =>
  readFileSync(resolve(import.meta.dirname, "../..", path), "utf8");

describe("the words", () => {
  it("say what came out and offer where it goes in", () => {
    expect(outLine([{ name: "Luffy", quantity: 3, binderName: "Trades" }])).toBe(
      "Took Luffy ×3 out of Trades",
    );
    expect(
      outLine([
        { name: "Robin", quantity: 1, binderName: "Trades" },
        { name: "Shanks", quantity: 1, binderName: "PC" },
      ]),
    ).toBe("Took Robin and Shanks out of Trades and PC");
    expect(inLine([{ name: "Charizard", quantity: 1 }])).toBe("Add Charizard to");
  });

  it("are word for word the same on both platforms", () => {
    expect(read("mobile/src/trade-binder-copy.ts")).toBe(
      read("src/lib/trades/trade-binder-copy.ts"),
    );
  });
});

describe("the server", () => {
  const server = read("src/lib/trades/trade-binders.ts");
  const trades = read("src/lib/trades/thread-trades.ts");

  it("moves the binders once, when the trade is confirmed", () => {
    expect(trades).toMatch(
      /awardTradeEmbers\(trade\.id, "acknowledged"\);\s*await settleTradeBinders\(trade\.id\);/,
    );
    expect(server).toContain('.is("binder_settled_at", null)');
    expect(server).toContain('.not("acknowledged_at", "is", null)');
  });

  it("takes a swap's cards from the exact binder entries the offer named", () => {
    expect(server).toContain('.eq("trade_id", trade.id)');
    expect(server).toContain("return swapMoves(offer, byId);");
    expect(read("src/lib/trades/offer-lines.ts")).toContain(
      "binderId: entry.binder_id",
    );
    /* Claimed before the trade counts, by whoever got there first. */
    expect(trades).toContain(".update({ trade_id: tradeId })");
  });

  it("otherwise takes copies only from binders up for trade, as a logged trade does", () => {
    expect(server).toContain("planGave(");
    expect(server).toContain("await tradeHoldings(giver, line.cardId)");
  });

  it("claims the viewer's own rows before moving anything, so a double tap cannot", () => {
    expect(server).toMatch(
      /\.eq\("player_id", viewerId\)\s*\.eq\("kind", kind\)\s*\.is\("closed_at", null\)/,
    );
  });

  it("adds only to a binder the viewer owns", () => {
    expect(server).toMatch(
      /\.eq\("id", answer\.binderId\)\s*\.eq\("player_id", viewerId\)/,
    );
  });

  it("keeps working before the migration has run", () => {
    expect(server).toContain('error?.code === "42P01" || error?.code === "42703"');
  });
});

describe("both platforms", () => {
  it("draw the binder lines under a confirmed trade", () => {
    expect(read("src/components/local/thread-trade-block.tsx")).toContain(
      "<BinderLines",
    );
    expect(read("mobile/src/screens/thread.tsx")).toContain("<BinderStrip");
  });

  it("tie We swapped to its offer", () => {
    expect(read("src/components/local/local-screen.tsx")).toContain(
      "offerId: offer.id,",
    );
    expect(read("mobile/src/screens/thread.tsx")).toContain("offerId: offer.id,");
  });

  it("read the app's answer through readJsonPayload", () => {
    expect(
      read("src/app/api/v1/local/threads/[threadId]/trade/binders/route.ts"),
    ).toContain("readJsonPayload(request)");
  });
});
