import { Flame } from "lucide-react";

import { cn } from "@/lib/cn";
import { OR, savingLabel, type PricePoint } from "@/lib/shop/shop-rules";

/**
 * A price in Embers, with the bundle saving in green when there is one,
 * and its money price beside it when it has one: "600 · $4.99".
 */
export function Price({
  price,
  fullPrice,
  money,
  className,
}: {
  price: number;
  /** What it would cost piece by piece; shows "(-15%)" when cheaper. */
  fullPrice?: number;
  /** Its money price, shown after the Embers. */
  money?: PricePoint | null;
  className?: string;
}) {
  const saving = fullPrice ? savingLabel(price, fullPrice) : null;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 font-semibold text-text-primary tabular-nums",
        className,
      )}
    >
      <Flame className="size-3.5 shrink-0 text-accent" aria-hidden="true" />
      {price.toLocaleString("en-US")}
      <span className="sr-only"> Embers</span>
      {saving && <span className="text-success">({saving})</span>}
      {money && (
        <span className="font-medium text-text-secondary">
          <span aria-hidden="true">·</span>
          <span className="sr-only">{OR}</span> {money.label}
        </span>
      )}
    </span>
  );
}
