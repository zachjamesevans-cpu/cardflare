import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import {
  chartDate,
  chartPath,
  pointsFor,
  PRICE_PERIODS,
  shapeHistory,
  shapePrices,
} from "@/lib/cards/price-shape";
import { shapeUsage } from "@/lib/cards/scrydex-usage-shape";
import {
  judgeVision,
  readVisionBody,
  VISION_SURE,
  type VisionMatch,
} from "@/lib/cards/vision-rules";

import * as app from "../../mobile/src/price-history";

/**
 * More of Scrydex in CardFlare (the founder, 2026-11-28: "yes build all
 * go. and also include card scanning"): price moves over 7 days to six
 * months, a price history chart, the credits on /admin, and Scrydex
 * Vision recognising scanned cards.
 */
const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");

const trend = (percent: number) => ({ price_change: 1, percent_change: percent });

describe("price moves by period", () => {
  it("keeps every period Scrydex reports, near mint, beside the old week figure", () => {
    const prices = shapePrices(
      [
        {
          name: "foil",
          prices: [
            {
              type: "raw",
              condition: "NM",
              market: 6.85,
              currency: "USD",
              trends: {
                days_1: trend(0.5),
                days_7: trend(2.9),
                days_30: trend(-4.1),
                days_90: trend(12),
              },
            },
          ],
        },
      ],
      new Map(),
      "2026-11-28T00:00:00.000Z",
    );
    expect(prices.state).toBe("ok");
    if (prices.state !== "ok") return;
    expect(prices.printings[0].change7).toBe(2.9);
    expect(prices.printings[0].trends).toEqual({ "7d": 2.9, "30d": -4.1, "90d": 12 });
  });

  it("shows the picked period's move on both platforms, not the week's", () => {
    for (const file of [
      "src/components/cards/card-prices.tsx",
      "mobile/src/card-prices.tsx",
    ]) {
      const source = read(file);
      expect(source).toContain("printing.trends?.[period]");
      expect(source).toContain("<PriceChart");
      expect(source).not.toMatch(/>7d</);
    }
  });
});

const day = (date: string, prices: object[]) => ({ date, prices });
const nm = (variant: string, market: number, extra: object = {}) => ({
  variant,
  condition: "NM",
  type: "raw",
  market,
  currency: "USD",
  ...extra,
});

describe("price history", () => {
  const pages = [
    {
      data: [
        day("2026/11/28", [nm("foil", 6.85), nm("altArt", 29.65)]),
        day("2026/11/27", [
          nm("foil", 6.5),
          { variant: "foil", type: "graded", company: "PSA", grade: "10", market: 90 },
          nm("foil", 99, { is_signed: true }),
        ]),
      ],
    },
    { data: [day("2026/08/01", [nm("foil", 4)])] },
  ];

  it("is near mint, raw, unsigned, by variant, oldest first, across pages", () => {
    const history = shapeHistory(pages);
    expect(history.state).toBe("ok");
    if (history.state !== "ok") return;
    expect(history.series.foil).toEqual([
      { date: "2026-08-01", market: 4 },
      { date: "2026-11-27", market: 6.5 },
      { date: "2026-11-28", market: 6.85 },
    ]);
    /* One day is a dot, not a line. */
    expect(history.series.altArt).toBeUndefined();
  });

  it("is none when nothing has two days", () => {
    expect(shapeHistory([{ data: [] }]).state).toBe("none");
    expect(shapeHistory([{ error: "nope" }]).state).toBe("none");
  });

  it("cuts a series to the period, ending on its last day", () => {
    const history = shapeHistory(pages);
    if (history.state !== "ok") throw new Error("expected history");
    expect(pointsFor(history.series.foil, "7d").map((p) => p.date)).toEqual([
      "2026-11-27",
      "2026-11-28",
    ]);
    expect(pointsFor(history.series.foil, "180d")).toHaveLength(3);
  });

  it("draws a path inside its box, and nothing for one point", () => {
    const path = chartPath(
      [
        { date: "2026-11-27", market: 1 },
        { date: "2026-11-28", market: 3 },
      ],
      300,
      72,
    );
    expect(path.startsWith("M0.0 ")).toBe(true);
    expect(path).toContain("L300.0 ");
    expect(chartPath([{ date: "2026-11-28", market: 1 }], 300, 72)).toBe("");
    expect(chartDate("2026-11-28")).toBe("Nov 28");
  });

  it("the app's copy gives the same answers", () => {
    expect(app.PRICE_PERIODS).toEqual(PRICE_PERIODS);
    expect(app.DEFAULT_PERIOD).toBe("30d");
    const points = [
      { date: "2026-10-01", market: 2 },
      { date: "2026-11-20", market: 5 },
      { date: "2026-11-28", market: 3 },
    ];
    for (const period of PRICE_PERIODS) {
      expect(app.pointsFor(points, period.key)).toEqual(pointsFor(points, period.key));
    }
    expect(app.chartPath(points, 320, 72)).toBe(chartPath(points, 320, 72));
    expect(app.chartDate("2026-01-05")).toBe(chartDate("2026-01-05"));
  });

  it("is fetched by the panel, never by the page's server render", () => {
    const section = read("src/components/cards/card-prices-section.tsx");
    expect(section).not.toContain("cardPriceHistory");
    const chart = read("src/components/cards/price-chart.tsx");
    expect(chart).toContain('"use client"');
    expect(chart).toContain("/price-history");
    const route = read("src/app/api/v1/cards/[cardId]/price-history/route.ts");
    expect(route).toContain("tooMany(");
    expect(read("mobile/src/api.ts")).toContain("/price-history");
  });
});

describe("Scrydex credits on /admin", () => {
  /* The live answer's shape, 2026-11-28. */
  const body = {
    data: {
      total_credits_consumed: 2169,
      overage_credits_consumed: 0,
      credits_remaining: 47831,
      period_start: "2026-11-25T15:08:02.000Z",
      period_end: "2026-12-25T15:08:02.000Z",
      daily_usage: [
        { date: "2026-11-26", credits_consumed: 13 },
        { date: "2026-11-27", credits_consumed: 9 },
        { date: "2026-11-28", credits_consumed: 8 },
      ],
    },
  };

  it("reads the balance, the pace and the reset", () => {
    const usage = shapeUsage(body, Date.parse("2026-11-28T12:00:00Z"));
    expect(usage).toEqual({
      remaining: 47831,
      used: 2169,
      overage: 0,
      resets: "2026-12-25T15:08:02.000Z",
      today: 8,
      perDay: 10,
      runsOut: false,
    });
  });

  it("warns when the pace runs out before the reset", () => {
    const fast = {
      data: {
        ...body.data,
        credits_remaining: 100,
        daily_usage: [{ credits_consumed: 500 }],
      },
    };
    expect(shapeUsage(fast, Date.parse("2026-11-28T12:00:00Z"))?.runsOut).toBe(true);
    expect(shapeUsage({ error: "bad key" })).toBeNull();
  });

  it("is on the console", () => {
    const page = read("src/app/admin/page.tsx");
    expect(page).toContain("scrydexUsage()");
    expect(page).toContain("<ScrydexCredits");
  });
});

const match = (
  id: string,
  score: number,
  variant: string | null = null,
): VisionMatch => ({
  externalId: id,
  segment: "onepiece",
  variant,
  score,
});

describe("Scrydex Vision in the scanner", () => {
  it("reads the identify answer, best first", () => {
    const answer = readVisionBody({
      data: {
        analysis: { type: "raw", game: "onepiece", language_code: "EN" },
        matches: [
          { score: 1.155, variant: "normal", card: { id: "EB02-010" } },
          { score: 1.21, variant: "altArt", card: { id: "EB02-010" } },
          { score: "high", card: { id: "junk" } },
        ],
      },
    });
    expect(answer?.game).toBe("onepiece");
    expect(answer?.graded).toBe(false);
    expect(answer?.matches.map((m) => m.score)).toEqual([1.21, 1.155]);
    expect(readVisionBody({ error: "nope" })).toBeNull();
  });

  it("is sure of a card well above the line with no rival close", () => {
    /* Luffy EB02-010 on our own card art: 1.21 alt art, 1.185 another alt, 1.155 normal. */
    const judged = judgeVision([
      match("EB02-010", 1.21, "altArt"),
      match("EB02-010", 1.185, "limitedEditionVol5AltArt"),
      match("EB02-010", 1.155, "normal"),
    ]);
    expect(judged.sure).toBe(true);
    expect(judged.picks).toHaveLength(1);
    expect(judged.picks[0].variant).toBe("altArt");
    expect(judged.printingSettled).toBe(true);
  });

  it("leaves the printing open when another of the card's printings is close", () => {
    const judged = judgeVision([
      match("EB02-019", 1.214, "foil"),
      match("EB02-019", 1.205, "tournamentPackVol3AltArt"),
    ]);
    expect(judged.sure).toBe(true);
    expect(judged.printingSettled).toBe(false);
  });

  it("is not sure below the line, or with a different card close behind", () => {
    /* A generic Charizard with no number: the wrong card at 1.03. */
    expect(judgeVision([match("bw7-20", 1.034), match("pl3-20", 1.011)]).sure).toBe(
      false,
    );
    expect(judgeVision([match("TFC-12", 1.142), match("FBL-13", 1.12)]).sure).toBe(
      false,
    );
    expect(VISION_SURE).toBe(1.1);
  });

  it("drops what is below the floor: a game Scrydex does not carry", () => {
    /* A Flesh and Blood card, matched to Magic at 0.90. */
    const judged = judgeVision([match("40K-20", 0.896), match("CMM-20", 0.894)]);
    expect(judged.picks).toEqual([]);
    expect(judged.sure).toBe(false);
  });

  it("names every live scan's cards; the AI readers are only the admin's benchmark", () => {
    const scan = read("src/lib/cards/scan.ts");
    expect(scan).toContain("await recogniseCard(bytes, mediaType)");
    expect(scan).not.toContain("@anthropic-ai/sdk");
    const reader = read("src/lib/cards/page-reader.ts");
    expect(reader).toContain(
      "if (!options.mode && visionConfigured()) return readWithScrydex(crops);",
    );
    /* The benchmark names its mode, so it still compares the AI readers. */
    expect(read("src/lib/cards/scan-bench.ts")).toMatch(
      /readCrops\(crops, \{[^}]*mode,/,
    );
  });

  it("keeps each answer by the picture's hash, so the same photo is paid once", () => {
    const vision = read("src/lib/cards/scrydex-vision.ts");
    expect(vision).toContain('.from("scan_recognitions")');
    expect(vision).toContain("return { answer: cached, paid: false };");
    expect(read("src/lib/cards/page-jobs.ts")).toContain(
      "await chargeScans(row.player_id, outcome.run.paid ?? 0);",
    );
  });

  it("sends a page's pockets a few at a time, not all nine at once", () => {
    expect(read("src/lib/cards/page-reader.ts")).toContain(
      "const SCRYDEX_AT_ONCE = 4;",
    );
  });

  it("never names a card our catalogue does not hold", () => {
    const vision = read("src/lib/cards/scrydex-vision.ts");
    expect(vision).toContain('.eq("provider_key", SCRYDEX_KEY)');
    expect(vision).toContain("judged.sure && topIsOurs");
  });
});

describe("the sample page", () => {
  it("is offered only once its photo is on the deploy", () => {
    const rules = read("src/lib/cards/scan-rules.ts");
    expect(rules).toContain("export const SCAN_DEMO_READY = false;");
    expect(read("src/lib/cards/scan.ts")).toContain("const demo = SCAN_DEMO_READY;");
    expect(read("src/lib/cards/scan-demo.ts")).toContain(
      "return SCAN_DEMO_READY && visionConfigured();",
    );
  });

  it("is read by the real page scanner, from its own file, and kept at the edge", () => {
    const demo = read("src/lib/cards/scan-demo.ts");
    expect(demo).toContain("await readPagePhoto(bytes)");
    expect(demo).toContain("await readCrops(");
    const route = read("src/app/api/v1/cards/scan/demo/route.ts");
    expect(route).toContain("s-maxage=86400");
    expect(read("next.config.ts")).toContain('"./public/scan-demo/**"');
  });

  it("is a step of the scanner on both platforms, behind rights.demo", () => {
    const web = read("src/components/cards/scanner.tsx");
    expect(web).toContain("rights.demo && !anyPage && !retake");
    expect(web).toContain("<SamplePage");
    const app = read("mobile/src/card-scanner.tsx");
    expect(app).toContain("rights.demo && !pagesOut");
    expect(app).toContain("<SamplePage");
    expect(read("mobile/src/api.ts")).toContain('"/api/v1/cards/scan/demo"');
  });
});
