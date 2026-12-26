import { existsSync, readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

import {
  bundlePriceFor,
  endsInLabel,
  previewsCardOnly,
  priceLine,
  savingLabel,
  setSavingLine,
  SHOP_KINDS,
  sortItems,
  toSpendLabel,
  type Sortable,
} from "@/lib/shop/shop-rules";

const read = (path: string) =>
  readFileSync(resolve(import.meta.dirname, "../..", path), "utf8");

const SHOP_FILES = [
  "src/app/shop/page.tsx",
  ...readdirSync(resolve(import.meta.dirname, "../..", "src/components/shop")).map(
    (name) => `src/components/shop/${name}`,
  ),
];

/**
 * The website's shop, /shop (2026-12-03): the founder's "discord for
 * cosmetics" - one page since the founder took the Packs and Locker
 * tabs out (2026-12-03). Embers are
 * never sold: every cosmetic and bundle is bought with Embers OR outright
 * with money. The rules are shared with the app word for word.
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

  it("counts a drop down in days, and in hours only on its final day", () => {
    /* The design audit (2026-12-25): "Ends in 19 days", never "19d 4h". */
    const now = Date.parse("2026-12-01T00:00:00Z");
    const at = (ms: number) => new Date(now + ms).toISOString();
    expect(endsInLabel(at((19 * 24 + 4) * 3600_000 + 60_000), now)).toBe(
      "Ends in 19 days",
    );
    expect(endsInLabel(at((24 + 23) * 3600_000), now)).toBe("Ends in 1 day");
    expect(endsInLabel(at(23 * 3600_000 + 59 * 60_000), now)).toBe("Ends in 23 hours");
    expect(endsInLabel(at(3 * 3600_000 + 20 * 60_000), now)).toBe("Ends in 3 hours");
    expect(endsInLabel(at(3600_000 + 5 * 60_000), now)).toBe("Ends in 1 hour");
    expect(endsInLabel(at(45 * 60_000), now)).toBe("Ends in 45 minutes");
    expect(endsInLabel(at(10_000), now)).toBe("Ends in 1 minute");
    expect(endsInLabel(at(-1), now)).toBeNull();
    expect(endsInLabel(null, now)).toBeNull();
  });

  it("says a price whole, and a set's saving against what it is measured by", () => {
    /* "450 · $9.99 · -25%" could not be read (the design audit). */
    expect(priceLine(450, "$9.99")).toBe("450 Embers or $9.99");
    expect(priceLine(1200)).toBe("1,200 Embers");
    expect(priceLine(450, null)).toBe("450 Embers");
    expect(setSavingLine(450, 600)).toBe("Saves 150 Embers over buying each piece.");
    expect(setSavingLine(600, 600)).toBeNull();
    expect(setSavingLine(0, 0)).toBeNull();
  });

  it("the rules are the app's, word for word", () => {
    expect(read("mobile/src/shop-rules.ts")).toBe(read("src/lib/shop/shop-rules.ts"));
    expect(toSpendLabel(25000)).toBe("25,000 Embers to spend");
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
    /* Compact, right of the title: a flame and the number, with the
       words for a screen reader. */
    expect(page).toContain("aria-label={toSpendLabel(front.balance)}");
    expect(page).not.toContain("<EmberBadge");
  });

  it("is one page: no tabs, no Packs, no Locker (2026-12-03)", () => {
    /* The founder: "remove 'packs' and 'locker' tab from here... i have
       another idea for how ppl will get packs in the future and it's not
       through here, and locker is effectively the same button as we have
       with the magic wand on profile." An old ?tab= link just shows this. */
    expect(page).toContain("<ShopFloor");
    for (const gone of ["SHOP_TABS", "<PackShop", "<Locker", "?tab=", "asked.tab"]) {
      expect(page, gone).not.toContain(gone);
    }
    expect(
      existsSync(
        resolve(import.meta.dirname, "../..", "src/components/shop/locker.tsx"),
      ),
    ).toBe(false);
    /* And nothing else sends anybody to a tab that is gone. */
    for (const path of [
      "src/components/feed/feed-items.tsx",
      "src/app/profile/page.tsx",
    ]) {
      expect(read(path), path).not.toMatch(/\/shop\?tab=/);
    }
  });

  it("sells no Embers anywhere: no tab, no packs, no link to them", () => {
    expect(
      existsSync(
        resolve(import.meta.dirname, "../..", "src/components/shop/embers-shop.tsx"),
      ),
    ).toBe(false);
    for (const file of SHOP_FILES) {
      const source = read(file);
      for (const gone of [
        "EmbersShop",
        "emberPacks",
        "EMBER_PACKS",
        "startEmbersCheckoutAction",
        "embersAddedLine",
        "BOUGHT_EMBERS_NOTE",
        "EMBERS_INTRO",
        "GET_EMBERS",
        "bonusLabel",
        "tab=embers",
        'Embers: "embers"',
      ]) {
        expect(source, `${file} still has ${gone}`).not.toContain(gone);
      }
    }
  });

  it("every cosmetic and bundle buys with money or Embers", () => {
    const buttons = read("src/components/shop/buy-buttons.tsx");
    /* Money: Stripe's hosted checkout, for the item or the bundle. */
    expect(buttons).toContain("startCosmeticCheckoutAction(what)");
    expect(buttons).toContain("onClick={() => buyWithMoney(target)}");
    expect(buttons).toContain("window.location.assign(result.url)");
    expect(buttons).toContain("buyMoneyLabel(wholeMoney.label)");
    /* Embers: the button beside it, disabled with NOT_ENOUGH when short. */
    expect(buttons).toContain("embersLabel(price)");
    expect(buttons).toMatch(/disabled=\{busy \|\| short\}/);
    expect(buttons).toContain("{NOT_ENOUGH}");

    const sheet = read("src/components/shop/item-sheet.tsx");
    expect(sheet).toContain("<BuyButtons");
    expect(sheet).toContain("target={{ slug: item.slug }}");
    expect(sheet).toContain("money={item.money}");
    const bundle = read("src/components/shop/bundle-sheet.tsx");
    expect(bundle).toContain("<BuyButtons");
    expect(bundle).toContain("target={{ bundle: bundle.slug }}");
    expect(bundle).toContain("money={bundle.money}");

    /* The tiles show both prices: "600 Embers or $4.99", and no "-25%". */
    const price = read("src/components/shop/price.tsx");
    expect(price).toContain("embersLabel(price)");
    expect(price).toContain("{OR} {money.label}");
    expect(price).not.toContain("savingLabel");
    expect(read("src/components/shop/shop-floor.tsx")).not.toContain("fullPrice=");
    expect(read("src/components/shop/bundle-sheet.tsx")).toContain(
      "setSavingLine(bundle.price, bundle.fullPrice)",
    );
    expect(read("src/components/shop/item-tile.tsx")).toContain("money={item.money}");
    expect(read("src/components/shop/shop-floor.tsx")).toContain(
      "money={bundle.money}",
    );
  });

  it("back from Stripe, says it is yours or that it is on its way", () => {
    expect(page).toContain('asked.bought === "1"');
    expect(page).toContain("asked.item");
    expect(page).toContain("asked.bundle");
    expect(page).toContain("<BoughtBanner");
    const banner = read("src/components/shop/bought-banner.tsx");
    expect(banner).toContain("boughtLine(bought.name)");
    expect(banner).toContain("onItsWayLine(bought.name)");
    expect(banner).toContain("router.refresh()");
    expect(banner).toContain("wearShopItemAction(");
    expect(banner).toContain("wearBundleAction(");
  });

  it("calls the shop's server actions, not its own", () => {
    const floor = read("src/components/shop/shop-floor.tsx");
    const sheet = read("src/components/shop/item-sheet.tsx");
    const bundle = read("src/components/shop/bundle-sheet.tsx");
    expect(floor).toContain("setWishedAction(");
    expect(floor).toContain("markGiftsSeenAction(");
    expect(sheet).toContain("buyShopItemAction(");
    expect(sheet).toContain("wearShopItemAction(");
    expect(sheet).toContain("giftShopItemAction(");
    expect(bundle).toContain("buyShopBundleAction(");
    expect(bundle).toContain("wearBundleAction(");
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
    for (const file of SHOP_FILES) {
      expect(read(file), file).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    }
  });
});

/**
 * The founder (2026-12-02): "everytime i test a cosmetic, it shows my
 * hearts animated card thing... in this screen it should only show the
 * actual thing it's trying to show off". Try it on, a bundle and the
 * tiles start from an empty look.
 */
describe("the shop's previews show only what they sell", () => {
  it("onlyThese builds a look of just those pieces, and bare drops the frame", async () => {
    const { bare, onlyThese } = await import("@/components/shop/types");
    expect(onlyThese([{ kind: "ring", slug: "frozen" }])).toEqual({ ring: "frozen" });
    expect(
      onlyThese([
        { kind: "ring", slug: "inferno" },
        { kind: "border", slug: "lava" },
      ]),
    ).toEqual({ ring: "inferno", border: "lava" });
    expect(
      bare({
        playerId: "p",
        displayName: "Zac",
        avatarUrl: "a.png",
        frame: "gold",
        cardImage: "c.png",
      }),
    ).toEqual({
      playerId: "p",
      displayName: "Zac",
      avatarUrl: "a.png",
      frame: null,
      cardImage: "c.png",
    });
  });

  it("Try it on and the bundle sheet never start from the worn look", () => {
    for (const path of [
      "src/components/shop/item-sheet.tsx",
      "src/components/shop/bundle-sheet.tsx",
    ]) {
      const source = read(path);
      expect(source, path).toMatch(
        /<LookPreview\s+owner=\{bare\(owner\)\}\s+look=\{onlyThese\(/,
      );
      expect(source, path).not.toMatch(/wearing\(\s*look/);
    }
  });

  it("a card border is tried on the card alone, and every card zooms", () => {
    /* The founder (2026-12-06): a border's Try it on showed his picture
       next to the card; it shows only the card now, bigger. */
    expect(previewsCardOnly("border")).toBe(true);
    for (const kind of SHOP_KINDS.filter((k) => k !== "border"))
      expect(previewsCardOnly(kind)).toBe(false);

    const item = read("src/components/shop/item-sheet.tsx");
    expect(item).toContain("cardOnly={previewsCardOnly(item.kind)}");
    expect(read("mobile/src/shop-sheets.tsx")).toContain(
      "cardOnly={previewsCardOnly(item.kind)}",
    );
    /* Tapping the card opens it full screen, on both platforms. */
    for (const path of [
      "src/components/shop/item-sheet.tsx",
      "src/components/shop/bundle-sheet.tsx",
      "src/components/players/showcase-dress.tsx",
      "mobile/src/shop-sheets.tsx",
      "mobile/src/showcase-dress-sheet.tsx",
    ])
      expect(read(path), path).toContain("<CosmeticZoom");
  });

  it("the bundle tiles start from nothing too", () => {
    const floor = read("src/components/shop/shop-floor.tsx");
    for (const preview of floor.match(/<LookPreview[\s\S]*?\/>/g) ?? [])
      expect(preview).toMatch(/look=\{onlyThese\(/);
  });
});
