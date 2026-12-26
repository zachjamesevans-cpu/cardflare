import { Check } from "lucide-react";

import { cn } from "@/lib/cn";

/**
 * A found card: a dark veil over the art (which the caller has already
 * turned black and white) and a small white check in the middle. It was a
 * bright lime FOUND band at the card's foot; lime is kept for primary
 * actions, the selected tab and new activity counts, so a finished card
 * now goes quiet instead of loud. One look on every surface that ticks a
 * card off: the Feed's tile, a hunt's pocket, the opened card. The app's
 * StateBand draws the same (mobile/src/ui.tsx).
 *
 * The parent is the card's own box, positioned.
 */
export function FoundVeil({
  label = "Found",
  large = false,
  className,
}: {
  /** What a screen reader hears: "Found", or "Gone" on an offer. */
  label?: string;
  /** The opened card's size, not a thumbnail's. */
  large?: boolean;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "pointer-events-none absolute inset-0 z-10 flex items-center justify-center bg-canvas/45",
        className,
      )}
    >
      <span
        title={label}
        className={cn(
          "flex items-center justify-center rounded-full bg-canvas/70 text-text-primary",
          large ? "size-12" : "size-5",
        )}
      >
        <Check
          className={large ? "size-7" : "size-3"}
          strokeWidth={3}
          aria-hidden="true"
        />
        <span className="sr-only">{label}</span>
      </span>
    </span>
  );
}
