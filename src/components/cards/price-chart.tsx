"use client";

import { useEffect, useMemo, useState } from "react";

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

function loadHistory(cardId: string): Promise<PriceHistory> {
  const hit = asked.get(cardId);
  if (hit) return hit;
  const promise = fetch(`/api/v1/cards/${encodeURIComponent(cardId)}/price-history`)
    .then((response) =>
      response.ok
        ? (response.json() as Promise<{ history: PriceHistory }>)
        : { history: { state: "unavailable" } as PriceHistory },
    )
    .then((body) => body.history)
    .catch((): PriceHistory => ({ state: "unavailable" }));
  asked.set(cardId, promise);
  void promise.then((history) => {
    if (history.state === "unavailable") asked.delete(cardId);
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

  useEffect(() => {
    let live = true;
    void loadHistory(cardId).then((next) => {
      if (live) setLoaded({ cardId, history: next });
    });
    return () => {
      live = false;
    };
  }, [cardId]);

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
        <span className="h-[72px] w-full animate-pulse rounded-md bg-elevated" />
      ) : drawn ? (
        <div className="flex flex-col gap-1">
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
              <path
                d={`${path} L${WIDTH} ${HEIGHT} L0 ${HEIGHT} Z`}
                fill="currentColor"
                opacity={0.1}
              />
              <path
                d={path}
                fill="none"
                stroke="currentColor"
                strokeWidth={2}
                strokeLinejoin="round"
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
          <p className="text-center text-xs text-text-muted tabular-nums">
            {at
              ? `${chartDate(at.date)} · ${formatPrice(at.market, currency)}`
              : `${chartDate(points[0].date)} – ${chartDate(points[points.length - 1].date)}`}
          </p>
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
