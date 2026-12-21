import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { totalLine } from "@/lib/binder/binder-value";
import type { PrintingPrices } from "@/lib/cards/price-shape";
import {
  buySet,
  dailyPriceCredits,
  freshness,
  gapDays,
  mergeSeries,
  pagesOf,
  priceMaxAge,
  trimSeries,
  withToday,
} from "@/lib/cards/price-store-rules";

/**
 * Fewer Scrydex credits (the founder, 2026-12-21: "especially trying to
 * figure out how to minimize scrydex credit usage"): prices are kept in
 * our database, bought by the set, and never spent on a crawler.
 */
const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");
const DAY = 86_400_000;

/* ---- A database and a Scrydex small enough to count -------------- */

type Row = Record<string, unknown>;
const db = vi.hoisted(() => ({
  tables: {} as Record<string, Record<string, unknown>[]>,
  missing: new Set<string>(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/admin", () => {
  const from = (table: string) => {
    let rows = [...(db.tables[table] ?? [])];
    const error = db.missing.has(table) ? { code: "42P01", message: "missing" } : null;
    const query = {
      select: () => query,
      eq: (column: string, value: unknown) => {
        rows = rows.filter((row) => row[column] === value);
        return query;
      },
      in: (column: string, values: unknown[]) => {
        rows = rows.filter((row) => values.includes(row[column]));
        return query;
      },
      gte: (column: string, value: string) => {
        rows = rows.filter((row) => row[column] && String(row[column]) >= value);
        return query;
      },
      limit: () => query,
      maybeSingle: async () => ({ data: error ? null : (rows[0] ?? null), error }),
      upsert: async (input: Row | Row[]) => {
        if (error) return { error };
        const kept = (db.tables[table] ??= []);
        for (const next of [input].flat()) {
          const at = kept.findIndex((row) => row.card_id === next.card_id);
          if (at >= 0) kept[at] = { ...kept[at], ...next };
          else kept.push({ ...next });
        }
        return { error: null };
      },
      then: (done: (answer: unknown) => unknown) =>
        Promise.resolve({ data: error ? null : rows, error }).then(done),
    };
    return query;
  };
  const rpc = async (_name: string, args: { p_kind: string; p_credits: number }) => {
    const kept = (db.tables.scrydex_spend ??= []);
    const day = new Date().toISOString().slice(0, 10);
    const row = kept.find((entry) => entry.kind === args.p_kind);
    if (row) row.credits = Number(row.credits) + args.p_credits;
    else kept.push({ day, kind: args.p_kind, credits: args.p_credits });
    return { error: null };
  };
  return { isSupabaseConfigured: () => true, getSupabaseAdmin: () => ({ from, rpc }) };
});

const { cardPrices, cardPricesMany, storedPrices } = await import("@/lib/cards/prices");
const { cardPriceHistory } = await import("@/lib/cards/price-history");

const settle = () => new Promise((resolve) => setTimeout(resolve, 10));
const card = (set: string, n: number, total: number): Row => ({
  id: `${set}-${n}`,
  game: "pokemon",
  provider_key: "scrydex",
  provider_external_id: `x-${set}-${n}`,
  set_id: set,
  set_total: String(total),
});
const priced = (n: number, market = 20) => ({
  id: n,
  variants: [
    {
      name: "normal",
      prices: [{ type: "raw", condition: "NM", market, currency: "USD" }],
    },
  ],
});

let calls: string[] = [];
let setAnswers = true;
let isDown = false;

beforeEach(() => {
  calls = [];
  setAnswers = true;
  isDown = false;
  db.missing.clear();
  db.tables = { cards: [], card_printings: [], card_prices: [], scrydex_spend: [] };
  process.env.SCRYDEX_API_KEY = "test";
  process.env.SCRYDEX_TEAM_ID = "test";
  delete process.env.SCRYDEX_DAILY_PRICE_CREDITS;
  vi.stubGlobal("fetch", async (input: string) => {
    const url = new URL(input);
    calls.push(url.pathname + url.search);
    if (isDown) return new Response("no", { status: 503 });
    if (url.pathname.endsWith("/price_history")) {
      const page = Number(url.searchParams.get("page"));
      const days = Math.min(100, Number(url.searchParams.get("days")));
      return Response.json({
        data: Array.from({ length: days }, (_, index) => ({
          date: new Date(Date.now() - (index + (page - 1) * 100) * DAY)
            .toISOString()
            .slice(0, 10),
          prices: [
            { variant: "normal", condition: "NM", type: "raw", market: 20 + index },
          ],
        })),
      });
    }
    const set = /expansions\/([^/]+)\/cards/.exec(url.pathname)?.[1];
    if (set) {
      const all = db.tables.cards.filter((row) => row.set_id === set);
      const page = Number(url.searchParams.get("page"));
      return Response.json({
        data: setAnswers
          ? all
              .slice((page - 1) * 100, page * 100)
              .map((row) => ({ ...priced(1), id: row.provider_external_id }))
          : [],
        total_count: all.length,
      });
    }
    return Response.json({ data: priced(1) });
  });
});

describe("what prices cost", () => {
  it("buys a 200-card binder as its sets, then nothing at all", async () => {
    for (const set of ["a", "b", "c", "d"]) {
      for (let n = 0; n < 250; n += 1) db.tables.cards.push(card(set, n, 250));
    }
    const binder = ["a", "b", "c", "d"].flatMap((set) =>
      Array.from({ length: 50 }, (_, n) => `${set}-${n}`),
    );
    const first = await cardPricesMany(binder);
    expect(binder.every((id) => first.get(id)?.state === "ok")).toBe(true);
    /* Four sets of three pages. It was 200. */
    expect(calls).toHaveLength(12);

    await settle();
    expect(db.tables.card_prices).toHaveLength(1000);
    expect(db.tables.scrydex_spend).toEqual([
      expect.objectContaining({ kind: "set", credits: 12 }),
    ]);
    calls = [];
    await cardPricesMany(binder);
    /* Nor does somebody else's binder of the same sets. */
    await cardPricesMany(["a-200", "b-201", "c-202"]);
    expect(calls).toEqual([]);
  });

  it("buys one card for one credit, and once for everybody", async () => {
    db.tables.cards.push(card("a", 1, 250));
    const [one, two] = await Promise.all([cardPrices("a-1"), cardPrices("a-1")]);
    expect(one).toEqual(two);
    expect(calls).toHaveLength(1);
    await settle();
    await cardPrices("a-1");
    expect(calls).toHaveLength(1);
  });

  it("falls back to the cards themselves when a set's list has no prices", async () => {
    for (let n = 0; n < 3; n += 1) db.tables.cards.push(card("a", n, 90));
    setAnswers = false;
    const answer = await cardPricesMany(["a-0", "a-1", "a-2"]);
    expect([...answer.values()].every((prices) => prices.state === "ok")).toBe(true);
    expect(calls).toHaveLength(4);
  });

  it("stops at the daily ceiling and keeps showing what it holds", async () => {
    process.env.SCRYDEX_DAILY_PRICE_CREDITS = "0";
    db.tables.cards.push(card("a", 1, 250), card("a", 2, 250));
    db.tables.card_prices.push({
      card_id: "a-1",
      state: "ok",
      market: 20,
      printings: [{ variant: "normal", market: 20 }],
      fetched_at: new Date(Date.now() - 40 * DAY).toISOString(),
    });
    const answer = await cardPricesMany(["a-1", "a-2"]);
    expect(calls).toEqual([]);
    expect(answer.get("a-1")?.state).toBe("ok");
    expect(answer.get("a-2")?.state).toBe("unavailable");
  });

  it("shows a price a little past its age, and re-reads it after", async () => {
    db.tables.cards.push(card("a", 1, 250));
    const old = {
      card_id: "a-1",
      state: "ok",
      market: 20,
      printings: [{ variant: "normal", market: 5 }],
      fetched_at: new Date(Date.now() - 2 * DAY).toISOString(),
    };
    db.tables.card_prices.push(old);
    expect(await cardPrices("a-1")).toMatchObject({ printings: [{ market: 5 }] });
    await settle();
    expect(calls).toHaveLength(1);
    expect(await cardPrices("a-1")).toMatchObject({ printings: [{ market: 20 }] });
  });

  it("never keeps a failed read as a price", async () => {
    db.tables.cards.push(card("a", 1, 250));
    isDown = true;
    expect((await cardPrices("a-1")).state).toBe("unavailable");
    await settle();
    expect(db.tables.card_prices).toEqual([]);
    expect(db.tables.scrydex_spend).toEqual([]);
  });

  it("works as it did before the migration is run", async () => {
    db.missing.add("card_prices").add("scrydex_spend").add("card_price_history");
    for (let n = 0; n < 3; n += 1) db.tables.cards.push(card("a", n, 90));
    const answer = await cardPricesMany(["a-0", "a-1", "a-2"]);
    expect([...answer.values()].every((prices) => prices.state === "ok")).toBe(true);
    expect(calls.every((url) => !url.includes("/expansions/"))).toBe(true);
    expect((await cardPriceHistory("a-0")).state).toBe("ok");
  });
});

describe("what a chart costs", () => {
  beforeEach(() => {
    db.tables.cards.push(card("a", 1, 250));
  });

  it("buys a hundred days, and the older ones only for 6M", async () => {
    const first = await cardPriceHistory("a-1");
    expect(first).toMatchObject({ state: "ok", partial: true });
    expect(calls).toHaveLength(1);
    await settle();
    await cardPriceHistory("a-1");
    expect(calls).toHaveLength(1);

    const full = await cardPriceHistory("a-1", true);
    expect(calls).toHaveLength(2);
    expect(calls[1]).toContain("page=2");
    expect(full.state === "ok" && full.partial).toBeFalsy();
    expect(full.state === "ok" && full.series.normal.length).toBeGreaterThan(170);
    await settle();
    await cardPriceHistory("a-1", true);
    expect(calls).toHaveLength(2);
    expect(db.tables.scrydex_spend[0]).toMatchObject({ kind: "history", credits: 6 });
  });

  it("then asks only for the days it is missing, a week later", async () => {
    await cardPriceHistory("a-1");
    await settle();
    db.tables.card_price_history[0].fetched_at = new Date(
      Date.now() - 9 * DAY,
    ).toISOString();
    await cardPriceHistory("a-1");
    expect(calls).toHaveLength(2);
    expect(calls[1]).toContain("days=11&");
  });
});

describe("no robot spends a credit", () => {
  it("the page draws only what we hold; the browser asks for the rest", async () => {
    db.tables.cards.push(card("a", 1, 250));
    expect(await storedPrices("a-1")).toBeNull();
    expect(calls).toEqual([]);
    expect(read("src/app/cards/[cardId]/page.tsx")).not.toContain("CardPricesSection");
    expect(read("src/components/cards/card-prices-ask.tsx")).toContain('"use client"');
  });
});

describe("the rules", () => {
  it("asks about dear cards daily and cheap ones weekly", () => {
    expect(priceMaxAge("ok", 40)).toBe(DAY);
    expect(priceMaxAge("ok", 4)).toBe(3 * DAY);
    expect(priceMaxAge("ok", 0.2)).toBe(7 * DAY);
    expect(priceMaxAge("none", null)).toBe(DAY);
    const at = (days: number) =>
      freshness({
        state: "ok",
        market: 40,
        fetchedAt: new Date(Date.now() - days * DAY).toISOString(),
      });
    expect([at(0.5), at(2), at(9)]).toEqual(["fresh", "stale", "expired"]);
  });

  it("buys a set only when that is no dearer than its cards", () => {
    expect(pagesOf(250)).toBe(3);
    expect(buySet(2, 0, 3)).toBe(false);
    expect(buySet(3, 0, 3)).toBe(true);
    expect(buySet(1, 2, 3)).toBe(true);
    /* One card alone is a card. */
    expect(buySet(1, 0, 1)).toBe(false);
    expect(buySet(50, 0, 9)).toBe(false);
  });

  it("reads the ceiling from the setting, 300 when it is not a number", () => {
    expect(dailyPriceCredits(undefined)).toBe(300);
    expect(dailyPriceCredits(" ")).toBe(300);
    expect(dailyPriceCredits("lots")).toBe(300);
    expect(dailyPriceCredits("50")).toBe(50);
    expect(dailyPriceCredits("0")).toBe(0);
  });

  it("joins days, the newer answer winning, and drops the old ones", () => {
    const p = (date: string, market: number) => ({ date, market });
    expect(
      mergeSeries(
        { foil: [p("2026-12-01", 1), p("2026-12-02", 2)] },
        { foil: [p("2026-12-02", 3), p("2026-12-03", 4)] },
      ).foil,
    ).toEqual([p("2026-12-01", 1), p("2026-12-02", 3), p("2026-12-03", 4)]);
    const now = Date.parse("2026-12-20T00:00:00Z");
    expect(trimSeries({ foil: [p("2026-01-01", 1)] }, 180, now)).toEqual({});
    expect(gapDays("2026-12-10T00:00:00Z", now)).toBe(12);
    const today = withToday(
      { foil: [p("2026-12-18", 1)] },
      [
        { variant: "foil", market: 9 },
        { variant: "alt", market: 5 },
      ] as PrintingPrices[],
      "2026-12-20T05:00:00Z",
    );
    expect(today).toEqual({ foil: [p("2026-12-18", 1), p("2026-12-20", 9)] });
  });

  it("says when a binder's total leaves cards out", () => {
    const cards = [
      { entryId: "1", quantity: 2 },
      { entryId: "2", quantity: 1 },
    ];
    expect(totalLine(cards, { "1": 10, "2": 5 })).toBe("$25");
    expect(totalLine(cards, { "1": 10, "2": null })).toBe("$20 · 1 priced");
    expect(totalLine(cards, {})).toBe("");
  });
});
