import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Each set is its own App Store product (2026-12-16). Apple's reviewer
 * could not find the six shared price-point products, and the founder:
 * "it didn't feel super premium to click on the iap and it said
 * something like '.99 purchase'". So a set sells as a non-consumable
 * named for it, a single piece is Embers only, Restore hands sets back,
 * and every set on sale has a home on the shop floor, drop or not.
 */
const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");

describe("set products", () => {
  it("are in the database, unique and shaped like Apple's ids", () => {
    const sql = read("supabase/migrations/20261216090000_set_products.sql");
    expect(sql).toContain("apple_product_id text unique");
    expect(sql).toContain("gg.cardflare.app.set.inferno");
    expect(sql).toContain("gg.cardflare.app.set.frost");
  });

  it("are confirmed from Apple's own word on the product, with no target needed", () => {
    const server = read("src/lib/shop/cosmetic-purchases.ts");
    const confirm = server.slice(
      server.indexOf("export async function confirmAppleCosmetic"),
    );
    expect(confirm.indexOf("isSetProduct(transaction.productId)")).toBeGreaterThan(-1);
    /* Revoked, wrong app, wrong account and sandbox are all checked
       before any set is handed over. */
    const setPath = confirm.indexOf("isSetProduct(transaction.productId)");
    for (const check of [
      "transaction.revoked",
      "transaction.bundleId !== APPLE_BUNDLE_ID",
      "transaction.appAccountToken !== playerId",
      "sandboxMayEntitle(playerId)",
    ]) {
      expect(confirm.indexOf(check), check).toBeGreaterThan(-1);
      expect(confirm.indexOf(check), check).toBeLessThan(setPath);
    }
    expect(confirm).toContain("fixed: { slugs: set.items }");
    const route = read("src/app/api/v1/shop/apple/route.ts");
    expect(route).toContain("z.object({ transactionId, environment })");
  });

  it("are finished as non-consumables and restored in the app", () => {
    const iap = read("mobile/src/cosmetic-iap.ts");
    expect(iap).toContain("isConsumable: consumable(purchase)");
    expect(iap).not.toContain("isConsumable: true");
    expect(iap).toContain("export async function restoreSets");
    expect(iap).toContain("confirmAppleCosmetic(id, null, storeEnvironment(purchase))");
    const shop = read("mobile/src/screens/shop.tsx");
    expect(shop).toContain("<RestoreRow");
    expect(shop).toContain("RESTORE_PURCHASES");
  });

  it("have a Sets row on both platforms, beside the drop", () => {
    const app = read("mobile/src/screens/shop.tsx");
    const web = read("src/components/shop/shop-floor.tsx");
    expect(app).toContain("<SetsRow");
    expect(app).toContain("!shop.drop?.bundles.includes(each.slug)");
    expect(web).toContain("{SETS}");
    expect(web).toContain("!drop?.bundles.includes(bundle.slug)");
  });

  it("leave single pieces to Embers, in the shop and the Dress view", () => {
    const shop = read("src/lib/shop/shop.ts");
    expect(shop).toContain("money: null,");
    expect(shop).toContain("appleProductId: row.apple_product_id ?? null");
    expect(read("src/lib/players/equips.ts")).toContain(
      "{ price: row.cost_embers, money: null }",
    );
  });
});
