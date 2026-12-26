import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";

/**
 * The app's Shop (2026-12-03): the founder's "i think our shop should
 * work like discord for cosmetics... opening packs would be good too...
 * "let people buy any cosmetic with embers, but if they want to buy them
 * outright with money they can", and "in demo mode i get everything to
 * show off how it all works".
 *
 * Pinned here: the shared rules are the website's word for word; the
 * Shop route exists and the old Store name still lands on it; demo mode
 * answers every shop move on the phone, money too; and a cosmetic paid
 * for through StoreKit is only finished after the server has confirmed
 * it, from an intent written before the sheet opened.
 */

const ROOT = resolve(import.meta.dirname, "../..");
const read = (path: string) => readFileSync(resolve(ROOT, path), "utf8");

/* The app's modules are loaded from paths TypeScript does not follow,
   as app-demo-mode.test.ts does: the website's type check must never
   walk into React Native. */
type DemoAnswerFn = (
  method: string,
  path: string,
  body: unknown,
) => { value: unknown } | null;
type DemoSawFn = (method: string, path: string, value: unknown) => unknown;

/* cosmetic-iap.ts reaches the network through api.ts, keeps its intents
   in AsyncStorage and asks demo mode whether it is on; all stood in for. */
const confirmAppleCosmetic = vi.fn();
class FakeApiError extends Error {
  constructor(public status: number) {
    super(`http-${status}`);
  }
}
vi.mock("../../mobile/src/api", () => ({
  ApiError: FakeApiError,
  /* StoreKit's environment rides third, only when StoreKit named one. */
  confirmAppleCosmetic: (id: string, target: unknown, environment?: string | null) =>
    environment
      ? confirmAppleCosmetic(id, target, environment)
      : confirmAppleCosmetic(id, target),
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
/* The store itself, for the shop-open settle: cosmetic-iap.ts imports
   expo-iap lazily through store(). Only what that path touches. */
const expoIap = vi.hoisted(() => ({
  available: [] as unknown[],
  finished: [] as unknown[],
}));
vi.mock("../../mobile/node_modules/expo-iap", () => ({
  initConnection: async () => true,
  getAvailablePurchases: async () => expoIap.available,
  finishTransaction: async (args: unknown) => {
    expoIap.finished.push(args);
  },
}));
vi.mock("../../mobile/src/demo/demo-mode", async (original) => ({
  ...((await original()) as object),
  demoOn: () => false,
}));

describe("the shared rules", () => {
  it("are the website's, word for word", () => {
    expect(read("mobile/src/shop-rules.ts")).toBe(read("src/lib/shop/shop-rules.ts"));
    expect(read("mobile/src/shop-enabled.ts")).toBe(
      read("src/lib/shop/shop-enabled.ts"),
    );
  });

  it("are the only place the shop's words live", () => {
    const shop = read("mobile/src/screens/shop.tsx");
    for (const word of [
      "toSpendLabel(",
      "FIND_YOUR_STYLE",
      "SORT_LABEL",
      "endsInLabel",
      "giftedLine",
    ]) {
      expect(shop).toContain(word);
    }
    const sheets = read("mobile/src/shop-sheets.tsx");
    expect(sheets).toContain("boughtLine(item.name)");
    for (const word of [
      "buyMoneyLabel(",
      "embersLabel(",
      "NOT_ENOUGH",
      "PAY_PENDING",
      "PAY_UNCONFIRMED",
      "PAY_UNAVAILABLE",
    ]) {
      expect(sheets).toContain(word);
    }
  });

  it("is one page: no tabs, no Packs, no Locker (2026-12-03)", () => {
    /* The founder: "remove 'packs' and 'locker' tab from here... i have
       another idea for how ppl will get packs in the future and it's not
       through here, and locker is effectively the same button as we have
       with the magic wand on profile." */
    const shop = read("mobile/src/screens/shop.tsx");
    for (const gone of [
      "SHOP_TABS",
      'accessibilityRole="tablist"',
      "PackShopSection",
      "<Locker",
      "pagingEnabled",
    ]) {
      expect(shop, gone).not.toContain(gone);
    }
    expect(existsSync(resolve(ROOT, "mobile/src/shop-locker.tsx"))).toBe(false);
    /* The Feed's pack card, which sent people to the Packs tab, is gone too. */
    expect(read("mobile/src/screens/home.tsx")).not.toContain('item.kind === "pack"');
  });

  it("puts the balance on the header's right, beside the title, compact", () => {
    const shop = read("mobile/src/screens/shop.tsx");
    expect(shop).toContain(
      "<HeaderBalance amount={balance} label={toSpendLabel(balance)} />",
    );
    expect(read("mobile/src/header.tsx")).toContain("export function HeaderBalance(");
  });

  it("has no Embers tab and sells no Embers", () => {
    const shop = read("mobile/src/screens/shop.tsx");
    expect(shop).not.toContain("EmbersTab");
    expect(existsSync(resolve(ROOT, "mobile/src/shop-embers.tsx"))).toBe(false);
    expect(existsSync(resolve(ROOT, "mobile/src/embers-iap.ts"))).toBe(false);
    expect(read("mobile/src/shop-sheets.tsx")).not.toContain("toEmbers");
    expect(read("mobile/src/api.ts")).not.toContain("confirmAppleEmbers");
  });
});

describe("the Shop route", () => {
  const app = read("mobile/App.tsx");

  it("exists, and the old Store name lands on it", () => {
    expect(app).toContain('<Stack.Screen name="Shop"');
    expect(app).toContain('<Stack.Screen name="Store"');
    expect(app.match(/\{\(\) => <ShopScreen \/>\}/g)).toHaveLength(2);
    expect(app).not.toContain("StoreScreen");
  });

  it("is what the profile's shop icon opens", () => {
    expect(read("mobile/src/screens/profile.tsx")).toContain(
      'navigation.navigate("Shop")',
    );
  });

  it("settles unfinished cosmetic purchases once the tabs open", () => {
    expect(app).toContain("startCosmeticSync()");
    expect(app).not.toContain("startEmbersSync");
  });
});

describe("demo mode's shop", async () => {
  const DEMO_SERVER = "../../mobile/src/demo/demo-server";
  const { demoAnswer, demoSaw } = (await import(/* @vite-ignore */ DEMO_SERVER)) as {
    demoAnswer: DemoAnswerFn;
    demoSaw: DemoSawFn;
  };
  type Front = {
    balance: number;
    drop: { name: string; bundles: string[]; items: string[] } | null;
    items: {
      slug: string;
      kind: string;
      owned: boolean;
      worn: boolean;
      price: number;
      money: { cents: number; appleProductId: string } | null;
    }[];
    locker: { slug: string; owned: boolean }[];
    bundles: {
      slug: string;
      owned: boolean;
      dropSlug: string | null;
      items: string[];
      money: { cents: number; appleProductId: string } | null;
    }[];
    gifts: unknown[];
  };
  const front = () =>
    (demoAnswer("GET", "/api/v1/shop", undefined)?.value as { shop: Front }).shop;
  const post = (body: Record<string, unknown>) =>
    demoAnswer("POST", "/api/v1/shop", body)?.value as Record<string, unknown>;

  it("sells the six launch cosmetics and the four new sets, with Fire & Ice, 5,000 Embers and a gift", () => {
    const shop = front();
    expect(shop.drop?.name).toBe("Fire & Ice");
    expect(shop.drop?.bundles).toEqual(["inferno-set", "frost-set"]);
    expect(shop.balance).toBe(5_000);
    expect(shop.gifts).toHaveLength(1);
    /* Launch: the ring, border and scene of each Fire & Ice set (in_shop),
       and every piece of the four drawn sets (20261225120000). */
    const launch = [
      "border-ice",
      "border-lava-cracks",
      "ring-frozen",
      "ring-inferno",
      "scene-falling-embers",
      "scene-snow",
    ];
    const slugs = shop.items.map((item) => item.slug);
    for (const slug of launch) expect(slugs).toContain(slug);
    expect(slugs).toHaveLength(launch.length + 21);
    expect(shop.bundles.map((bundle) => bundle.slug)).toEqual([
      "inferno-set",
      "frost-set",
      "five-mana-gems",
      "heartbeat-set",
      "starfall-set",
      "storm-set",
    ]);
    for (const bundle of shop.bundles.slice(0, 2)) expect(bundle.items).toHaveLength(3);
    /* The new sets sit outside the drop, and every piece is for sale. */
    for (const bundle of shop.bundles.slice(2)) {
      expect(bundle.dropSlug).toBeNull();
      for (const slug of bundle.items) expect(slugs).toContain(slug);
    }
    /* Everything else is yours already, so buying can be shown. */
    expect(shop.items.find((item) => item.slug === "ring-inferno")?.owned).toBe(false);
    expect(shop.locker.find((item) => item.slug === "ring-galaxy")?.owned).toBe(true);
    /* The Fire & Ice sets at $9.99 while none of either is owned; the
       four drawn sets have no App Store product yet, Embers only. */
    for (const bundle of shop.bundles.slice(0, 2))
      expect(bundle.money?.cents, bundle.slug).toBe(999);
    for (const bundle of shop.bundles.slice(2)) expect(bundle.money).toBeNull();
  });

  it("draws every demo cosmetic from real art", () => {
    const css = read("src/app/cosmetic-art.css");
    for (const item of front().items) {
      expect(css, item.slug).toContain(`.cfa-${item.slug}`);
    }
  });

  it("answers every action on the phone", () => {
    expect(post({ action: "buy", slug: "border-ice" }).outcome).toBe("bought");
    expect(front().balance).toBe(5_000 - 150);
    expect(post({ action: "buy", slug: "border-ice" }).outcome).toBe("owned");
    expect(post({ action: "buy-bundle", bundle: "inferno-set" }).outcome).toBe(
      "bought",
    );
    expect(front().bundles.find((bundle) => bundle.slug === "inferno-set")?.owned).toBe(
      true,
    );
    expect(post({ action: "wish", slug: "ring-frozen", wished: true }).wished).toBe(
      true,
    );
    expect(
      post({ action: "gift", slug: "ring-frozen", to: "demo-maya", note: null })
        .outcome,
    ).toBe("sent");
    expect(post({ action: "wear", kind: "ring", slug: "ring-inferno" }).ok).toBe(true);
    expect(post({ action: "wear-bundle", bundle: "inferno-set" }).ok).toBe(true);
    expect(post({ action: "gifts-seen" }).ok).toBe(true);
    expect(front().gifts).toHaveLength(0);
  });

  it("says one Embers number on the profile and the shop (2026-12-25)", () => {
    /* The shop said 25,000 while the profile's badge said the real
       account's 55. Now both start at demo's one number. */
    const read = demoSaw("GET", "/api/v1/profile", {
      profile: { equips: {}, wear: null, embersBalance: 0, embersEarned: 55 },
    }) as { profile: { embersBalance: number; embersEarned: number } };
    expect(read.profile.embersEarned).toBe(5_000);
    expect(read.profile.embersBalance).toBe(front().balance);
  });

  it("wears it on your profile too", () => {
    post({ action: "wear", kind: "ring", slug: "ring-inferno" });
    const read = demoSaw("GET", "/api/v1/profile", {
      profile: { equips: { ring: null }, wear: null, embersBalance: 0 },
    }) as {
      profile: { equips: Record<string, string | null>; wear: { ring: string } };
    };
    expect(read.profile.equips.ring).toBe("ring-inferno");
    expect(read.profile.wear.ring).toBe("ring-inferno");
    expect(front().items.find((item) => item.slug === "ring-inferno")?.worn).toBe(true);
  });

  it("sells and opens packs", () => {
    const packs = demoSaw("GET", "/api/v1/packs", { series: [], packs: [] }) as {
      series: { id: string }[];
      packs: { id: string }[];
    };
    expect(packs.series.length).toBeGreaterThan(0);
    expect(packs.packs.length).toBeGreaterThan(0);
    const opened = demoAnswer("POST", "/api/v1/packs", {
      action: "open",
      packId: packs.packs[0].id,
    })?.value as { pulls: unknown[] };
    expect(opened.pulls.length).toBeGreaterThan(0);
    const bought = demoAnswer("POST", "/api/v1/packs", {
      action: "buy",
      series: packs.series[0].id,
    })?.value as { packs: unknown[] };
    expect(Array.isArray(bought.packs)).toBe(true);
  });

  it("sells sets for money on their own products, and single pieces for Embers only", () => {
    const shop = front() as Front & { emberPacks?: unknown };
    expect(shop.emberPacks).toBeUndefined();
    for (const item of shop.items) expect(item.money, item.slug).toBeNull();
    for (const bundle of shop.bundles) {
      if (!bundle.money) continue;
      expect(bundle.money.cents).toBe(999);
      expect(bundle.money.appleProductId).toMatch(/^gg\.cardflare\.app\.set\./);
    }
  });

  it("buys a set outright on the spot, without StoreKit or Embers", () => {
    const before = front().balance;
    /* A single piece is never sold for money. */
    const piece = front().items.find((item) => !item.owned);
    if (piece) {
      const refused = demoAnswer("POST", "/api/v1/shop/apple", {
        transactionId: "demo:gg.cardflare.app.cosmetic.299",
        slug: piece.slug,
      })?.value as { ok: boolean };
      expect(refused.ok).toBe(false);
    }
    /* A set none of which is owned yet: bought whole. */
    const whole = front().bundles.find((bundle) => bundle.money !== null);
    if (whole) {
      const answer = demoAnswer("POST", "/api/v1/shop/apple", {
        transactionId: `demo:${whole.money!.appleProductId}`,
        bundle: whole.slug,
      })?.value as { ok: boolean; slugs: string[] };
      expect(answer.ok).toBe(true);
      expect([...answer.slugs].sort()).toEqual([...whole.items].sort());
      expect(front().bundles.find((bundle) => bundle.slug === whole.slug)?.owned).toBe(
        true,
      );
    }
    /* A set owned in part is refused for money, as the server refuses it. */
    const part = front().bundles.find(
      (bundle) =>
        !bundle.owned &&
        bundle.items.some(
          (slug) => front().items.find((item) => item.slug === slug)?.owned,
        ),
    );
    if (part) {
      expect(part.money).toBeNull();
      const set = demoAnswer("POST", "/api/v1/shop/apple", {
        transactionId: "demo:gg.cardflare.app.set.frost",
        bundle: part.slug,
      })?.value as { ok: boolean };
      expect(set.ok).toBe(false);
    }
    expect(front().balance).toBe(before);
    const iap = read("mobile/src/cosmetic-iap.ts");
    const buy = iap.slice(iap.indexOf("export async function buyWithMoney"));
    expect(buy.indexOf("if (demoOn())")).toBeLessThan(buy.indexOf("await store()"));
  });
});

describe("cosmetics through StoreKit", async () => {
  const IAP = "../../mobile/src/cosmetic-iap";
  type P = { productId: string; transactionId: string; purchaseState?: string };
  type Fake = Record<string, (...args: never[]) => unknown>;
  const mod = (await import(/* @vite-ignore */ IAP)) as {
    confirmThenFinish: (
      iap: Fake,
      purchase: P,
      target: unknown,
    ) => Promise<{ kind: string }>;
    finishUnfinishedCosmetics: (iap: Fake) => Promise<number>;
    purchaseWith: (
      iap: Fake,
      playerId: string,
      target: unknown,
      point: { cents: number; label: string; appleProductId: string },
    ) => Promise<{ kind: string }>;
    readIntents: () => Promise<{ productId: string; target: unknown }[]>;
    settleOnShopOpen: () => Promise<string[] | null>;
    EARLIER_GRACE_MS: number;
    PURCHASE_WAIT_MS: number;
    rememberIntent: (intent: {
      productId: string;
      target: unknown;
      at: number;
    }) => Promise<void>;
  };
  const PRODUCT = "gg.cardflare.app.cosmetic.499";
  const point = { cents: 499, label: "$4.99", appleProductId: PRODUCT };
  const purchase: P = { productId: PRODUCT, transactionId: "2000000123" };

  it("finishes the transaction only after the server confirms it", async () => {
    const order: string[] = [];
    confirmAppleCosmetic.mockImplementationOnce(async () => {
      order.push("confirm");
      return { ok: true, slugs: ["ring-inferno"] };
    });
    const finishTransaction = vi.fn(async () => {
      order.push("finish");
    });
    expect(
      await mod.confirmThenFinish({ finishTransaction }, purchase, {
        slug: "ring-inferno",
      }),
    ).toEqual({ kind: "bought", slugs: ["ring-inferno"] });
    expect(order).toEqual(["confirm", "finish"]);
    expect(confirmAppleCosmetic).toHaveBeenLastCalledWith("2000000123", {
      slug: "ring-inferno",
    });
    expect(finishTransaction).toHaveBeenCalledWith({ purchase, isConsumable: true });
  });

  it("leaves it unfinished when the server cannot be reached, finishes a 400", async () => {
    const finishTransaction = vi.fn(async () => {});
    confirmAppleCosmetic.mockImplementationOnce(async () => {
      throw new FakeApiError(503);
    });
    await expect(
      mod.confirmThenFinish({ finishTransaction }, purchase, { slug: "x" }),
    ).rejects.toThrow();
    confirmAppleCosmetic.mockImplementationOnce(async () => ({ ok: false }));
    expect(
      (await mod.confirmThenFinish({ finishTransaction }, purchase, { slug: "x" }))
        .kind,
    ).toBe("unconfirmed");
    expect(finishTransaction).not.toHaveBeenCalled();
    confirmAppleCosmetic.mockImplementationOnce(async () => {
      throw new FakeApiError(400);
    });
    expect(
      (await mod.confirmThenFinish({ finishTransaction }, purchase, { slug: "x" }))
        .kind,
    ).toBe("refused");
    expect(finishTransaction).toHaveBeenCalledTimes(1);
  });

  it("writes the intent before the payment sheet opens", async () => {
    storage.clear();
    let seen: unknown[] = [];
    const listeners: ((p: P) => void)[] = [];
    const finishTransaction = vi.fn(async () => {});
    confirmAppleCosmetic.mockImplementationOnce(async () => ({
      ok: true,
      slugs: ["scene-snow"],
    }));
    const iap = {
      purchaseUpdatedListener: (fn: (p: P) => void) => {
        listeners.push(fn);
        return { remove: () => {} };
      },
      purchaseErrorListener: () => ({ remove: () => {} }),
      finishTransaction,
      requestPurchase: async (args: unknown) => {
        seen = await mod.readIntents();
        expect(args).toMatchObject({
          request: { apple: { sku: PRODUCT, appAccountToken: "player-uuid" } },
          type: "in-app",
        });
        setTimeout(
          () =>
            listeners.forEach((fn) => fn({ productId: PRODUCT, transactionId: "77" })),
          0,
        );
      },
    };
    const outcome = await mod.purchaseWith(
      iap as never,
      "player-uuid",
      { slug: "scene-snow" },
      point,
    );
    expect(seen).toEqual([
      expect.objectContaining({ productId: PRODUCT, target: { slug: "scene-snow" } }),
    ]);
    expect(outcome.kind).toBe("bought");
    expect(confirmAppleCosmetic).toHaveBeenLastCalledWith("77", { slug: "scene-snow" });
    expect(finishTransaction).toHaveBeenCalledTimes(1);
    /* Settled: nothing left to settle next launch. */
    expect(await mod.readIntents()).toEqual([]);
  });

  it("says paid the moment StoreKit does, and still finishes only after the confirm", async () => {
    storage.clear();
    const order: string[] = [];
    const listeners: ((p: P & { environmentIOS?: string }) => void)[] = [];
    confirmAppleCosmetic.mockImplementationOnce(async () => {
      order.push("confirm");
      return { ok: true, slugs: ["scene-snow"] };
    });
    const finishTransaction = vi.fn(async () => {
      order.push("finish");
    });
    const iap = {
      purchaseUpdatedListener: (fn: (p: P) => void) => {
        listeners.push(fn);
        return { remove: () => {} };
      },
      purchaseErrorListener: () => ({ remove: () => {} }),
      finishTransaction,
      requestPurchase: async () => {
        setTimeout(
          () =>
            listeners.forEach((fn) =>
              fn({
                productId: PRODUCT,
                transactionId: "78",
                environmentIOS: "Sandbox",
              }),
            ),
          0,
        );
      },
    };
    const outcome = await (
      mod.purchaseWith as unknown as (
        ...args: [Fake, string, unknown, typeof point, () => void]
      ) => Promise<{ kind: string }>
    )(iap as never, "player-uuid", { slug: "scene-snow" }, point, () =>
      order.push("paid"),
    );
    expect(outcome.kind).toBe("bought");
    /* "Unlocking…" before the server, the transaction after it. */
    expect(order).toEqual(["paid", "confirm", "finish"]);
    /* The server is told which of Apple's hosts to ask first. */
    expect(confirmAppleCosmetic).toHaveBeenLastCalledWith(
      "78",
      { slug: "scene-snow" },
      "Sandbox",
    );
  });

  it("never says paid for a pending or cancelled purchase", async () => {
    storage.clear();
    const paid = vi.fn();
    const listeners: ((p: P) => void)[] = [];
    const iap = {
      purchaseUpdatedListener: (fn: (p: P) => void) => {
        listeners.push(fn);
        return { remove: () => {} };
      },
      purchaseErrorListener: () => ({ remove: () => {} }),
      finishTransaction: vi.fn(async () => {}),
      requestPurchase: async () => {
        setTimeout(
          () =>
            listeners.forEach((fn) =>
              fn({ productId: PRODUCT, transactionId: "79", purchaseState: "pending" }),
            ),
          0,
        );
      },
    };
    const outcome = await (
      mod.purchaseWith as unknown as (
        ...args: [Fake, string, unknown, typeof point, () => void]
      ) => Promise<{ kind: string }>
    )(iap as never, "player-uuid", { slug: "scene-snow" }, point, paid);
    expect(outcome.kind).toBe("pending");
    expect(paid).not.toHaveBeenCalled();
    expect(iap.finishTransaction).not.toHaveBeenCalled();
  });

  it("settles a closed-app purchase from its intent, and never one without", async () => {
    storage.clear();
    confirmAppleCosmetic.mockReset();
    const finishTransaction = vi.fn(async () => {});
    const stranger: P = {
      productId: "gg.cardflare.app.cosmetic.199",
      transactionId: "88",
    };
    const pending: P = {
      productId: PRODUCT,
      transactionId: "90",
      purchaseState: "pending",
    };
    const iap = {
      getAvailablePurchases: async () => [stranger, pending, purchase],
      finishTransaction,
    };
    /* No intent at all: nothing is confirmed or finished. */
    expect(await mod.finishUnfinishedCosmetics(iap)).toBe(0);
    expect(confirmAppleCosmetic).not.toHaveBeenCalled();
    expect(finishTransaction).not.toHaveBeenCalled();

    await mod.rememberIntent({
      productId: PRODUCT,
      target: { bundle: "inferno-set" },
      at: Date.now(),
    });
    confirmAppleCosmetic.mockImplementationOnce(async () => ({
      ok: true,
      slugs: ["ring-inferno"],
    }));
    expect(await mod.finishUnfinishedCosmetics(iap)).toBe(1);
    expect(confirmAppleCosmetic).toHaveBeenCalledTimes(1);
    expect(confirmAppleCosmetic).toHaveBeenCalledWith("2000000123", {
      bundle: "inferno-set",
    });
    expect(finishTransaction).toHaveBeenCalledTimes(1);
    expect(finishTransaction).toHaveBeenCalledWith({ purchase, isConsumable: true });
    expect(await mod.readIntents()).toEqual([]);
  });

  /*
   * The endless spinner (2026-12-02). A purchase was paid but its confirm
   * failed, so its transaction stayed unfinished. Tapping Buy again,
   * StoreKit handed back that OLD transaction for the same price point;
   * the sheet's listener left it to the app-wide sync, which stands
   * aside while a sheet is buying, and the sheet spun for two minutes.
   */
  type Listener = (p: P) => void;
  const storeKit = (options: {
    available?: () => P[];
    onRequest?: (emit: (p: P) => void) => void;
  }) => {
    const listeners: Listener[] = [];
    const finishTransaction = vi.fn<(args: unknown) => Promise<void>>(async () => {});
    const requestPurchase = vi.fn(async () => {
      options.onRequest?.((p) => listeners.forEach((fn) => fn(p)));
    });
    return {
      iap: {
        getAvailablePurchases: async () => options.available?.() ?? [],
        purchaseUpdatedListener: (fn: Listener) => {
          listeners.push(fn);
          return { remove: () => listeners.splice(listeners.indexOf(fn), 1) };
        },
        purchaseErrorListener: () => ({ remove: () => {} }),
        finishTransaction,
        requestPurchase,
      },
      finishTransaction,
      requestPurchase,
    };
  };
  const OLD: P = { productId: PRODUCT, transactionId: "1000000001" };
  const oldIntent = () =>
    mod.rememberIntent({
      productId: PRODUCT,
      target: { slug: "ring-inferno" },
      at: Date.now() - 60_000,
      transactionId: OLD.transactionId,
    } as never);

  it("settles an old unfinished transaction redelivered mid-buy, and stops the sheet", async () => {
    storage.clear();
    confirmAppleCosmetic.mockReset();
    await oldIntent();
    /* Before the sheet the server still could not confirm it; mid-buy
       it can. */
    confirmAppleCosmetic
      .mockImplementationOnce(async () => ({ ok: false }))
      .mockImplementationOnce(async () => ({ ok: true, slugs: ["ring-inferno"] }));
    const paid = vi.fn();
    const kit = storeKit({
      available: () => [OLD],
      /* StoreKit answers the new buy with the old transaction, only. */
      onRequest: (emit) => setTimeout(() => emit(OLD), 0),
    });
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      const pending = (
        mod.purchaseWith as unknown as (
          ...args: [Fake, string, unknown, typeof point, () => void]
        ) => Promise<{ kind: string; slugs?: string[] }>
      )(kit.iap as never, "player-uuid", { slug: "scene-snow" }, point, paid);
      await vi.advanceTimersByTimeAsync(0);
      /* Confirmed for what it was bought for, then finished. */
      expect(confirmAppleCosmetic).toHaveBeenLastCalledWith(OLD.transactionId, {
        slug: "ring-inferno",
      });
      expect(kit.finishTransaction).toHaveBeenCalledTimes(1);
      expect(kit.finishTransaction).toHaveBeenCalledWith({
        purchase: OLD,
        isConsumable: true,
      });
      /* Not this sheet's payment: never "Unlocking…" for it. */
      expect(paid).not.toHaveBeenCalled();
      /* No new transaction comes: the wait ends in seconds, not minutes. */
      await vi.advanceTimersByTimeAsync(mod.EARLIER_GRACE_MS);
      expect(await pending).toEqual({ kind: "earlier", slugs: ["ring-inferno"] });
    } finally {
      vi.useRealTimers();
    }
    /* The old intent is settled and gone; this buy's own is kept, in
       case Apple charges it after the wait. */
    expect((await mod.readIntents()).map((each) => each.target)).toEqual([
      { slug: "scene-snow" },
    ]);
  });

  it("an old transaction mid-buy never cuts short the buy's own", async () => {
    storage.clear();
    confirmAppleCosmetic.mockReset();
    await oldIntent();
    confirmAppleCosmetic.mockImplementation(async (id: string) => ({
      ok: id !== "skip",
      slugs: [id === OLD.transactionId ? "ring-inferno" : "scene-snow"],
    }));
    /* Waiting before the sheet, but StoreKit does not list it yet. */
    const kit = storeKit({
      onRequest: (emit) =>
        setTimeout(() => {
          emit(OLD);
          setTimeout(
            () => emit({ productId: PRODUCT, transactionId: "1000000002" }),
            5,
          );
        }, 0),
    });
    const outcome = await mod.purchaseWith(
      kit.iap as never,
      "player-uuid",
      { slug: "scene-snow" },
      point,
    );
    expect(outcome).toEqual({ kind: "bought", slugs: ["scene-snow"] });
    expect(confirmAppleCosmetic).toHaveBeenCalledWith(OLD.transactionId, {
      slug: "ring-inferno",
    });
    expect(confirmAppleCosmetic).toHaveBeenCalledWith("1000000002", {
      slug: "scene-snow",
    });
    expect(kit.finishTransaction).toHaveBeenCalledTimes(2);
    expect(await mod.readIntents()).toEqual([]);
    confirmAppleCosmetic.mockReset();
  });

  it("settles what is waiting before the sheet opens, and opens none then", async () => {
    storage.clear();
    confirmAppleCosmetic.mockReset();
    await oldIntent();
    confirmAppleCosmetic.mockImplementationOnce(async () => ({
      ok: true,
      slugs: ["ring-inferno"],
    }));
    const kit = storeKit({ available: () => [OLD] });
    const outcome = await mod.purchaseWith(
      kit.iap as never,
      "player-uuid",
      { slug: "scene-snow" },
      point,
    );
    expect(outcome).toEqual({ kind: "earlier", slugs: ["ring-inferno"] });
    /* Nothing new was asked of Apple, and no new intent written. */
    expect(kit.requestPurchase).not.toHaveBeenCalled();
    expect(kit.finishTransaction).toHaveBeenCalledTimes(1);
    expect(await mod.readIntents()).toEqual([]);
  });

  it("never spins past the wait, and never says paid when nothing was", async () => {
    storage.clear();
    confirmAppleCosmetic.mockReset();
    const kit = storeKit({});
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      const pending = mod.purchaseWith(
        kit.iap as never,
        "player-uuid",
        { slug: "scene-snow" },
        point,
      );
      await vi.advanceTimersByTimeAsync(mod.PURCHASE_WAIT_MS);
      expect(await pending).toEqual({ kind: "no-answer" });
    } finally {
      vi.useRealTimers();
    }
    expect(mod.PURCHASE_WAIT_MS).toBeLessThanOrEqual(60_000);
    expect(confirmAppleCosmetic).not.toHaveBeenCalled();
  });

  it("settles what is waiting whenever the shop opens", async () => {
    storage.clear();
    confirmAppleCosmetic.mockReset();
    await oldIntent();
    expoIap.available = [OLD];
    expoIap.finished = [];
    confirmAppleCosmetic.mockImplementationOnce(async () => ({
      ok: true,
      slugs: ["ring-inferno"],
    }));
    expect(await mod.settleOnShopOpen()).toEqual(["ring-inferno"]);
    expect(confirmAppleCosmetic).toHaveBeenCalledWith(OLD.transactionId, {
      slug: "ring-inferno",
    });
    expect(expoIap.finished).toEqual([{ purchase: OLD, isConsumable: true }]);
    /* Nothing waiting: nothing to refresh. */
    expoIap.available = [];
    expect(await mod.settleOnShopOpen()).toBeNull();

    const shop = read("mobile/src/screens/shop.tsx");
    const focus = shop.slice(shop.indexOf("useFocusEffect("));
    expect(focus.slice(0, focus.indexOf("),\n  );"))).toContain("settleOnShopOpen()");
  });

  it("says the earlier purchase came through, in the shop's words", () => {
    const sheets = read("mobile/src/shop-sheets.tsx");
    expect(sheets).toMatch(/case "earlier":\s*return EARLIER_CAME_THROUGH;/);
    expect(read("mobile/src/screens/shop.tsx")).toContain('outcome.kind === "earlier"');
  });

  it("asks for the six consumables lazily and carries the player", () => {
    const iap = read("mobile/src/cosmetic-iap.ts");
    expect(iap).toContain('type: "in-app"');
    expect(iap).toContain("appAccountToken: playerId");
    expect(iap).toContain('await import("expo-iap")');
    expect(iap).not.toMatch(/^import .* from "expo-iap"/m);
    expect(iap).toContain("PRICE_POINTS");
  });
});

describe("Get the rest (2026-12-02)", () => {
  it("replaces a part-owned set's money button with each missing piece", () => {
    const sheets = read("mobile/src/shop-sheets.tsx");
    expect(sheets).toContain("const rest = restOfSet(pieces);");
    expect(sheets).toContain("money={rest ? null : bundle.money}");
    expect(sheets).toContain("<GetTheRest");
    /* Each piece through the item's own money purchase. */
    expect(sheets).toContain('.buyMoney(piece, () => setPaying("unlocking"))');
    const rest = read("mobile/src/shop-rest.tsx");
    for (const word of ["GET_THE_REST", "alreadyHaveLine(", "restPieceLabel(", "OR"]) {
      expect(rest).toContain(word);
    }
    /* The tile says it too, with the Embers price for what is left. */
    const shop = read("mobile/src/screens/shop.tsx");
    expect(shop).toContain("restOfSet(pieces) ?");
    expect(shop).toContain("{GET_THE_REST}");
  });

  it("matches the website's", () => {
    const buttons = read("src/components/shop/buy-buttons.tsx");
    for (const word of [
      "GET_THE_REST",
      "alreadyHaveLine(",
      "restPieceLabel(",
      "{OR}",
    ]) {
      expect(buttons).toContain(word);
    }
    expect(buttons).toContain("const wholeMoney = rest ? null : money;");
    expect(read("src/components/shop/bundle-sheet.tsx")).toContain(
      "const rest = restOfSet(pieces);",
    );
    expect(read("src/components/shop/shop-floor.tsx")).toContain(
      "restOfSet(itemsOf(bundle))",
    );
  });
});

/**
 * The founder (2026-12-02): "everytime i test a cosmetic, it shows my
 * hearts animated card thing... in this screen it should only show the
 * actual thing it's trying to show off". The app's previews start from
 * an empty look, as the website's do.
 */
describe("the shop's previews show only what they sell", () => {
  const art = read("mobile/src/shop-art.tsx");
  const sheets = read("mobile/src/shop-sheets.tsx");

  it("onlyThese starts from an empty look, and bare drops the frame", () => {
    expect(art).toMatch(/export function onlyThese[\s\S]*?const look: Look = \{\};/);
    expect(art).toMatch(/export function bare[\s\S]*?frame: null/);
  });

  it("Try it on and the bundle sheet never start from the worn look", () => {
    const previews = sheets.match(/<LookPreview[^>]*\/>/g) ?? [];
    expect(previews).toHaveLength(2);
    for (const preview of previews) {
      expect(preview).toContain("owner={bare(owner)}");
      expect(preview).toMatch(/look=\{onlyThese\(/);
      expect(preview).not.toContain("...look");
    }
  });

  it("tiles draw only their own pieces", () => {
    const shop = read("mobile/src/screens/shop.tsx");
    expect(shop).not.toMatch(/<(ItemArt|BundleArt)[^>]*look=/);
  });
});
