import { Check } from "lucide-react";

import { cn } from "@/lib/cn";

/**
 * The one mark for "you match on this card": a small lime circle with a
 * dark check, in the card's top right corner, inset a little. It means
 * you have a card they want, or they have one you want.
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
      aria-hidden="true"
      className={cn(
        "pointer-events-none absolute top-1 right-1 z-[5] flex size-4 items-center justify-center rounded-full bg-accent text-accent-contrast",
        className,
      )}
    >
      <Check className="size-3" strokeWidth={3.5} />
    </span>
  );
}
