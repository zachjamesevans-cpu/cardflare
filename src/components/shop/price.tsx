import { Flame } from "lucide-react";

import { cn } from "@/lib/cn";
import { embersLabel, OR, type PricePoint } from "@/lib/shop/shop-rules";

/**
 * A price, said whole (2026-12-25): "450 Embers or $9.99", or
 * "450 Embers" when money cannot buy it. It read "450 · $9.99 · -25%"
 * and the design audit could not tell which number was which, so the
 * saving is gone from here: a set's sheet says it in words
 * (setSavingLine), with what it is measured against.
 */
export function Price({
  price,
  money,
  className,
}: {
  price: number;
  /** Its money price, after the Embers. */
  money?: PricePoint | null;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex flex-wrap items-center gap-x-1 font-semibold text-text-primary tabular-nums",
        className,
      )}
    >
      <Flame className="size-3.5 shrink-0 text-accent" aria-hidden="true" />
      {embersLabel(price)}
      {money && (
        <span className="font-medium text-text-secondary">
          {OR} {money.label}
        </span>
      )}
    </span>
  );
}
