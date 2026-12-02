import { Flame } from "lucide-react";

import { cn } from "@/lib/cn";
import { savingLabel } from "@/lib/shop/shop-rules";

/** A price in Embers, with the bundle saving in green when there is one. */
export function Price({
  price,
  fullPrice,
  className,
}: {
  price: number;
  /** What it would cost piece by piece; shows "(-15%)" when cheaper. */
  fullPrice?: number;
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
    </span>
  );
}
