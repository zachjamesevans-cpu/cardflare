import { beforeEach, describe, expect, it, vi } from "vitest";

import { FakeDb } from "../helpers/fake-supabase";

/**
 * Money already taken. A purchase row is written before the cosmetics
 * are handed over, so a failure between the two left a paid player with
 * nothing and every retry said "already". And Stripe was told all was
 * well when a set went off sale while the buyer was paying for it.
 */

const db = new FakeDb();
db.unique = { cosmetic_purchases: [["provider_ref"]] };

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/admin", () => ({
  isSupabaseConfigured: () => true,
  getSupabaseAdmin: () => ({ from: db.from }),
}));
/* What the shop shows today: nothing at all. */
vi.mock("@/lib/shop/shop", () => ({
  shopFront: async () => ({ items: [], bundles: [], locker: [] }),
}));
vi.mock("@/lib/billing/stripe", () => ({ createCosmeticCheckoutSession: vi.fn() }));
vi.mock("@/lib/billing/apple", () => ({
  APPLE_BUNDLE_ID: "gg.cardflare.app",
  sandboxMayEntitle: () => true,
  lookUpAppleTransaction: async (id: string) => ({
    outcome: "found",
    environment: "production",
    transaction: {
      transactionId: id,
      productId: "gg.cardflare.app.set.inferno",
      bundleId: "gg.cardflare.app",
      appAccountToken: "maya",
      revoked: false,
      currency: "USD",
    },
  }),
}));

const { confirmAppleCosmetic, creditStripeCosmetic } =
  await import("@/lib/shop/cosmetic-purchases");

const locker = () =>
  db
    .rows("player_cosmetics")
    .map((row) => row.cosmetic_slug)
    .sort();
const paid = (over: Record<string, unknown> = {}, metadata = {}) => ({
  id: "cs_1",
  payment_status: "paid",
  amount_total: 999,
  currency: "usd",
  metadata: {
    kind: "cosmetic",
    player_id: "maya",
    bundle: "inferno-set",
    amount_cents: "999",
    ...metadata,
  },
  ...over,
});

let said: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  db.tables = {};
  db.add("shop_bundles", {
    slug: "inferno-set",
    status: "draft",
    items: ["ring-inferno", "border-lava-cracks"],
    price_cents: 1999,
    apple_product_id: "gg.cardflare.app.set.inferno",
  });
  said = vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("a purchase whose cosmetics never landed", () => {
  it("is handed over by the retry", async () => {
    db.fail("player_cosmetics", "upsert");
    expect((await confirmAppleCosmetic("maya", "t1", null)).kind).toBe("failed");
    expect(db.rows("cosmetic_purchases")).toHaveLength(1);
    expect(locker()).toEqual([]);

    expect(await confirmAppleCosmetic("maya", "t1", null)).toEqual({
      kind: "already",
      slugs: ["ring-inferno", "border-lava-cracks"],
    });
    expect(locker()).toEqual(["border-lava-cracks", "ring-inferno"]);
    expect(db.rows("cosmetic_purchases")).toHaveLength(1);
  });

  it("stays failed while it keeps failing", async () => {
    db.fail("player_cosmetics", "upsert", 2);
    await confirmAppleCosmetic("maya", "t1", null);
    expect((await confirmAppleCosmetic("maya", "t1", null)).kind).toBe("failed");
  });

  it("is never handed to another account, nor given back after a refund", async () => {
    db.add("cosmetic_purchases", {
      player_id: "maya",
      provider_ref: "t1",
      granted: ["ring-inferno"],
      refunded_at: "2026-12-01T00:00:00Z",
    });
    db.add("cosmetic_purchases", {
      player_id: "sam",
      provider_ref: "t2",
      granted: ["ring-inferno"],
    });
    await confirmAppleCosmetic("maya", "t1", null);
    expect((await confirmAppleCosmetic("maya", "t2", null)).kind).toBe("failed");
    expect(locker()).toEqual([]);
  });

  it("is not recorded again when the look for an earlier one failed", async () => {
    db.fail("cosmetic_purchases", "select");
    expect((await confirmAppleCosmetic("maya", "t1", null)).kind).toBe("failed");
    expect(db.rows("cosmetic_purchases")).toEqual([]);
  });

  it("gives up instead of going round when a row exists that cannot be found", async () => {
    db.fail("cosmetic_purchases", "insert", 2, "23505");
    expect((await confirmAppleCosmetic("maya", "t1", null)).kind).toBe("failed");
  });
});

describe("a Stripe checkout that was paid", () => {
  it("gets the set although it is off sale and dearer now", async () => {
    expect(await creditStripeCosmetic(paid())).toBe(true);
    expect(locker()).toEqual(["border-lava-cracks", "ring-inferno"]);
    expect(db.rows("cosmetic_purchases")).toMatchObject([
      { provider: "stripe", provider_ref: "cs_1", amount_cents: 999 },
    ]);
    /* Stripe sends it again: nothing changes. */
    expect(await creditStripeCosmetic(paid())).toBe(true);
    expect(db.rows("cosmetic_purchases")).toHaveLength(1);
  });

  it("gets what is left of a set they came to part own", async () => {
    db.add("player_cosmetics", { player_id: "maya", cosmetic_slug: "ring-inferno" });
    expect(await creditStripeCosmetic(paid())).toBe(true);
    expect(locker()).toEqual(["border-lava-cracks", "ring-inferno"]);
  });

  it("gets a single piece the same way", async () => {
    db.add("cosmetics", { slug: "ring-frozen", status: "draft" });
    expect(
      await creditStripeCosmetic(paid({}, { bundle: "", slug: "ring-frozen" })),
    ).toBe(true);
    expect(locker()).toEqual(["ring-frozen"]);
  });

  it("asks Stripe to try again, and says so, when it could not be handed over", async () => {
    db.fail("player_cosmetics", "upsert");
    expect(await creditStripeCosmetic(paid())).toBe(false);
    expect(said).toHaveBeenCalledWith(
      "Paid and not granted",
      expect.objectContaining({ session: "cs_1", player: "maya" }),
    );
    expect(await creditStripeCosmetic(paid())).toBe(true);
    expect(locker()).toHaveLength(2);

    db.fail("shop_bundles", "select");
    expect(await creditStripeCosmetic(paid({ id: "cs_2" }))).toBe(false);
    expect(
      await creditStripeCosmetic(paid({ id: "cs_3" }, { bundle: "gone-set" })),
    ).toBe(false);
  });

  it("says when somebody paid twice for the same set", async () => {
    await creditStripeCosmetic(paid());
    said.mockClear();
    expect(await creditStripeCosmetic(paid({ id: "cs_2" }))).toBe(true);
    expect(said).toHaveBeenCalledWith(
      "Paid and not granted",
      expect.objectContaining({ session: "cs_2", outcome: "owned" }),
    );
  });

  it("waits for the money, and ignores what is not ours", async () => {
    expect(await creditStripeCosmetic(paid({ payment_status: "unpaid" }))).toBe(true);
    expect(await creditStripeCosmetic(paid({}, { kind: "other" }))).toBe(true);
    expect(locker()).toEqual([]);
  });
});
