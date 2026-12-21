"use client";

import { useEffect, useId, useMemo, useState } from "react";

import {
  chartDate,
  chartPath,
  formatPrice,
  pointsFor,
  PRICE_PERIODS,
  type PriceHistory,
  type PricePeriod,
} from "@/lib/cards/price-shape";
import { cn } from "@/lib/cn";

/**
 * The line under a card's price: near mint, day by day, over the period
 * picked beneath it. Fetched once the panel is on screen, never by the
 * server render, so a crawler costs no history requests. The app's card
 * sheet draws the same (mobile/src/price-chart.tsx).
 */

const asked = new Map<string, Promise<PriceHistory>>();

/* The last hundred days first; the older ones only when 6M is picked,
   because each hundred costs as much again (2026-12-21). */
function loadHistory(cardId: string, full: boolean): Promise<PriceHistory> {
  const key = full ? `${cardId}:full` : cardId;
  const hit = asked.get(key);
  if (hit) return hit;
  const promise = fetch(
    `/api/v1/cards/${encodeURIComponent(cardId)}/price-history${full ? "?days=180" : ""}`,
  )
    .then((response) =>
      response.ok
        ? (response.json() as Promise<{ history: PriceHistory }>)
        : { history: { state: "unavailable" } as PriceHistory },
    )
    .then((body) => body.history)
    .catch((): PriceHistory => ({ state: "unavailable" }));
  asked.set(key, promise);
  void promise.then((history) => {
    if (history.state === "unavailable") asked.delete(key);
  });
  return promise;
}

const WIDTH = 300;
const HEIGHT = 72;

export function PriceChart({
  cardId,
  variant,
  currency,
  period,
  onPeriod,
}: {
  cardId: string;
  variant: string;
  currency: string;
  period: PricePeriod;
  onPeriod: (period: PricePeriod) => void;
}) {
  /* Kept with the card it is for: a new card shows the placeholder
     until its own history lands. */
  const [loaded, setLoaded] = useState<{
    cardId: string;
    history: PriceHistory;
  } | null>(null);
  const [touched, setTouched] = useState<number | null>(null);
  const history = loaded?.cardId === cardId ? loaded.history : null;
  /* The fill's gradient, named per chart: two on a page must not share. */
  const fillId = `price-fill-${useId().replace(/:/g, "")}`;

  useEffect(() => {
    let live = true;
    void loadHistory(cardId, false).then((next) => {
      if (live) setLoaded({ cardId, history: next });
    });
    return () => {
      live = false;
    };
  }, [cardId]);

  /* 6M on a chart holding a hundred days: the rest, drawn when it lands. */
  const needsOlder =
    period === "180d" && history?.state === "ok" && history.partial === true;
  useEffect(() => {
    if (!needsOlder) return;
    let live = true;
    void loadHistory(cardId, true).then((next) => {
      if (live && next.state === "ok") setLoaded({ cardId, history: next });
    });
    return () => {
      live = false;
    };
  }, [cardId, needsOlder]);

  const points = useMemo(() => {
    if (history?.state !== "ok") return [];
    return pointsFor(history.series[variant] ?? [], period);
  }, [history, variant, period]);

  const loading = history === null;
  const drawn = points.length >= 2;
  const up = drawn && points[points.length - 1].market >= points[0].market;
  const path = drawn ? chartPath(points, WIDTH, HEIGHT) : "";
  const at =
    touched !== null && drawn ? points[Math.min(touched, points.length - 1)] : null;
  const atX = at && drawn ? (points.indexOf(at) / (points.length - 1)) * 100 : 0;

  return (
    <div className="flex flex-col gap-2">
      {loading ? (
        /*
         * The chart's own space, in the card's colours, while the history
         * is on its way: a faint flat line where the price will run, and
         * the date row held empty. It used to be a pulsing elevated block,
         * which read as a black square behind the chart for a moment
         * before every card's line. The app's placeholder is the same.
         */
        <div className="flex flex-col gap-1" aria-hidden="true">
          <div className="h-[72px] w-full text-border">
            <svg
              viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
              preserveAspectRatio="none"
              className="size-full"
            >
              <path
                d={`M4 ${HEIGHT * 0.62} L${WIDTH - 4} ${HEIGHT * 0.62}`}
                fill="none"
                stroke="currentColor"
                strokeWidth={2}
                strokeLinecap="round"
                vectorEffect="non-scaling-stroke"
              />
            </svg>
          </div>
          <p className="text-xs">&nbsp;</p>
        </div>
      ) : drawn ? (
        <div className="cf-fade-in flex flex-col gap-1">
          <div
            className={cn(
              "relative h-[72px] w-full",
              up ? "text-accent" : "text-danger",
            )}
            onPointerMove={(event) => {
              const box = event.currentTarget.getBoundingClientRect();
              const share = (event.clientX - box.left) / box.width;
              setTouched(
                Math.round(Math.max(0, Math.min(1, share)) * (points.length - 1)),
              );
            }}
            onPointerLeave={() => setTouched(null)}
            role="img"
            aria-label={`Near mint price, ${chartDate(points[0].date)} ${formatPrice(points[0].market, currency)} to ${chartDate(points[points.length - 1].date)} ${formatPrice(points[points.length - 1].market, currency)}`}
          >
            <svg
              viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
              preserveAspectRatio="none"
              className="size-full overflow-visible"
              aria-hidden="true"
            >
              <defs>
                <linearGradient id={fillId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="currentColor" stopOpacity={0.22} />
                  <stop offset="100%" stopColor="currentColor" stopOpacity={0} />
                </linearGradient>
              </defs>
              <path
                d={`${path} L${WIDTH} ${HEIGHT} L0 ${HEIGHT} Z`}
                fill={`url(#${fillId})`}
              />
              <path
                d={path}
                fill="none"
                stroke="currentColor"
                strokeWidth={2}
                strokeLinejoin="round"
                strokeLinecap="round"
                vectorEffect="non-scaling-stroke"
              />
            </svg>
            {at && (
              <span
                className="pointer-events-none absolute inset-y-0 w-px bg-text-muted/50"
                style={{ left: `${atX}%` }}
              />
            )}
          </div>
          {/* The period's ends at its ends; a finger or pointer on the
              line reads that day in the middle instead. */}
          {at ? (
            <p className="text-center text-xs text-text-muted tabular-nums">
              {`${chartDate(at.date)} · ${formatPrice(at.market, currency)}`}
            </p>
          ) : (
            <p className="flex justify-between text-xs text-text-muted tabular-nums">
              <span>{chartDate(points[0].date)}</span>
              <span>{chartDate(points[points.length - 1].date)}</span>
            </p>
          )}
        </div>
      ) : null}
      <div
        className="flex justify-center gap-1"
        role="tablist"
        aria-label="Price period"
      >
        {PRICE_PERIODS.map((entry) => (
          <button
            key={entry.key}
            type="button"
            role="tab"
            aria-selected={entry.key === period}
            onClick={() => onPeriod(entry.key)}
            className={cn(
              "cursor-pointer rounded-full px-2.5 py-0.5 text-xs font-bold transition-colors",
              entry.key === period
                ? "bg-elevated text-text-primary"
                : "text-text-muted hover:text-text-primary",
            )}
          >
            {entry.label}
          </button>
        ))}
      </div>
    </div>
  );
}
