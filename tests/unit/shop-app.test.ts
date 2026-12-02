import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";

/**
 * The app's Shop (2026-12-03): the founder's "i think our shop should
 * work like discord for cosmetics... opening packs would be good too...
 * what if ppl can buy embers as an in app purchase?", and "in demo mode i
 * get everything to show off how it all works".
 *
 * Pinned here: the shared rules are the website's word for word; the
 * Shop route exists and the old Store name still lands on it; demo mode
 * answers every shop move on the phone; and an Embers purchase is only
 * finished with StoreKit after the server has confirmed it.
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

/* embers-iap.ts reaches the network through api.ts and asks demo mode
   whether it is on; both are stood in for here. */
const confirmAppleEmbers = vi.fn();
vi.mock("../../mobile/src/api", () => ({
  confirmAppleEmbers: (id: string) => confirmAppleEmbers(id),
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
      "SHOP_TABS",
      "FIND_YOUR_STYLE",
      "SORT_LABEL",
      "endsInLabel",
      "giftedLine",
    ]) {
      expect(shop).toContain(word);
    }
    expect(read("mobile/src/shop-sheets.tsx")).toContain("boughtLine(item.name)");
    expect(read("mobile/src/shop-embers.tsx")).toContain("BOUGHT_EMBERS_NOTE");
  });
});

describe("the Shop route", () => {
  const app = read("mobile/App.tsx");

  it("exists, and the old Store name lands on it", () => {
    expect(app).toContain('<Stack.Screen name="Shop"');
    expect(app).toContain('<Stack.Screen name="Store"');
    expect(
      app.match(/<ShopScreen initialTab=\{route\.params\?\.tab\} \/>/g),
    ).toHaveLength(2);
    expect(app).not.toContain("StoreScreen");
  });

  it("is what the profile's shop icon opens", () => {
    expect(read("mobile/src/screens/profile.tsx")).toContain(
      'navigation.navigate("Shop")',
    );
  });

  it("finishes unfinished Embers purchases once the tabs open", () => {
    expect(app).toContain("startEmbersSync()");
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
    }[];
    locker: { slug: string }[];
    bundles: { slug: string; owned: boolean }[];
    gifts: unknown[];
  };
  const front = () =>
    (demoAnswer("GET", "/api/v1/shop", undefined)?.value as { shop: Front }).shop;
  const post = (body: Record<string, unknown>) =>
    demoAnswer("POST", "/api/v1/shop", body)?.value as Record<string, unknown>;

  it("shows Fire & Ice, 25,000 Embers, a gift and every kind", () => {
    const shop = front();
    expect(shop.drop?.name).toBe("Fire & Ice");
    expect(shop.drop?.bundles).toEqual(["inferno-set", "frost-set"]);
    expect(shop.balance).toBe(25_000);
    expect(shop.gifts).toHaveLength(1);
    expect(new Set(shop.items.map((item) => item.kind)).size).toBe(10);
    /* Everything is yours but the drop, so buying can be shown. */
    expect(shop.items.find((item) => item.slug === "ring-inferno")?.owned).toBe(false);
    expect(shop.items.find((item) => item.slug === "ring-galaxy")?.owned).toBe(true);
  });

  it("draws every demo cosmetic from real art", () => {
    const css = read("src/app/cosmetic-art.css");
    for (const item of front().items) {
      expect(css, item.slug).toContain(`.cfa-${item.slug}`);
    }
  });

  it("answers every action on the phone", () => {
    expect(post({ action: "buy", slug: "border-ice" }).outcome).toBe("bought");
    expect(front().balance).toBe(25_000 - 500);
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

  it("credits demo Embers without StoreKit", () => {
    const before = front().balance;
    const answer = demoAnswer("POST", "/api/v1/embers/apple", {
      transactionId: "demo:embers-550",
    })?.value as { embers: number };
    expect(answer.embers).toBe(550);
    expect(front().balance).toBe(before + 550);
    const iap = read("mobile/src/embers-iap.ts");
    const buy = iap.slice(iap.indexOf("export async function buyEmbers"));
    expect(buy.indexOf("if (demoOn())")).toBeLessThan(buy.indexOf("await store()"));
  });
});

describe("Embers through StoreKit", async () => {
  const IAP = "../../mobile/src/embers-iap";
  const { confirmThenFinish } = (await import(/* @vite-ignore */ IAP)) as {
    confirmThenFinish: (
      iap: { finishTransaction: (args: unknown) => Promise<unknown> },
      purchase: { productId: string; transactionId: string },
    ) => Promise<number | null>;
  };
  const purchase = {
    productId: "gg.cardflare.app.embers.550",
    transactionId: "2000000123",
  };

  it("finishes the transaction only after the server confirms it", async () => {
    const order: string[] = [];
    confirmAppleEmbers.mockImplementationOnce(async () => {
      order.push("confirm");
      return { ok: true, embers: 550 };
    });
    const finishTransaction = vi.fn(async () => {
      order.push("finish");
    });
    expect(await confirmThenFinish({ finishTransaction }, purchase)).toBe(550);
    expect(order).toEqual(["confirm", "finish"]);
    expect(finishTransaction).toHaveBeenCalledWith({ purchase, isConsumable: true });
  });

  it("leaves it unfinished when the server says no or cannot be reached", async () => {
    const finishTransaction = vi.fn(async () => {});
    confirmAppleEmbers.mockImplementationOnce(async () => ({ ok: false }));
    expect(await confirmThenFinish({ finishTransaction }, purchase)).toBeNull();
    confirmAppleEmbers.mockImplementationOnce(async () => {
      throw new Error("offline");
    });
    await expect(confirmThenFinish({ finishTransaction }, purchase)).rejects.toThrow();
    expect(finishTransaction).not.toHaveBeenCalled();
  });

  it("asks for the four consumables and carries the player", () => {
    const iap = read("mobile/src/embers-iap.ts");
    expect(iap).toContain('type: "in-app"');
    expect(iap).toContain("appAccountToken: playerId");
    expect(iap).toContain('await import("expo-iap")');
    expect(iap).not.toMatch(/^import .* from "expo-iap"/m);
  });
});
