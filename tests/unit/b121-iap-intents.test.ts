import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The cosmetic purchase intents (mobile/src/cosmetic-iap.ts) are the one
 * per-account store on the phone that sign-out must NOT wipe: a paid,
 * unsettled purchase has to survive it. So they are keyed by account
 * instead. A second account signed in on the phone never settles the
 * first one's purchase - the server would refuse it with a 400, and a
 * 400 finishes the transaction, which would throw the cosmetic away.
 */

const confirmAppleCosmetic = vi.fn();
class FakeApiError extends Error {
  constructor(public status: number) {
    super(`http-${status}`);
  }
}
vi.mock("../../mobile/src/api", () => ({
  ApiError: FakeApiError,
  confirmAppleCosmetic: (id: string, target: unknown) =>
    confirmAppleCosmetic(id, target),
}));
const storage = new Map<string, string>();
vi.mock("../../mobile/node_modules/@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: async (key: string) => storage.get(key) ?? null,
    setItem: async (key: string, value: string) => {
      storage.set(key, value);
    },
    removeItem: async (key: string) => {
      storage.delete(key);
    },
  },
}));
vi.mock("../../mobile/src/demo/demo-mode", async (original) => ({
  ...((await original()) as object),
  demoOn: () => false,
}));

const IAP = "../../mobile/src/cosmetic-iap";
type P = { productId: string; transactionId: string; appAccountToken?: string };
const mod = (await import(/* @vite-ignore */ IAP)) as {
  finishUnfinishedCosmetics: (
    iap: unknown,
    playerId?: string | null,
  ) => Promise<number>;
  readIntents: () => Promise<{ productId: string; playerId?: string }[]>;
  rememberIntent: (intent: {
    productId: string;
    target: unknown;
    at: number;
    playerId?: string;
  }) => Promise<void>;
  purchaseWith: (
    iap: unknown,
    playerId: string,
    target: unknown,
    point: { cents: number; label: string; appleProductId: string },
  ) => Promise<{ kind: string }>;
};

const PRODUCT = "gg.cardflare.app.cosmetic.499";
const purchase: P = { productId: PRODUCT, transactionId: "3000000001" };

describe("purchase intents are kept per account", () => {
  beforeEach(() => {
    storage.clear();
    confirmAppleCosmetic.mockReset();
    confirmAppleCosmetic.mockResolvedValue({ ok: true, slugs: ["ring-inferno"] });
  });

  it("writes the buyer's id on the intent", async () => {
    let seen: unknown[] = [];
    const listeners: ((p: P) => void)[] = [];
    await mod.purchaseWith(
      {
        purchaseUpdatedListener: (fn: (p: P) => void) => {
          listeners.push(fn);
          return { remove: () => {} };
        },
        purchaseErrorListener: () => ({ remove: () => {} }),
        finishTransaction: async () => {},
        requestPurchase: async () => {
          seen = await mod.readIntents();
          setTimeout(() => listeners.forEach((fn) => fn(purchase)), 0);
        },
      },
      "player-a",
      { slug: "ring-inferno" },
      { cents: 499, label: "$4.99", appleProductId: PRODUCT },
    );
    expect(seen).toEqual([expect.objectContaining({ playerId: "player-a" })]);
  });

  it("leaves another account's purchase unfinished, and settles it for its own", async () => {
    await mod.rememberIntent({
      productId: PRODUCT,
      target: { slug: "ring-inferno" },
      at: Date.now(),
      playerId: "player-a",
    });
    const finishTransaction = vi.fn(async () => {});
    const iap = { getAvailablePurchases: async () => [purchase], finishTransaction };

    expect(await mod.finishUnfinishedCosmetics(iap, "player-b")).toBe(0);
    expect(await mod.finishUnfinishedCosmetics(iap, null)).toBe(0);
    expect(confirmAppleCosmetic).not.toHaveBeenCalled();
    expect(finishTransaction).not.toHaveBeenCalled();
    /* Still there for its own account. */
    expect(await mod.readIntents()).toHaveLength(1);

    expect(await mod.finishUnfinishedCosmetics(iap, "player-a")).toBe(1);
    expect(confirmAppleCosmetic).toHaveBeenCalledWith("3000000001", {
      slug: "ring-inferno",
    });
    expect(finishTransaction).toHaveBeenCalledTimes(1);
    expect(await mod.readIntents()).toEqual([]);
  });

  it("trusts Apple's appAccountToken over the phone's note", async () => {
    await mod.rememberIntent({
      productId: PRODUCT,
      target: { slug: "x" },
      at: Date.now(),
    });
    const finishTransaction = vi.fn(async () => {});
    const theirs = { ...purchase, appAccountToken: "player-a" };
    const iap = { getAvailablePurchases: async () => [theirs], finishTransaction };
    expect(await mod.finishUnfinishedCosmetics(iap, "player-b")).toBe(0);
    expect(finishTransaction).not.toHaveBeenCalled();
  });

  it("an intent written before intents carried an account still settles", async () => {
    await mod.rememberIntent({
      productId: PRODUCT,
      target: { slug: "x" },
      at: Date.now(),
    });
    const iap = {
      getAvailablePurchases: async () => [purchase],
      finishTransaction: vi.fn(async () => {}),
    };
    expect(await mod.finishUnfinishedCosmetics(iap, "player-b")).toBe(1);
  });

  it("is never swept by sign-out", async () => {
    const { readFileSync } = await import("node:fs");
    const { resolve } = await import("node:path");
    const api = readFileSync(
      resolve(import.meta.dirname, "../../mobile/src/api.ts"),
      "utf8",
    );
    expect(api).not.toContain("cosmetic-intents");
    /* And it lives outside the cache prefix clearCache sweeps. */
    const iap = readFileSync(
      resolve(import.meta.dirname, "../../mobile/src/cosmetic-iap.ts"),
      "utf8",
    );
    expect(iap).toContain('const INTENTS_KEY = "cardflare.cosmetic-intents";');
  });
});
