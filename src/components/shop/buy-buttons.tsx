"use client";

import { useState, useTransition } from "react";
import { Flame, Loader2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { startCosmeticCheckoutAction } from "@/lib/shop/shop-actions";
import {
  buyMoneyLabel,
  embersLabel,
  NOT_ENOUGH,
  type PricePoint,
} from "@/lib/shop/shop-rules";

/**
 * The two ways to buy one cosmetic or one bundle (2026-12-03): outright
 * with money, or with the Embers earned trading. Embers are never sold,
 * so there is no "get more" link: when the balance is short, the Embers
 * button sits disabled with NOT_ENOUGH under it and money is the way.
 *
 * Money goes to Stripe's hosted checkout; Stripe comes back to
 * /shop?bought=1&item=… (or &bundle=…) and the webhook hands it over.
 */
export function BuyButtons({
  target,
  money,
  price,
  balance,
  pending,
  onEmbers,
}: {
  target: { slug: string } | { bundle: string };
  money: PricePoint | null;
  /** What it costs in Embers. */
  price: number;
  /** The spendable balance. */
  balance: number;
  /** The Embers buy (or anything else in the sheet) is in flight. */
  pending: boolean;
  onEmbers: () => void;
}) {
  const [checkingOut, startCheckout] = useTransition();
  const [message, setMessage] = useState<string | null>(null);
  const short = balance < price;
  const busy = pending || checkingOut;

  const buyWithMoney = () =>
    startCheckout(async () => {
      setMessage(null);
      const result = await startCosmeticCheckoutAction(target);
      if (result.ok) {
        window.location.assign(result.url);
        return;
      }
      setMessage(result.message);
    });

  return (
    <div className="flex min-w-0 flex-1 flex-col gap-2">
      <div className="flex flex-col gap-2 sm:flex-row">
        {money && (
          <Button
            type="button"
            className="flex-1"
            disabled={busy}
            onClick={buyWithMoney}
          >
            {checkingOut && (
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            )}
            {buyMoneyLabel(money.label)}
          </Button>
        )}
        <Button
          type="button"
          variant={money ? "secondary" : "primary"}
          className="flex-1"
          disabled={busy || short}
          aria-describedby={short ? "shop-not-enough" : undefined}
          onClick={onEmbers}
        >
          {pending ? (
            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
          ) : (
            <Flame className="size-4 text-ember" aria-hidden="true" />
          )}
          {embersLabel(price)}
        </Button>
      </div>
      {short && (
        <p id="shop-not-enough" className="text-xs text-text-muted">
          {NOT_ENOUGH}
        </p>
      )}
      {message && (
        <p role="alert" className="text-sm font-semibold text-warning">
          {message}
        </p>
      )}
    </div>
  );
}
