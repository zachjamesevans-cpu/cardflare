"use client";

import { useState, useTransition } from "react";
import { Flame, Loader2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { startEmbersCheckoutAction } from "@/lib/shop/shop-actions";
import { bonusLabel, type EmberPack } from "@/lib/shop/shop-rules";

/**
 * The Embers tab's bundles. Buy goes to Stripe's hosted checkout; the
 * Embers land by webhook, and Stripe sends you back to this tab.
 */
export function EmbersShop({ packs }: { packs: EmberPack[] }) {
  const [pending, startTransition] = useTransition();
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const buy = (pack: EmberPack) =>
    startTransition(async () => {
      setBusy(pack.id);
      setMessage(null);
      const result = await startEmbersCheckoutAction(pack.id);
      if (result.ok) {
        window.location.assign(result.url);
        return;
      }
      setMessage(result.message);
      setBusy(null);
    });

  return (
    <div className="flex flex-col gap-3">
      <ul className="grid grid-cols-2 gap-3">
        {packs.map((pack) => (
          <li
            key={pack.id}
            className="relative flex flex-col items-center gap-3 overflow-hidden rounded-[var(--radius-card)] border border-border bg-surface p-4 text-center"
          >
            {pack.bonus > 0 && (
              <span className="absolute top-2 right-2 rounded-full bg-success/15 px-2 py-0.5 text-[11px] font-bold text-success">
                {bonusLabel(pack.bonus)}
              </span>
            )}
            <Flame className="mt-3 size-10 text-ember" aria-hidden="true" />
            <p className="text-2xl font-extrabold text-text-primary tabular-nums">
              {pack.embers.toLocaleString("en-US")}
              <span className="sr-only"> Embers</span>
            </p>
            <Button
              type="button"
              className="w-full"
              disabled={pending}
              onClick={() => buy(pack)}
            >
              {busy === pack.id && (
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              )}
              {pack.priceLabel}
            </Button>
          </li>
        ))}
      </ul>
      {message && (
        <p role="alert" className="text-sm font-semibold text-warning">
          {message}
        </p>
      )}
    </div>
  );
}
