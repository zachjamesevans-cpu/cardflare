import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import { tradeBinderOf } from "@/components/players/trade-bar";
import type { BinderSummary } from "@/lib/binder/binder";
import { BINDER_PICK_HINT } from "@/lib/binder/offer-copy";

/**
 * The website's half of binder prices, picked pockets and the trade
 * bar (2026-12-18), in the app's words.
 */

const read = (path: string) =>
  readFileSync(resolve(import.meta.dirname, "../..", path), "utf8");

const binder = (over: Partial<BinderSummary>): BinderSummary =>
  ({
    id: "b",
    name: "Trades",
    isDefault: false,
    forTrade: true,
    isPublic: true,
    count: 5,
    layout: 3,
    cover: "classic",
    onYourHunts: 0,
    ...over,
  }) as BinderSummary;

describe("the trade bar", () => {
  it("opens the first binder up for trade when nothing matches", () => {
    expect(
      tradeBinderOf([binder({ id: "pc", forTrade: false }), binder({ id: "t1" })]),
    ).toBe("t1");
    expect(tradeBinderOf([binder({ forTrade: false })])).toBeNull();
  });

  it("is only on somebody else's profile, and never past a block", () => {
    const page = read("src/app/p/[playerId]/page.tsx");
    expect(page).toMatch(/\{other && \(\s*<Suspense fallback=\{null\}>\s*<TradeBarFor/);
    expect(page.indexOf("if (block.blocked)")).toBeLessThan(
      page.indexOf("<TradeBarFor"),
    );
  });

  it("opens the compare screen on a match, and counts what that screen shows", () => {
    const bar = read("src/components/players/trade-bar.tsx");
    expect(bar).toContain("<TradeBarSpacer />");
    expect(bar).toContain("{`Trade with ${first}`}");
    expect(bar).toContain("tradeBarCounts(have, want)");
    expect(bar).toContain("? `/p/${player}/trade`");
    expect(bar).toContain("await tradeMatchCounts(viewerId, playerId)");
    expect(bar).toContain("if (!matched && !binderId) return null;");
  });
});

describe("the binder page", () => {
  const view = read("src/components/binder/binder-page.tsx");

  it("reads prices after the binder and never waits on them", () => {
    expect(view).toContain("/values`;");
    expect(view).toContain(".catch(() => {});");
    /* The value alone under the name (2026-12-22). */
    expect(view).toMatch(
      /\{worth && \(\s*<span className="text-sm text-text-muted tabular-nums">\{worth\}<\/span>/,
    );
    expect(view).toContain("price={values[card.entryId] ?? null}");
  });

  it("rings a picked pocket and says the picks' value on the offer bar", () => {
    expect(view).toContain('picked && !own && "ring-2 ring-accent"');
    expect(view).toContain("const picksValue = picksTotal(offers.picks, values);");
    expect(view).toContain("{totalPrice(picksValue)}");
    expect(BINDER_PICK_HINT).toBe(
      read("mobile/src/send-offer.tsx").match(/PICK_HINT = "([^"]+)"/)?.[1],
    );
  });

  it("raises the price above the pocket's strip", () => {
    const pockets = read("src/components/binder/pockets.tsx");
    expect(pockets).toContain(
      'card.onYourHunt || fresh ? "bottom-[18px]" : "bottom-1"',
    );
  });
});
