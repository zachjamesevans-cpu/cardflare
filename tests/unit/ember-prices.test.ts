import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

import {
  EMBER_TIERS,
  WELCOME_GIFT_EMBERS,
  emberTier,
  welcomeGiftRef,
} from "@/lib/players/ember-rules";
import { savingLabel } from "@/lib/shop/shop-rules";

/**
 * Embers, earned only and cheaper (2026-12-05). The founder approved:
 * prices cut about three quarters (border 150, ring 200, scene 250, the
 * rest a quarter, min 30; the two sets 450), a 150-Ember welcome gift
 * for every new account that never touches the badge or the weekly
 * ceiling, and tiers that spending can never lower.
 */

const ROOT = resolve(import.meta.dirname, "../..");
const read = (path: string) => readFileSync(resolve(ROOT, path), "utf8");

const MIGRATION = "supabase/migrations/20261205120000_ember_prices.sql";

/** The rule, as the migration writes it in SQL. */
function cutPrice(slug: string, kind: string, before: number): number {
  if (slug === "border-holographic-chrome") return 250;
  if (kind === "border") return 150;
  if (kind === "ring") return 200;
  if (kind === "scene") return 250;
  return Math.max(30, Math.round((before * 0.25) / 10) * 10);
}

describe("the price cut migration", () => {
  const sql = read(MIGRATION);

  it("sets border 150, ring 200, scene 250 and the rest a quarter, min 30", () => {
    expect(sql).toContain("when c.kind = 'border' then 150");
    expect(sql).toContain("when c.kind = 'ring' then 200");
    expect(sql).toContain("when c.kind = 'scene' then 250");
    expect(sql).toContain(
      "else greatest(30, (round(p.embers_before * 0.25 / 10.0) * 10)::integer)",
    );
    expect(sql).toContain("when c.slug = 'border-holographic-chrome' then 250");
    expect(sql).toContain("where status = 'live' and cost_embers > 0");
  });

  it("puts both sets at 450", () => {
    expect(sql).toMatch(
      /set price_embers = 450\s+where slug in \('inferno-set', 'frost-set'\)/,
    );
  });

  it("re-runs without cutting twice: prices come from the kept originals", () => {
    expect(sql).toContain("create table if not exists public.ember_price_cut");
    expect(sql.match(/on conflict \(what, slug\) do nothing/g)).toHaveLength(2);
    /* Never multiplied off the live column, which a second run would
       have already cut. */
    expect(sql).not.toMatch(/cost_embers \* 0\.25/);
    expect(sql).not.toMatch(/price_cents\s*=/);
  });

  it("rounds like the founder's examples", () => {
    expect(cutPrice("aura-sparks", "aura", 450)).toBe(110);
    expect(cutPrice("pattern-cracked-ice", "pattern", 400)).toBe(100);
    expect(cutPrice("anim-sakura-petals", "animation", 350)).toBe(90);
    expect(cutPrice("ember-edge", "frame", 150)).toBe(40);
    expect(cutPrice("cheap", "badge", 60)).toBe(30);
  });

  it("leaves each set a real saving", () => {
    const apart = 200 + 150 + 250;
    expect(savingLabel(450, apart)).toBe("-25%");
  });
});

describe("demo mode, at the new prices", async () => {
  const DEMO_SERVER = "../../mobile/src/demo/demo-server";
  const { demoAnswer } = (await import(/* @vite-ignore */ DEMO_SERVER)) as {
    demoAnswer: (m: string, p: string, b: unknown) => { value: unknown } | null;
  };
  type Front = {
    items: { slug: string; kind: string; price: number }[];
    bundles: { slug: string; price: number; fullPrice: number }[];
    welcome?: number | null;
  };
  const front = () =>
    (demoAnswer("GET", "/api/v1/shop", null)?.value as { shop: Front }).shop;

  it("prices the six on sale by the rule, both Fire & Ice sets at 450, and the drawn sets as their migrations do", () => {
    const shop = front();
    const expected: Record<string, number> = {
      "ring-inferno": 200,
      "ring-frozen": 200,
      "border-ice": 150,
      "border-lava-cracks": 150,
      "scene-snow": 250,
      "scene-falling-embers": 250,
    };
    for (const item of shop.items)
      if (item.slug in expected)
        expect(item.price, item.slug).toBe(expected[item.slug]);
    /* The four drawn sets (20261225120000), at their migrations' prices. */
    const sets: Record<string, number> = {
      "inferno-set": 450,
      "frost-set": 450,
      "five-mana-gems": 560,
      "heartbeat-set": 400,
      "starfall-set": 700,
      "storm-set": 620,
    };
    for (const bundle of shop.bundles) {
      expect(bundle.price, bundle.slug).toBe(sets[bundle.slug]);
      expect(savingLabel(bundle.price, bundle.fullPrice)).toMatch(/^-2[56]%$/);
    }
  });

  it("offers the welcome popup (welcome-notes.test.ts)", () => {
    expect(front().welcome).toBe(WELCOME_GIFT_EMBERS);
  });
});

describe("the welcome gift", () => {
  it("is 150, once per player", () => {
    expect(WELCOME_GIFT_EMBERS).toBe(150);
    expect(welcomeGiftRef("p1")).toBe("welcome:p1");
    expect(welcomeGiftRef("p1")).not.toBe(welcomeGiftRef("p2"));
  });

  it("is granted to the balance only, never the badge", () => {
    const gift = read("src/lib/players/welcome-gift.ts");
    expect(gift).toContain("grantSpendableEmbers(");
    expect(gift).not.toContain("awardEmbers(");
    /* grant_embers writes earned_delta 0 and reason 'grant'; the weekly
       ceiling counts trade awards alone. */
    expect(
      read("supabase/migrations/20260829090000_admin_grants_and_setup.sql"),
    ).toContain("values (target_player, 'grant', 0, amount, grant_ref, grant_note)");
  });

  it("is paid where an account is made, and only a new one", () => {
    expect(read("src/lib/auth/signup.ts")).toContain(
      "await grantWelcomeGift(created.user.id)",
    );
    const accounts = read("src/lib/players/accounts.ts");
    expect(accounts).toContain("if (!existing) await grantWelcomeGift(user.id)");
  });
});

describe("the badge's tiers", () => {
  it("climb on lifetime earned, which spending never lowers", () => {
    expect(emberTier(0)).toBe("Spark");
    expect(emberTier(EMBER_TIERS[1].at)).toBe("Kindling");
    /* Every badge reads embers_badge (lifetime earned less reversals),
       never the balance. */
    const profile = read("src/lib/players/profile.ts");
    expect(profile).toContain(
      "embersEarned: player.embers_badge ?? player.embers_earned",
    );
    expect(read("src/components/players/ember-badge.tsx")).not.toMatch(
      /embersBalance|embers_balance/,
    );
    expect(read("mobile/src/ember-badge.tsx")).not.toMatch(/embersBalance/);
  });
});
