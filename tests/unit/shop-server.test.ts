import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import {
  bundlePriceFor,
  EMBER_PACKS,
  emberPackByProduct,
  endsInLabel,
  savingLabel,
  sortItems,
} from "@/lib/shop/shop-rules";

/**
 * The shop, rebuilt like Discord's (2026-12-03): drops, bundles, a
 * wishlist, gifting, and Embers bought with money that never count on
 * the badge.
 */

const read = (path: string) =>
  readFileSync(resolve(import.meta.dirname, "../..", path), "utf8");

describe("bundles", () => {
  const prices: Record<string, number> = { a: 600, b: 450, c: 500, d: 700 };
  const bundle = { price: 1900, items: ["a", "b", "c", "d"] };

  it("cost the bundle price when you own none of it", () => {
    const priced = bundlePriceFor(
      bundle,
      (s) => prices[s],
      () => false,
    );
    expect(priced).toEqual({ price: 1900, fullPrice: 2250, left: 4 });
    expect(savingLabel(priced.price, priced.fullPrice)).toBe("-16%");
  });

  it("charge only for what you still need, at the bundle's rate", () => {
    const priced = bundlePriceFor(
      bundle,
      (s) => prices[s],
      (s) => s === "d",
    );
    expect(priced.left).toBe(3);
    expect(priced.fullPrice).toBe(1550);
    expect(priced.price).toBe(Math.round(1550 * (1900 / 2250)));
  });

  it("are free and owned once you have every piece", () => {
    expect(
      bundlePriceFor(
        bundle,
        (s) => prices[s],
        () => true,
      ),
    ).toEqual({
      price: 0,
      fullPrice: 2250,
      left: 0,
    });
  });
});

describe("the grid", () => {
  const item = (
    slug: string,
    extra: Partial<Parameters<typeof sortItems>[0][number]>,
  ) => ({
    slug,
    price: 100,
    rarity: "common" as const,
    owned: false,
    wished: false,
    isNew: false,
    sortOrder: 0,
    ...extra,
  });

  it("puts wishes first and owned things last, for you", () => {
    const sorted = sortItems(
      [
        item("owned", { owned: true }),
        item("plain", {}),
        item("wish", { wished: true }),
      ],
      "for-you",
    );
    expect(sorted.map((i) => i.slug)).toEqual(["wish", "plain", "owned"]);
  });

  it("sorts by price and rarity when asked", () => {
    const list = [
      item("cheap", { price: 10 }),
      item("dear", { price: 900, rarity: "legendary" }),
    ];
    expect(sortItems(list, "price-high")[0].slug).toBe("dear");
    expect(sortItems(list, "price-low")[0].slug).toBe("cheap");
    expect(sortItems(list, "rarity")[0].slug).toBe("dear");
  });

  it("counts down a drop", () => {
    const now = Date.parse("2026-12-03T00:00:00Z");
    expect(endsInLabel("2026-12-05T04:00:00Z", now)).toBe("Ends in 2d 4h");
    expect(endsInLabel("2026-12-03T03:20:00Z", now)).toBe("Ends in 3h 20m");
    expect(endsInLabel("2026-12-02T00:00:00Z", now)).toBeNull();
  });
});

describe("Embers for money", () => {
  const purchases = read("src/lib/shop/ember-purchases.ts");

  it("only ever lands on the spendable balance, never the badge", () => {
    expect(purchases).toContain("grantSpendableEmbers(");
    expect(purchases).not.toContain("awardEmbers(");
  });

  it("credits each purchase once, and only to the player who made it", () => {
    expect(read("supabase/migrations/20261203090000_shop_overhaul.sql")).toContain(
      "provider_ref text not null unique",
    );
    expect(purchases).toContain(
      'if (row?.player_id !== entry.playerId) return "failed";',
    );
  });

  it("believes Apple's server, not the phone, and checks it is ours", () => {
    expect(purchases).toContain("lookUpAppleTransaction(transactionId)");
    expect(purchases).toContain("transaction.appAccountToken !== playerId");
    expect(purchases).toContain("transaction.bundleId !== APPLE_BUNDLE_ID");
    expect(purchases).toContain("transaction.revoked");
    expect(purchases).toContain("sandboxMayEntitle(playerId)");
  });

  it("credits Stripe from the signed webhook", () => {
    const webhook = read("src/app/api/webhooks/stripe/route.ts");
    expect(webhook).toContain('case "checkout.session.completed"');
    expect(webhook).toContain("creditStripeEmbers(event.data.object)");
  });

  it("maps every Apple product to one bundle", () => {
    for (const pack of EMBER_PACKS) {
      expect(emberPackByProduct(pack.appleProductId)?.id).toBe(pack.id);
      expect(pack.appleProductId).toMatch(/^gg\.cardflare\.app\.embers\.\d+$/);
    }
    expect(emberPackByProduct("gg.cardflare.app.pro.monthly")).toBeNull();
  });
});

describe("the shop", () => {
  const shop = read("src/lib/shop/shop.ts");

  it("charges first, once per ref, then hands over", () => {
    expect(shop).toContain("const ref = purchaseRef(playerId, slug);");
    expect(shop).toMatch(/alreadyCharged\(ref\)\)\) return "too-expensive"/);
  });

  it("never gifts across a block or to yourself", () => {
    expect(shop).toContain('if (toPlayerId === playerId) return "not-allowed";');
    expect(shop).toContain("if (await blockedBetween(playerId, toPlayerId))");
  });

  it("opens without Pro, and wearing is for everyone while Pro is off", () => {
    expect(read("src/lib/shop/shop-enabled.ts")).toContain("SHOP_ENABLED = true");
    expect(read("mobile/src/shop-enabled.ts")).toBe(
      read("src/lib/shop/shop-enabled.ts"),
    );
    expect(read("src/lib/tiers/index.ts")).toContain(
      "...(SHOP_ENABLED ? { cosmetics: true } : {})",
    );
  });

  it("keeps the rules word for word on both platforms", () => {
    expect(read("mobile/src/shop-rules.ts")).toBe(read("src/lib/shop/shop-rules.ts"));
  });

  it("reads the app's moves through readJsonPayload", () => {
    expect(read("src/app/api/v1/shop/route.ts")).toContain("readJsonPayload(request)");
    expect(read("src/app/api/v1/embers/apple/route.ts")).toContain(
      "readJsonPayload(request)",
    );
  });
});
