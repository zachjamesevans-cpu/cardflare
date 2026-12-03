import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

import { dressRowOptions } from "@/lib/players/showcase-dress";

/**
 * Buying from the showcase Dress view (2026-12-04). The founder, in demo
 * mode, could not find Ice or Lava Cracks there - the rows listed only
 * what you own, and demo keeps the launch six unowned so buying can be
 * shown: "still cant find either of them. select them in this screen."
 *
 * So every Dress row leads with what the shop sells now that you do not
 * own, drawn the same with a lock and its price; a tap tries it on the
 * big card, a buy bar under it buys it with the shop's own buttons, and
 * a buy wears it.
 */

const ROOT = resolve(import.meta.dirname, "../..");
const read = (path: string) => readFileSync(resolve(ROOT, path), "utf8");

const price = { price: 500, money: null };

describe("a Dress row's options", () => {
  it("lead with the shop's unowned, then what you own, and nothing else", () => {
    const rows = dressRowOptions([
      { slug: "border-galaxy", owned: true, shop: null },
      { slug: "border-rainbow", owned: false, shop: null },
      { slug: "border-ice", owned: false, shop: price },
      { slug: "border-obsidian", owned: true, shop: price },
      { slug: "border-lava-cracks", owned: false, shop: price },
    ]);
    expect(rows.map((row) => row.slug)).toEqual([
      "border-ice",
      "border-lava-cracks",
      "border-galaxy",
      "border-obsidian",
    ]);
  });

  it("are built that way on both platforms", () => {
    expect(read("src/components/players/own-showcase-pane.tsx")).toContain(
      "dressRowOptions(",
    );
    expect(read("mobile/src/showcase-grid.tsx")).toContain("dressRowOptions(");
  });

  it("come from the customize read, which carries the shelf price and the balance", () => {
    const equips = read("src/lib/players/equips.ts");
    expect(equips).toContain(
      "? { price: row.cost_embers, money: pricePoint(row.price_cents) }",
    );
    expect(equips).toContain(
      "return { sections, equips, customizationAllowed, balance };",
    );
    const api = read("mobile/src/api.ts");
    expect(api).toContain("shop?: { price: number; money: PricePoint | null } | null;");
    expect(api).toContain("balance?: number;");
  });
});

describe("the Dress view", () => {
  const web = read("src/components/players/showcase-dress.tsx");
  const app = read("mobile/src/showcase-dress-sheet.tsx");

  it("draws a lock and the price on one you do not own", () => {
    expect(web).toContain(
      "price={isOwned(option) ? null : (option.shop?.price ?? null)}",
    );
    expect(web).toContain('<Lock className="size-2.5" aria-hidden="true" />');
    expect(app).toContain("price={option.owned ? null : (option.shop?.price ?? null)}");
    expect(app).toContain('<Ionicons name="lock-closed"');
  });

  it("tries a locked one on instead of saving it", () => {
    for (const source of [web, app]) {
      expect(source).toContain(
        "const choose = (row: DressRow, option: DressOption | null)",
      );
      expect(source).toContain("? { ...worn, [preview.row]: preview.option.slug }");
    }
  });

  it("buys with the shop's own buttons, and wears what it bought", () => {
    expect(web).toContain(
      'import { BuyButtons } from "@/components/shop/buy-buttons";',
    );
    expect(web).toContain("await buyShopItemAction(option.slug)");
    expect(web).toContain("onBought(row, option.slug,");
    expect(web).toContain("pick(row, slug);");
    expect(app).toContain(
      'import { BuyButtons, moneyLine, refusal, type BuyBusy } from "./shop-sheets";',
    );
    expect(app).toContain("onBought(row, option.slug);");
    const grid = read("mobile/src/showcase-grid.tsx");
    expect(grid).toContain("shopBuy(slug).then((result) => result.outcome)");
    expect(grid).toContain("buyWithMoney(playerId, { slug }, money, onPaid)");
    expect(grid).toContain("pick(row, slug);");
  });

  it("says the same words on both platforms", () => {
    expect(web).toContain("SHOWCASE_WORDS.previewNote");
    expect(app).toContain("SHOWCASE_WORDS.previewNote");
    expect(web).toContain("SHOWCASE_WORDS.cancelPreview");
    expect(app).toContain("SHOWCASE_WORDS.cancelPreview");
  });
});

/* The app's modules are loaded from a path TypeScript does not follow,
   as shop-app.test.ts does. */
type DemoAnswerFn = (
  method: string,
  path: string,
  body: unknown,
) => { value: unknown } | null;
type DemoSawFn = (method: string, path: string, value: unknown) => unknown;

describe("demo mode's Dress view", async () => {
  const DEMO_SERVER = "../../mobile/src/demo/demo-server";
  const { demoAnswer, demoSaw } = (await import(/* @vite-ignore */ DEMO_SERVER)) as {
    demoAnswer: DemoAnswerFn;
    demoSaw: DemoSawFn;
  };
  type Item = {
    slug: string;
    owned: boolean;
    shop?: { price: number; money: { cents: number } | null } | null;
  };
  type Wardrobe = { sections: { kind: string; items: Item[] }[]; balance?: number };

  /* The live catalogue as the real server would send it: Ice is listed,
     Lava Cracks is not yet, and both are someone else's business. */
  const wardrobe = () =>
    demoSaw("GET", "/api/v1/customize", {
      sections: [
        {
          kind: "border",
          items: [
            { slug: "border-galaxy", name: "Galaxy", equipped: false, owned: true },
            { slug: "border-ice", name: "Ice", equipped: false, owned: true },
          ],
        },
      ],
      equips: {},
    }) as Wardrobe;

  it("shows Ice and Lava Cracks locked, first, at the shop's price", () => {
    const border = wardrobe().sections[0].items;
    expect(
      border
        .slice(0, 2)
        .map((item) => item.slug)
        .sort(),
    ).toEqual(["border-ice", "border-lava-cracks"]);
    for (const item of border.slice(0, 2)) {
      expect(item.owned).toBe(false);
      expect(item.shop?.price).toBe(150);
      expect(item.shop?.money?.cents).toBe(299);
    }
    expect(border.find((item) => item.slug === "border-galaxy")?.shop).toBeNull();
    expect(wardrobe().balance).toBe(25_000);
  });

  it("buys with Embers and unlocks it there", () => {
    const answer = demoAnswer("POST", "/api/v1/shop", {
      action: "buy",
      slug: "border-ice",
    })?.value as { outcome: string };
    expect(answer.outcome).toBe("bought");
    const after = wardrobe();
    expect(
      after.sections[0].items.find((item) => item.slug === "border-ice")?.owned,
    ).toBe(true);
    expect(after.balance).toBe(25_000 - 150);
  });

  it("buys with money on the spot and unlocks it there", () => {
    const answer = demoAnswer("POST", "/api/v1/shop/apple", {
      transactionId: "demo:gg.cardflare.app.cosmetic.299",
      slug: "border-lava-cracks",
    })?.value as { ok: boolean; slugs: string[] };
    expect(answer).toMatchObject({ ok: true, slugs: ["border-lava-cracks"] });
    expect(
      wardrobe().sections[0].items.find((item) => item.slug === "border-lava-cracks")
        ?.owned,
    ).toBe(true);
  });
});
