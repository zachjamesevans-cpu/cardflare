import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import { tradeBarFacts } from "@/components/players/trade-bar";
import type { BinderSummary } from "@/lib/binder/binder";
import { BINDER_PICK_HINT } from "@/lib/binder/offer-copy";
import type { ProfileFlare } from "@/lib/players/profile";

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

const flare = (over: Partial<ProfileFlare>): ProfileFlare => ({
  id: "f",
  cardId: "c",
  cardName: "Pikachu",
  cardNumber: "1",
  printingLabel: null,
  imageUrl: null,
  quantity: 1,
  direction: "want",
  deckLabel: null,
  match: null,
  ...over,
});

describe("the trade bar's counts", () => {
  it("sums their trade binders' hunt matches and counts the wants you hold", () => {
    const facts = tradeBarFacts(
      [
        binder({ id: "pc", forTrade: false, onYourHunts: 9 }),
        binder({ id: "t1", onYourHunts: 2 }),
        binder({ id: "t2", onYourHunts: 1 }),
      ],
      [
        flare({ id: "1", match: "exact" as ProfileFlare["match"] }),
        flare({ id: "2" }),
        flare({ id: "3", direction: "offering" }),
      ],
    );
    expect(facts).toEqual({ have: 3, want: 1, binderId: "t1" });
  });

  it("has no binder to open when none is up for trade", () => {
    expect(tradeBarFacts([binder({ forTrade: false })], []).binderId).toBeNull();
  });

  it("is only on somebody else's profile, above the tab bar, with room left for it", () => {
    const page = read("src/app/p/[playerId]/page.tsx");
    expect(page).toContain(
      "const trade = other ? tradeBarFacts(profile.binders, profile.flares) : null;",
    );
    expect(page).toContain("<TradeBarSpacer />");
    expect(page.indexOf("if (block.blocked)")).toBeLessThan(page.indexOf("<TradeBar"));
    const bar = read("src/components/players/trade-bar.tsx");
    expect(bar).toContain("{`Trade with ${first}`}");
    expect(bar).toContain("tradeBarCounts(have, want)");
  });
});

describe("the binder page", () => {
  const view = read("src/components/binder/binder-page.tsx");

  it("reads prices after the binder and never waits on them", () => {
    expect(view).toContain("/values`;");
    expect(view).toContain(".catch(() => {});");
    expect(view).toContain('valueTotal > 0 ? ` · ${totalPrice(valueTotal)}` : ""');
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
