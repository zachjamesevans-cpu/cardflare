import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it, vi } from "vitest";

import { releaseSchema, shopSetStatusSchema } from "@/lib/admin/catalog-schema";
import { releaseStateOf, RELEASE_LABEL } from "@/lib/admin/release-state";
import { onSaleNow, releasedBy } from "@/lib/shop/shop-rules";

/**
 * Scheduled releases (2026-12-16). The founder: "see cosmetics in admin
 * panel and schedule them to be released". A cosmetic or a set is on
 * sale only when it is live, switched on in the shop, and its
 * release_at has passed (null = as soon as live). Owners keep theirs.
 */

const ROOT = resolve(import.meta.dirname, "../..");
const read = (path: string) => readFileSync(resolve(ROOT, path), "utf8");

const NOW = Date.parse("2026-12-16T12:00:00.000Z");
const PAST = "2026-12-15T12:00:00.000Z";
const FUTURE = "2026-12-20T18:00:00.000Z";

/* --- A stand-in database for shopFront ------------------------------ */

const tables: Record<string, Record<string, unknown>[]> = {
  cosmetics: [
    /* On sale: live, in the shop, no schedule. */
    {
      slug: "ring-open",
      kind: "ring",
      status: "live",
      in_shop: true,
      release_at: null,
    },
    /* Released yesterday. */
    {
      slug: "ring-past",
      kind: "ring",
      status: "live",
      in_shop: true,
      release_at: PAST,
    },
    /* Scheduled for later: not on sale, but its owner keeps it. */
    {
      slug: "ring-soon",
      kind: "ring",
      status: "live",
      in_shop: true,
      release_at: FUTURE,
    },
    /* Switched off: not on sale. */
    {
      slug: "ring-off",
      kind: "ring",
      status: "live",
      in_shop: false,
      release_at: null,
    },
  ].map((row, index) => ({
    name: row.slug,
    description: "",
    cost_embers: 100,
    sort_order: index,
    requires_earned: null,
    art_kind: "css",
    rive_path: null,
    svg_path: null,
    html_path: null,
    ...row,
  })),
  shop_bundles: [
    {
      slug: "set-open",
      name: "Open",
      tagline: "",
      drop_slug: null,
      items: ["ring-open", "ring-past"],
      price_embers: 150,
      status: "live",
      release_at: null,
    },
    {
      slug: "set-soon",
      name: "Soon",
      tagline: "",
      drop_slug: null,
      items: ["ring-open", "ring-past"],
      price_embers: 150,
      status: "live",
      release_at: FUTURE,
    },
    {
      slug: "set-waits",
      name: "Waits on a piece",
      tagline: "",
      drop_slug: null,
      items: ["ring-open", "ring-soon"],
      price_embers: 150,
      status: "live",
      release_at: null,
    },
  ],
};

function query(table: string) {
  let rows = tables[table] ?? [];
  const q: Record<string, unknown> = {
    select: () => q,
    eq: (column: string, value: unknown) => {
      rows = rows.filter((row) => row[column] === value);
      return q;
    },
    order: () => q,
    lte: () => q,
    is: () => q,
    limit: () => q,
    in: () => q,
    maybeSingle: async () => ({ data: rows[0] ?? null, error: null }),
    then: (done: (value: unknown) => unknown) => done({ data: rows, error: null }),
  };
  return q;
}

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/admin", () => ({
  isSupabaseConfigured: () => true,
  getSupabaseAdmin: () => ({ from: query, rpc: async () => ({ data: true }) }),
}));
vi.mock("@/lib/players/cosmetics", () => ({
  ownedCosmetics: async () => ({ purchased: new Set(["ring-soon"]) }),
  ownsCosmetic: (row: { slug: string }, owned: { purchased: Set<string> }) =>
    owned.purchased.has(row.slug),
}));
vi.mock("@/lib/players/equips", () => ({
  EQUIP_KINDS: ["ring"],
  getEquips: async () => ({}),
  setEquip: async () => "equipped",
}));
vi.mock("@/lib/players/welcome-notes", () => ({
  welcomeNotesFor: async () => ({ shop: null }),
}));
vi.mock("@/lib/players/embers", () => ({
  mayGiftNow: async () => false,
  spendEmbers: async () => true,
}));
vi.mock("@/lib/players/safety", () => ({ blockedBetween: async () => false }));

describe("releasedBy", () => {
  it("is released with no release time: as soon as live", () => {
    expect(releasedBy(null, NOW)).toBe(true);
    expect(releasedBy(undefined, NOW)).toBe(true);
    expect(releasedBy("", NOW)).toBe(true);
  });

  it("is released once the moment has come, and not before", () => {
    expect(releasedBy(PAST, NOW)).toBe(true);
    expect(releasedBy("2026-12-16T12:00:00.000Z", NOW)).toBe(true);
    expect(releasedBy(FUTURE, NOW)).toBe(false);
    expect(releasedBy(FUTURE, new Date(NOW))).toBe(false);
    expect(releasedBy(FUTURE, Date.parse(FUTURE))).toBe(true);
  });

  it("treats an unreadable moment as not yet, never as open", () => {
    expect(releasedBy("next tuesday", NOW)).toBe(false);
  });

  it("defaults to the real clock", () => {
    expect(releasedBy("2000-01-01T00:00:00.000Z")).toBe(true);
    expect(releasedBy("2999-01-01T00:00:00.000Z")).toBe(false);
  });
});

describe("onSaleNow", () => {
  const live = { status: "live", in_shop: true, release_at: null };

  it("needs live, in the shop and released, all three", () => {
    expect(onSaleNow(live, NOW)).toBe(true);
    expect(onSaleNow({ ...live, status: "draft" }, NOW)).toBe(false);
    expect(onSaleNow({ ...live, in_shop: false }, NOW)).toBe(false);
    expect(onSaleNow({ ...live, release_at: FUTURE }, NOW)).toBe(false);
    expect(onSaleNow({ ...live, release_at: PAST }, NOW)).toBe(true);
  });

  it("reads a set, which has no in_shop switch, as switched on", () => {
    expect(onSaleNow({ status: "live", release_at: null }, NOW)).toBe(true);
    expect(onSaleNow({ status: "live", release_at: FUTURE }, NOW)).toBe(false);
  });
});

describe("the shop floor respects release_at", async () => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  const { shopFront } = await import("@/lib/shop/shop");
  const front = await shopFront("p1");
  vi.useRealTimers();

  it("sells only what is live, in the shop and released", () => {
    expect(front.items.map((item) => item.slug).sort()).toEqual([
      "ring-open",
      "ring-past",
    ]);
  });

  it("keeps a scheduled cosmetic in its owner's locker", () => {
    expect(front.locker.map((item) => item.slug)).toEqual(["ring-soon"]);
  });

  it("opens a set at its own release time, and only once every piece is on sale", () => {
    expect(front.bundles.map((bundle) => bundle.slug)).toEqual(["set-open"]);
  });
});

describe("every sale path asks the same rule", () => {
  it("shopFront filters cosmetics and sets with onSaleNow", () => {
    const shop = read("src/lib/shop/shop.ts");
    expect(shop).toMatch(/filter\(\(row\) => onSaleNow\(row, Date\.parse\(now\)\)\)/);
    expect(shop).toContain("if (!onSaleNow(row, Date.parse(now))) return [];");
    /* Gifting buys from the shop too. */
    expect(shop).toContain("!releasedBy(item.release_at)");
  });

  it("the Dress view shelf, the daily shop and buyCosmetic ask it as well", () => {
    expect(read("src/lib/players/equips.ts")).toContain(
      "return row.cost_embers > 0 && onSaleNow(row, now);",
    );
    expect(read("src/lib/players/daily-shop.ts")).toContain(
      "(data ?? []).filter((row) => onSaleNow(row, now))",
    );
    expect(read("src/lib/players/cosmetics.ts")).toContain(
      'if (!releasedBy(item.release_at)) return { ok: false, reason: "unknown" };',
    );
  });

  it("the rule is twinned byte for byte in the app", () => {
    expect(read("mobile/src/shop-rules.ts")).toBe(read("src/lib/shop/shop-rules.ts"));
  });

  it("the migration adds release_at to both tables, idempotently", () => {
    const sql = read("supabase/migrations/20261216100000_release_schedule.sql");
    expect(sql).toContain(
      "alter table public.cosmetics\n  add column if not exists release_at timestamptz null;",
    );
    expect(sql).toContain(
      "alter table public.shop_bundles\n  add column if not exists release_at timestamptz null;",
    );
  });
});

describe("the console's words for where a thing stands", () => {
  it("reads Draft, Off shop, Scheduled and Live in that order of precedence", () => {
    const at = (entry: Partial<Parameters<typeof releaseStateOf>[0]>) =>
      releaseStateOf({ status: "live", inShop: true, releaseAt: null, ...entry }, NOW);
    expect(at({})).toBe("live");
    expect(at({ releaseAt: PAST })).toBe("live");
    expect(at({ releaseAt: FUTURE })).toBe("scheduled");
    expect(at({ inShop: false, releaseAt: FUTURE })).toBe("off-shop");
    expect(at({ status: "draft", releaseAt: FUTURE })).toBe("draft");
    /* A set has no in_shop switch. */
    expect(releaseStateOf({ status: "live", releaseAt: FUTURE }, NOW)).toBe(
      "scheduled",
    );
    expect(RELEASE_LABEL).toEqual({
      draft: "Draft",
      "off-shop": "Off shop",
      scheduled: "Scheduled",
      live: "Live",
    });
  });
});

describe("release validation on the server", () => {
  it("takes a UTC instant or blank, and nothing else", () => {
    expect(releaseSchema.parse({ slug: "ring-open", releaseAt: FUTURE })).toEqual({
      slug: "ring-open",
      releaseAt: FUTURE,
    });
    expect(releaseSchema.parse({ slug: "ring-open", releaseAt: "" }).releaseAt).toBe(
      null,
    );
    /* A bare local time would make the server guess a time zone. */
    expect(
      releaseSchema.safeParse({ slug: "ring-open", releaseAt: "2026-12-20T18:00" })
        .success,
    ).toBe(false);
    expect(
      releaseSchema.safeParse({ slug: "ring-open", releaseAt: "soon" }).success,
    ).toBe(false);
    expect(releaseSchema.safeParse({ slug: "Bad Slug!", releaseAt: "" }).success).toBe(
      false,
    );
  });

  it("flips a set only to live or draft", () => {
    expect(
      shopSetStatusSchema.safeParse({ slug: "inferno-set", status: "live" }).success,
    ).toBe(true);
    expect(
      shopSetStatusSchema.safeParse({ slug: "inferno-set", status: "deleted" }).success,
    ).toBe(false);
  });
});

describe("every release action re-checks admin", () => {
  const source = read("src/lib/admin/release-actions.ts");
  const actions = [...source.matchAll(/export async function (\w+)\(/g)].map(
    (match) => match[1],
  );

  it("is a server actions file with the three actions", () => {
    expect(source.startsWith('"use server";')).toBe(true);
    expect(actions.sort()).toEqual([
      "setCosmeticReleaseAction",
      "setShopSetReleaseAction",
      "setShopSetStatusAction",
    ]);
  });

  it.each(actions)("%s calls requireAdmin() before it reads the form", (name) => {
    const start = source.indexOf(`export async function ${name}(`);
    const next = source.indexOf("export async function", start + 1);
    const body = source.slice(start, next === -1 ? undefined : next);
    const gate = body.indexOf("await requireAdmin();");
    expect(gate).toBeGreaterThan(-1);
    expect(gate).toBeLessThan(body.indexOf("text(formData"));
  });

  it("the older catalogue actions gate on admin too", () => {
    const older = read("src/lib/admin/catalog-actions.ts");
    const names = [...older.matchAll(/export async function (\w+)\(/g)].map(
      (m) => m[1],
    );
    expect(names.length).toBeGreaterThan(0);
    for (const name of names) {
      const start = older.indexOf(`export async function ${name}(`);
      const next = older.indexOf("export async function", start + 1);
      expect(older.slice(start, next === -1 ? undefined : next)).toContain(
        "if (!(await isAdmin())) return REFUSED;",
      );
    }
  });
});

describe("the console shows it", () => {
  it("draws state and a schedule on every tile, and a Sets panel", () => {
    const page = read("src/app/admin/packs/page.tsx");
    expect(page).toContain(
      "<ShopSetsPanel sets={shopSets} pieces={pieces} now={now} />",
    );
    const browser = read("src/components/admin/catalog-browser.tsx");
    expect(browser).toContain("<ReleaseBadge");
    expect(browser).toContain("<ReleaseForm");
    const panel = read("src/components/admin/shop-sets-panel.tsx");
    for (const shown of [
      "Pieces",
      "Embers",
      "Money",
      "Apple product",
      "<ReleaseForm",
    ]) {
      expect(panel).toContain(shown);
    }
  });

  it("types and shows times in the browser's zone, and posts UTC", () => {
    const control = read("src/components/admin/release-control.tsx");
    expect(control).toContain('type="datetime-local"');
    expect(control).toContain('name="releaseAt" value={fromLocalInput(local)}');
    expect(control).toContain("useMounted()");
  });
});
