"use client";

import { useState, useTransition } from "react";
import { Flame, Loader2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { startCosmeticCheckoutAction } from "@/lib/shop/shop-actions";
import {
  alreadyHaveLine,
  buyMoneyLabel,
  embersLabel,
  GET_THE_REST,
  NOT_ENOUGH,
  OR,
  restPieceLabel,
  TRY_AGAIN,
  type PricePoint,
} from "@/lib/shop/shop-rules";
import { safeAction } from "@/lib/safe-action";

/**
 * A set owned in part (2026-12-02): its money half is "Get the rest",
 * each missing piece bought outright at its own price, because Apple
 * sells only the price points and the set's own one no longer fits.
 * The Embers button keeps the set's discount on what is left.
 */
export interface RestOfSet {
  /** The names of the pieces already owned. */
  have: string[];
  /** The pieces still to get, each with its own money price. */
  missing: { slug: string; name: string; money: PricePoint | null }[];
}

/**
 * The two ways to buy one cosmetic or one bundle (2026-12-03): outright
 * with money, or with the Embers earned trading. Embers are never sold,
 * so there is no "get more" link: when the balance is short, the Embers
 * button sits disabled with NOT_ENOUGH under it and money is the way.
 *
 * Money goes to Stripe's hosted checkout; Stripe comes back to
 * /shop?bought=1&item=… (or &bundle=…) and the webhook hands it over.
 * A part-owned set (`rest`) shows "Get the rest" in place of its money
 * button: one checkout per missing piece, at that piece's own price.
 */
export function BuyButtons({
  target,
  money,
  price,
  balance,
  pending,
  onEmbers,
  rest,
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
  /** A part-owned set: "Get the rest" in place of the set's money button. */
  rest?: RestOfSet | null;
}) {
  const [checkingOut, startCheckout] = useTransition();
  /* Which money button is off to Stripe: the target's, or a piece's. */
  const [going, setGoing] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const short = balance < price;
  const busy = pending || checkingOut;
  const pieces = (rest?.missing ?? []).flatMap((piece) =>
    piece.money ? [{ ...piece, money: piece.money }] : [],
  );
  const wholeMoney = rest ? null : money;

  const buyWithMoney = (what: { slug: string } | { bundle: string }) =>
    startCheckout(async () => {
      setMessage(null);
      setGoing("slug" in what ? what.slug : what.bundle);
      const result = await safeAction(() => startCosmeticCheckoutAction(what), {
        ok: false as const,
        message: TRY_AGAIN,
      });
      if (result.ok) {
        window.location.assign(result.url);
        return;
      }
      setGoing(null);
      setMessage(result.message);
    });

  return (
    <div className="flex min-w-0 flex-1 flex-col gap-2">
      {rest && pieces.length > 0 && (
        <div className="flex flex-col gap-2">
          <p className="text-sm font-semibold text-text-primary">{GET_THE_REST}</p>
          <p className="text-xs text-text-muted">{alreadyHaveLine(rest.have)}</p>
          {pieces.map((piece) => (
            <Button
              key={piece.slug}
              type="button"
              variant="secondary"
              disabled={busy}
              onClick={() => buyWithMoney({ slug: piece.slug })}
            >
              {checkingOut && going === piece.slug && (
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              )}
              {restPieceLabel(piece.name, piece.money.label)}
            </Button>
          ))}
          <p className="self-center text-xs font-semibold text-text-muted">{OR}</p>
        </div>
      )}
      <div className="flex flex-col gap-2 sm:flex-row">
        {wholeMoney && (
          <Button
            type="button"
            className="flex-1"
            disabled={busy}
            onClick={() => buyWithMoney(target)}
          >
            {checkingOut && (
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            )}
            {buyMoneyLabel(wholeMoney.label)}
          </Button>
        )}
        <Button
          type="button"
          variant={wholeMoney ? "secondary" : "primary"}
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
