import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import {
  binderTotal,
  marketFor,
  picksTotal,
  pocketPrice,
  totalPrice,
} from "@/lib/binder/binder-value";
import { tradeBarCounts } from "@/lib/players/trade-bar-copy";

/**
 * Prices on binder pockets, the binder's total, the picks' value, and
 * the trade bar's words (2026-12-18): the founder, after watching a
 * competitor's binder, "highlighted them when u tapped them then added
 * the total value at bottom".
 */

const read = (path: string) =>
  readFileSync(resolve(import.meta.dirname, "../..", path), "utf8");

describe("a pocket's price", () => {
  const printings = [
    { printingId: "foil", variant: "foil", market: 40 },
    { printingId: "plain", variant: "normal", market: 4.5 },
    { printingId: "alt", variant: "altArt", market: 120 },
    { printingId: "none", variant: "promo", market: null },
  ];

  it("is the printing the owner put in, when it has a price", () => {
    expect(marketFor(printings, "alt")).toBe(120);
  });

  it("is the plain printing for any printing, never the rarest", () => {
    expect(marketFor(printings, null)).toBe(4.5);
    expect(marketFor(printings, "none")).toBe(4.5);
    expect(
      marketFor(
        [
          { printingId: "a", variant: "foil", market: 9 },
          { printingId: "b", variant: "altArt", market: 3 },
        ],
        null,
      ),
    ).toBe(3);
  });

  it("is nothing when nothing is priced", () => {
    expect(marketFor([], null)).toBeNull();
    expect(
      marketFor([{ printingId: "x", variant: "normal", market: null }], "x"),
    ).toBeNull();
  });

  it("reads $41 from ten dollars up and $8.24 under", () => {
    expect(pocketPrice(41.2)).toBe("$41");
    expect(pocketPrice(1234.5)).toBe("$1,235");
    expect(pocketPrice(8.237)).toBe("$8.24");
    expect(totalPrice(1583.4)).toBe("$1,583");
  });
});

describe("the sums", () => {
  const cards = [
    { entryId: "a", quantity: 1 },
    { entryId: "b", quantity: 3 },
    { entryId: "c", quantity: 1 },
  ];
  const values = { a: 10, b: 2.5, c: null };

  it("counts copies and skips unpriced pockets", () => {
    expect(binderTotal(cards, values)).toBe(17.5);
  });

  it("values the picks by copies picked", () => {
    expect(picksTotal({ a: 1, b: 2, c: 1 }, values)).toBe(15);
    expect(picksTotal({}, values)).toBe(0);
  });
});

describe("the trade bar's words", () => {
  it("says both sides, one side, or nothing", () => {
    expect(tradeBarCounts(3, 2)).toBe("3 you want · wants 2 of yours");
    expect(tradeBarCounts(1, 0)).toBe("1 you want");
    expect(tradeBarCounts(0, 1)).toBe("wants 1 of yours");
    expect(tradeBarCounts(0, 0)).toBeNull();
  });
});

describe("both platforms", () => {
  it("say the same words: the twins are byte for byte", () => {
    expect(read("mobile/src/binder-value.ts")).toBe(
      read("src/lib/binder/binder-value.ts"),
    );
    expect(read("mobile/src/trade-bar-copy.ts")).toBe(
      read("src/lib/players/trade-bar-copy.ts"),
    );
  });

  it("only price a binder the viewer may already see", () => {
    const route = read(
      "src/app/api/players/[playerId]/binders/[binderId]/values/route.ts",
    );
    expect(route).toContain("mayLook(request)");
    expect(route).toContain("readBinder(playerId, me, id.data)");
    expect(route.indexOf("readBinder(")).toBeLessThan(route.indexOf("binderValues("));
  });

  it("put the trade bar on somebody else's profile only, and the picks' value on the offer bar", () => {
    const profile = read("mobile/src/screens/player-profile.tsx");
    expect(profile).toContain("other && !profile.blocked && !profile.blockedBy ? (");
    expect(profile).toContain("<TradeBar");
    const binder = read("mobile/src/screens/binder.tsx");
    expect(binder).toContain("value={picksTotal(picks, values)}");
    expect(binder).toContain("targeted={targeted || picked}");
    expect(read("mobile/App.tsx")).toContain('name="TradeCompare"');
  });
});
