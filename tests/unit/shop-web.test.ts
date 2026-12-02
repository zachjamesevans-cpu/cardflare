import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

import {
  bundlePriceFor,
  endsInLabel,
  savingLabel,
  SHOP_TABS,
  sortItems,
  type Sortable,
} from "@/lib/shop/shop-rules";

const read = (path: string) =>
  readFileSync(resolve(import.meta.dirname, "../..", path), "utf8");

/**
 * The website's shop, /shop (2026-12-03): the founder's "discord for
 * cosmetics", with packs, a Locker where things are worn, and Embers
 * for money. The rules are shared with the app word for word.
 */

const item = (slug: string, extra: Partial<Sortable> = {}): Sortable => ({
  slug,
  price: 100,
  rarity: "common",
  owned: false,
  wished: false,
  isNew: false,
  sortOrder: 0,
  ...extra,
});

describe("the shop's rules", () => {
  it("For you puts the wishlist first, then new, and sinks what you own", () => {
    const order = sortItems(
      [
        item("owned", { owned: true, sortOrder: 0 }),
        item("plain", { sortOrder: 1 }),
        item("new", { isNew: true, sortOrder: 2 }),
        item("wished", { wished: true, sortOrder: 3 }),
      ],
      "for-you",
    ).map((entry) => entry.slug);
    expect(order).toEqual(["wished", "new", "plain", "owned"]);
  });

  it("sorts by price and rarity, and shuffles the same way for the same seed", () => {
    const items = [
      item("a", { price: 300, rarity: "rare" }),
      item("b", { price: 100, rarity: "legendary" }),
      item("c", { price: 200, rarity: "common" }),
    ];
    expect(sortItems(items, "price-low").map((e) => e.slug)).toEqual(["b", "c", "a"]);
    expect(sortItems(items, "price-high").map((e) => e.slug)).toEqual(["a", "c", "b"]);
    expect(sortItems(items, "rarity")[0].slug).toBe("b");
    const many = Array.from({ length: 12 }, (_, i) => item(`slug-${i}`));
    expect(sortItems(many, "for-you", 3)).toEqual(sortItems(many, "for-you", 3));
    expect(sortItems(many, "for-you", 3)).not.toEqual(sortItems(many, "for-you", 4));
    /* Never sorts in place: the page's items stay as the server sent them. */
    const before = items.map((e) => e.slug);
    sortItems(items, "price-low");
    expect(items.map((e) => e.slug)).toEqual(before);
  });

  it("a bundle costs only what is left to own, at its own rate", () => {
    const prices: Record<string, number> = { ring: 1000, border: 600, scene: 400 };
    const bundle = { price: 1700, items: ["ring", "border", "scene"] };
    const none = bundlePriceFor(
      bundle,
      (s) => prices[s],
      () => false,
    );
    expect(none).toEqual({ price: 1700, fullPrice: 2000, left: 3 });
    expect(savingLabel(none.price, none.fullPrice)).toBe("-15%");

    const half = bundlePriceFor(
      bundle,
      (s) => prices[s],
      (s) => s === "ring",
    );
    expect(half).toEqual({ price: 850, fullPrice: 1000, left: 2 });

    const all = bundlePriceFor(
      bundle,
      (s) => prices[s],
      () => true,
    );
    expect(all).toEqual({ price: 0, fullPrice: 2000, left: 0 });
  });

  it("says no saving when there is none", () => {
    expect(savingLabel(100, 100)).toBeNull();
    expect(savingLabel(120, 100)).toBeNull();
    expect(savingLabel(0, 0)).toBeNull();
  });

  it("counts a drop down in days, hours and minutes", () => {
    const now = Date.parse("2026-12-01T00:00:00Z");
    const at = (ms: number) => new Date(now + ms).toISOString();
    expect(endsInLabel(at((12 * 24 + 4) * 3600_000 + 60_000), now)).toBe(
      "Ends in 12d 4h",
    );
    expect(endsInLabel(at(3 * 3600_000 + 20 * 60_000), now)).toBe("Ends in 3h 20m");
    expect(endsInLabel(at(45 * 60_000), now)).toBe("Ends in 45m");
    expect(endsInLabel(at(10_000), now)).toBe("Ends in 1m");
    expect(endsInLabel(at(-1), now)).toBeNull();
    expect(endsInLabel(null, now)).toBeNull();
  });

  it("the rules are the app's, word for word", () => {
    expect(read("mobile/src/shop-rules.ts")).toBe(read("src/lib/shop/shop-rules.ts"));
    expect(SHOP_TABS).toEqual(["Shop", "Packs", "Locker", "Embers"]);
  });
});

describe("the /shop page", () => {
  const page = read("src/app/shop/page.tsx");

  it("is for a signed-in player who has finished setup", () => {
    expect(page).toContain('export const dynamic = "force-dynamic"');
    expect(page).toContain('redirect("/login?next=/shop")');
    expect(page).toContain('redirect("/profile/settings")');
    expect(page).toContain('redirect("/welcome")');
    expect(page).toMatch(/needsSetup\(playerId\),\s*ownProfile\(playerId\)/);
  });

  it("reads the floor once and shows the balance, never the earned badge", () => {
    expect(page).toContain("shopFront(playerId)");
    expect(page).toContain("TO_SPEND");
    expect(page).not.toContain("<EmberBadge");
  });

  it("has the four tabs in the app's order, by ?tab=", () => {
    expect(page).toContain("SHOP_TABS.map");
    for (const key of ["shop", "packs", "locker", "embers"]) {
      expect(page).toContain(`${key[0].toUpperCase()}${key.slice(1)}: "${key}"`);
    }
    expect(page).toContain("<ShopFloor");
    expect(page).toContain("<PackShop");
    expect(page).toContain("<Locker");
    expect(page).toContain("<EmbersShop");
    expect(page).toContain("embersAddedLine(");
    expect(page).toContain("BOUGHT_EMBERS_NOTE");
  });

  it("calls the shop's server actions, not its own", () => {
    const floor = read("src/components/shop/shop-floor.tsx");
    const sheet = read("src/components/shop/item-sheet.tsx");
    const bundle = read("src/components/shop/bundle-sheet.tsx");
    const locker = read("src/components/shop/locker.tsx");
    const embers = read("src/components/shop/embers-shop.tsx");
    expect(floor).toContain("setWishedAction(");
    expect(floor).toContain("markGiftsSeenAction(");
    expect(sheet).toContain("buyShopItemAction(");
    expect(sheet).toContain("wearShopItemAction(");
    expect(sheet).toContain("giftShopItemAction(");
    expect(bundle).toContain("buyShopBundleAction(");
    expect(bundle).toContain("wearBundleAction(");
    expect(locker).toContain("wearShopItemAction(");
    expect(locker).toContain("useOptimistic(");
    expect(embers).toContain("startEmbersCheckoutAction(");
    expect(embers).toContain("window.location.assign(");
  });

  it("the old store and every link to it now go to /shop", () => {
    expect(read("src/app/profile/store/page.tsx")).toContain('redirect("/shop")');
    for (const path of [
      "src/app/profile/page.tsx",
      "src/components/players/customize-hub.tsx",
      "src/components/feed/feed-items.tsx",
    ]) {
      expect(read(path)).not.toContain("/profile/store");
    }
  });

  it("draws with the brand tokens, never a literal colour", () => {
    for (const file of [
      "src/app/shop/page.tsx",
      "src/components/shop/shop-floor.tsx",
      "src/components/shop/item-tile.tsx",
      "src/components/shop/item-sheet.tsx",
      "src/components/shop/bundle-sheet.tsx",
      "src/components/shop/locker.tsx",
      "src/components/shop/look-preview.tsx",
      "src/components/shop/rarity.ts",
      "src/components/shop/embers-shop.tsx",
    ]) {
      expect(read(file), file).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    }
  });
});
