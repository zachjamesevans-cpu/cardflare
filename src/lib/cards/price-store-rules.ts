import type { PricePoint, PrintingPrices } from "./price-shape";

/**
 * When a stored price is asked for again, and the cheapest way to ask.
 *
 * Scrydex charges per request, not per card (2026-12-21): one card is a
 * credit, a hundred cards of a set with their prices is a credit, a page
 * of price history is three, and pictures are free. So prices are kept
 * in our own database, a cheap card is asked about less often than a
 * dear one, and several cards of one set are asked for as the set.
 *
 * Pure, so tests read it (tests/unit/price-store.test.ts).
 */

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

/** Cards on one page of a set, and so for one credit. */
export const SET_PAGE = 100;
/** A set longer than this many pages is never bought whole. */
export const SET_PAGES_MAX = 5;
/** How far back a look counts as interest in a set. */
export const ASKED_DAYS = 3;
/** A page of price history, in credits. */
export const HISTORY_CREDITS = 3;
/** Days of history on one page. */
export const HISTORY_PAGE_DAYS = 100;
/** A chart's true days are asked for again after this long. */
export const HISTORY_MAX_AGE_MS = 7 * DAY;
/** A vision scan, in credits. */
export const SCAN_CREDITS = 5;
/** Past its age a price is still shown this long while a new one is read. */
export const STALE_SHOWN_MS = 7 * DAY;

/**
 * Credits a day that prices and charts may spend between them, unless
 * SCRYDEX_DAILY_PRICE_CREDITS says otherwise. Past it, stored prices
 * keep showing and nothing new is asked for until tomorrow (UTC).
 */
export const DAILY_PRICE_CREDITS = 300;

export function dailyPriceCredits(setting: string | undefined): number {
  const value = Number(setting?.trim() || Number.NaN);
  return Number.isFinite(value) && value >= 0 ? Math.floor(value) : DAILY_PRICE_CREDITS;
}

/**
 * How long a price is good for. Scrydex moves prices once a day, and a
 * card under a dollar that moved a few cents is the same trade.
 */
export function priceMaxAge(state: "ok" | "none", market: number | null): number {
  if (state === "none" || market === null) return DAY;
  if (market < 1) return 7 * DAY;
  if (market < 10) return 3 * DAY;
  return DAY;
}

/** The dearest printing's price: what decides a card's age limit. */
export function dearest(printings: readonly PrintingPrices[]): number | null {
  const priced = printings
    .map((printing) => printing.market)
    .filter((market): market is number => market !== null);
  return priced.length > 0 ? Math.max(...priced) : null;
}

/** What to do with a stored price: show it, show it and re-read, or wait. */
export function freshness(
  row: { state: "ok" | "none"; market: number | null; fetchedAt: string },
  now = Date.now(),
): "fresh" | "stale" | "expired" {
  const age = now - Date.parse(row.fetchedAt);
  const limit = priceMaxAge(row.state, row.market);
  if (age < limit) return "fresh";
  return age < limit + STALE_SHOWN_MS ? "stale" : "expired";
}

/** Pages assumed for a set whose size we were not told. */
export const SET_PAGES_GUESS = 3;

/** Pages, and so credits, a set takes. */
export function pagesOf(total: number | null): number {
  return total !== null && total > 0 ? Math.ceil(total / SET_PAGE) : SET_PAGES_GUESS;
}

/**
 * Whether to buy the whole set rather than its cards one by one: when
 * the cards needed now, with the set's other cards somebody needed
 * lately, would cost as much singly.
 */
export function buySet(wanted: number, askedLately: number, pages: number): boolean {
  if (pages > SET_PAGES_MAX) return false;
  return wanted + askedLately >= pages && wanted + askedLately > 1;
}

/* ---- Price history ------------------------------------------------- */

export type Series = Record<string, PricePoint[]>;

/** Two series as one, by day; the newer answer wins a day they share. */
export function mergeSeries(older: Series, newer: Series): Series {
  const merged: Series = {};
  for (const variant of new Set([...Object.keys(older), ...Object.keys(newer)])) {
    const days = new Map<string, number>();
    for (const point of older[variant] ?? []) days.set(point.date, point.market);
    for (const point of newer[variant] ?? []) days.set(point.date, point.market);
    merged[variant] = [...days]
      .map(([date, market]) => ({ date, market }))
      .sort((a, b) => a.date.localeCompare(b.date));
  }
  return merged;
}

/** Only the last `days` days, so a stored chart does not grow for ever. */
export function trimSeries(series: Series, days: number, now = Date.now()): Series {
  const from = new Date(now - days * DAY).toISOString().slice(0, 10);
  return Object.fromEntries(
    Object.entries(series)
      .map(([variant, points]) => [variant, points.filter((p) => p.date >= from)])
      .filter(([, points]) => points.length > 0),
  );
}

/** The price just read as the chart's last day, so the two agree. */
export function withToday(
  series: Series,
  printings: readonly PrintingPrices[],
  fetchedAt: string,
): Series {
  const date = fetchedAt.slice(0, 10);
  const today: Series = {};
  for (const printing of printings) {
    if (printing.market && series[printing.variant]?.length) {
      today[printing.variant] = [{ date, market: printing.market }];
    }
  }
  /* A day Scrydex already gave stands: its own history is the record. */
  return mergeSeries(today, series);
}

/** Days to ask for to catch a stored chart up, with a day's overlap. */
export function gapDays(fetchedAt: string, now = Date.now()): number {
  return Math.max(2, Math.ceil((now - Date.parse(fetchedAt)) / DAY) + 2);
}
