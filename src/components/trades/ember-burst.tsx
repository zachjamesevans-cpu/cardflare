"use client";

import { useEffect, useState } from "react";
import { Check, Flame } from "lucide-react";

/**
 * The moment a trade is confirmed, or a check-in pays: the founder
 * (2026-11-29), "a cool quick animation once trade has been confirmed
 * and how much." The flame pops, a ring of heat rolls out, twelve
 * sparks fly, the Embers count up, and the line under them says what
 * it was for. Under two seconds of motion; a tap anywhere, or three
 * seconds, closes it. Reduced motion gets the same card, still.
 *
 * The app plays the same burst with Reanimated (mobile/src/ember-burst.tsx).
 */

export const SPARKS = 12;
const COUNT_MS = 700;

export interface Burst {
  /** Embers this paid; 0 shows the check without a number. */
  earned: number;
  /** "Trade confirmed", "Checked in". */
  title: string;
  /** "Perona with Kaito", "Mox Boarding House". */
  detail: string | null;
  /** A small chip under the detail: "In person", "Ultra store · 5×". */
  chip?: string | null;
}

export function EmberBurst({ burst, onDone }: { burst: Burst; onDone: () => void }) {
  const shown = useCountUp(burst.earned);

  useEffect(() => {
    const timer = setTimeout(onDone, 3200);
    return () => clearTimeout(timer);
  }, [onDone]);

  return (
    <div
      role="status"
      aria-live="polite"
      onClick={onDone}
      className="fixed inset-0 z-[100] flex cursor-pointer items-center justify-center bg-black/55 backdrop-blur-[10px] motion-safe:animate-[cf-sheet-in_var(--duration-base)_var(--ease-out-soft)]"
    >
      <div className="flex flex-col items-center gap-3 px-6 text-center">
        <div className="relative flex size-28 items-center justify-center">
          {/* The ring of heat. */}
          <span
            aria-hidden="true"
            className="absolute inset-0 rounded-full border-2 border-ember opacity-0 motion-safe:animate-[cf-burst-ring_900ms_var(--ease-out-soft)_120ms_both]"
          />
          {/* The sparks. */}
          {Array.from({ length: SPARKS }, (_, index) => (
            <span
              key={index}
              aria-hidden="true"
              style={
                {
                  "--cf-angle": `${(360 / SPARKS) * index}deg`,
                  "--cf-reach": `${-58 - (index % 3) * 14}px`,
                  animationDelay: `${140 + (index % 4) * 30}ms`,
                } as React.CSSProperties
              }
              className="absolute top-1/2 left-1/2 -ml-[3px] h-3.5 w-1.5 origin-[50%_0] rounded-full bg-ember opacity-0 motion-safe:animate-[cf-burst-spark_800ms_var(--ease-out-soft)_both]"
            />
          ))}
          <span className="flex size-24 items-center justify-center rounded-full bg-ember/15 shadow-[0_0_48px_-6px_var(--color-ember)] ring-1 ring-ember/50 motion-safe:animate-[cf-burst-pop_520ms_var(--ease-out-soft)_both]">
            {burst.earned > 0 ? (
              <Flame
                className="size-12 text-ember"
                fill="currentColor"
                aria-hidden="true"
              />
            ) : (
              <Check className="size-12 text-accent" aria-hidden="true" />
            )}
          </span>
        </div>

        {burst.earned > 0 && (
          <p className="text-5xl font-extrabold text-text-primary tabular-nums motion-safe:animate-[cf-burst-rise_420ms_var(--ease-out-soft)_220ms_both]">
            +{shown}
            <span className="ml-2 text-2xl font-bold text-ember">
              {burst.earned === 1 ? "Ember" : "Embers"}
            </span>
          </p>
        )}
        <p className="text-lg font-bold text-text-primary motion-safe:animate-[cf-burst-rise_420ms_var(--ease-out-soft)_320ms_both]">
          {burst.title}
        </p>
        {burst.detail && (
          <p className="max-w-xs text-sm text-text-secondary motion-safe:animate-[cf-burst-rise_420ms_var(--ease-out-soft)_380ms_both]">
            {burst.detail}
          </p>
        )}
        {burst.chip && (
          <span className="rounded-full bg-accent/15 px-3 py-1 text-xs font-bold text-accent ring-1 ring-accent/40 motion-safe:animate-[cf-burst-rise_420ms_var(--ease-out-soft)_440ms_both]">
            {burst.chip}
          </span>
        )}
      </div>
    </div>
  );
}

/** 0 up to the amount, eased, once. */
export function useCountUp(target: number): number {
  const [value, setValue] = useState(0);
  useEffect(() => {
    if (target <= 0) return;
    const start = performance.now();
    let frame = 0;
    const step = (now: number) => {
      const t = Math.min(1, (now - start - 220) / COUNT_MS);
      const eased = t <= 0 ? 0 : 1 - Math.pow(1 - t, 3);
      setValue(Math.round(eased * target));
      if (t < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [target]);
  return value;
}

/** What a confirmed trade says in the burst. */
export function tradeBurst(trade: {
  earned: number;
  cardName: string;
  quantity: number;
  withName: string | null;
  inPerson: boolean;
}): Burst {
  const card =
    trade.quantity > 1 ? `${trade.quantity}× ${trade.cardName}` : trade.cardName;
  return {
    earned: trade.earned,
    title: "Trade confirmed",
    detail: trade.withName ? `${card} with ${trade.withName}` : card,
    chip: trade.inPerson ? "In person" : null,
  };
}

/** What a check-in says in the burst. */
export function checkInBurst(checkIn: {
  storeName: string;
  earned: number;
  alreadyToday: boolean;
  ultra: boolean;
}): Burst {
  return {
    earned: checkIn.earned,
    title: checkIn.alreadyToday ? "Already checked in today" : "Checked in",
    detail: checkIn.alreadyToday
      ? `${checkIn.storeName}. One check-in pays each day.`
      : checkIn.storeName,
    chip: checkIn.ultra && !checkIn.alreadyToday ? "CardFlare Ultra store · 5×" : null,
  };
}
