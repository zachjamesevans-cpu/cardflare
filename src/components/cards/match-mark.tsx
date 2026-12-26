import { ArrowLeftRight } from "lucide-react";

import { cn } from "@/lib/cn";

/**
 * The one mark for "you match on this card": a small lime circle with
 * dark trade arrows (ArrowLeftRight), in the card's top right corner,
 * inset a little. It means a potential trade: you have a card they
 * want, or they have one you want.
 *
 * Arrows, not a check: a check reads as "done" or "got it" and clashed
 * with the white check on a FOUND card (found-veil.tsx). The two
 * opposed arrows mean only this; a binder up for trade says so with a
 * muted dot instead (binder-highlights.tsx), so the arrows stay "match".
 *
 * It replaced the thick lime outline on every surface outside the trade
 * room: lime is kept for primary actions, the selected tab and new
 * activity counts, and an outline on every matched card in a rail was
 * the loudest thing on the screen. The app draws the same mark
 * (mobile/src/match-mark.tsx).
 *
 * The parent is the card's own box, positioned. Draws nothing without a
 * match, so a caller can pass the match straight through.
 */
export function MatchMark({
  match = "exact",
  className,
}: {
  /** Null or undefined draws nothing. */
  match?: "exact" | "other-printing" | boolean | null;
  /** Position overrides, when the corner is taken. */
  className?: string;
}) {
  if (!match) return null;
  return (
    <span
      role="img"
      aria-label="Trade match"
      title="Trade match"
      className={cn(
        "pointer-events-none absolute top-1 right-1 z-[5] flex size-4 items-center justify-center rounded-full bg-accent text-accent-contrast",
        className,
      )}
    >
      <ArrowLeftRight className="size-3" strokeWidth={3} aria-hidden="true" />
    </span>
  );
}
