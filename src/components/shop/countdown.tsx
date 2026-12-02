"use client";

import { useEffect, useState } from "react";
import { Clock } from "lucide-react";

import { endsInLabel } from "@/lib/shop/shop-rules";

/** "Ends in 12d 4h", ticking once a minute. Gone when the drop is over. */
export function Countdown({ endsAt }: { endsAt: string | null }) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!endsAt) return;
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, [endsAt]);

  const label = endsInLabel(endsAt, now);
  if (!label) return null;
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-canvas/70 px-2.5 py-1 text-xs font-semibold text-text-secondary backdrop-blur">
      <Clock className="size-3.5" aria-hidden="true" />
      {/* Server and browser can read the clock a minute apart. */}
      <span suppressHydrationWarning>{label}</span>
    </span>
  );
}
