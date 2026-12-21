/**
 * The price chart's words and arithmetic, mirrored from the website's
 * src/lib/cards/price-shape.ts (tests/unit/price-history.test.ts holds
 * the two to the same answers). No React Native here, so the test can
 * import it.
 */

/**
 * The periods a price can be looked at over: the move beside the price
 * and the chart under it follow the one picked. Scrydex reports the move
 * for each (`trends.days_N`); the chart draws its daily history.
 */
export const PRICE_PERIODS = [
  { key: "7d", days: 7, label: "7D" },
  { key: "30d", days: 30, label: "1M" },
  { key: "90d", days: 90, label: "3M" },
  { key: "180d", days: 180, label: "6M" },
] as const;
export type PricePeriod = (typeof PRICE_PERIODS)[number]["key"];
/** A month: a week is too short to see a card move. */
export const DEFAULT_PERIOD: PricePeriod = "30d";
/** The longest period, in days: how much history is asked for. */
export const HISTORY_DAYS = 180;

/* ---- Price history: the chart under the price ---------------------- */

/** One day's near-mint market price. `date` is YYYY-MM-DD. */
export interface PricePoint {
  date: string;
  market: number;
}

export type PriceHistory =
  /** Near-mint daily prices by Scrydex variant name, oldest first. */
  | {
      state: "ok";
      series: Record<string, PricePoint[]>;
      /** Only the last hundred days are here: 6M asks for the rest. */
      partial?: boolean;
    }
  | { state: "none" }
  | { state: "unavailable" };

/** The points within a period, ending at the series' last day. */
export function pointsFor(
  points: readonly PricePoint[],
  period: PricePeriod,
): PricePoint[] {
  const days = PRICE_PERIODS.find((entry) => entry.key === period)?.days ?? 30;
  const last = points.at(-1);
  if (!last) return [];
  const start = new Date(`${last.date}T00:00:00Z`);
  start.setUTCDate(start.getUTCDate() - days);
  const from = start.toISOString().slice(0, 10);
  return points.filter((point) => point.date >= from);
}

/**
 * The chart's line, as an SVG path in a width x height box, with a
 * little room at the top and bottom so the line never touches the edge.
 * The app draws the same path with Skia (src/price-chart.tsx).
 */
export function chartPath(
  points: readonly PricePoint[],
  width: number,
  height: number,
): string {
  if (points.length < 2) return "";
  const values = points.map((point) => point.market);
  const low = Math.min(...values);
  const high = Math.max(...values);
  const pad = height * 0.08;
  const span = high - low || 1;
  const y = (value: number) =>
    high === low ? height / 2 : pad + (1 - (value - low) / span) * (height - pad * 2);
  const step = width / (points.length - 1);
  return points
    .map(
      (point, index) =>
        `${index === 0 ? "M" : "L"}${(index * step).toFixed(1)} ${y(point.market).toFixed(1)}`,
    )
    .join(" ");
}

/** "Nov 28": the chart's date under a finger or pointer. */
export function chartDate(date: string): string {
  return new Date(`${date}T12:00:00Z`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}
