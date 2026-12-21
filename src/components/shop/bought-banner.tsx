"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Clock, Loader2, RefreshCw } from "lucide-react";

import { Button } from "@/components/ui/button";
import { wearBundleAction, wearShopItemAction } from "@/lib/shop/shop-actions";
import {
  boughtLine,
  onItsWayLine,
  REFRESH,
  TRY_AGAIN,
  WEAR,
  WEAR_SET,
  WEARING,
  type ShopKind,
} from "@/lib/shop/shop-rules";
import { safeAction } from "@/lib/safe-action";

/** What Stripe sent the buyer back for: one cosmetic or one bundle. */
export type Bought =
  | { type: "item"; name: string; owned: boolean; kind: ShopKind; slug: string }
  | { type: "bundle"; name: string; owned: boolean; slug: string };

/**
 * Back from Stripe (/shop?bought=1&item=… or &bundle=…): "<name> is
 * yours. Wear it now?" with a Wear button. The webhook can land a few
 * seconds after the buyer does, so until it has, the line says it is on
 * its way and offers a refresh instead.
 */
export function BoughtBanner({ bought }: { bought: Bought }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [worn, setWorn] = useState(false);
  const [failed, setFailed] = useState(false);

  const wear = () =>
    startTransition(async () => {
      setFailed(false);
      const done = await safeAction(
        () =>
          bought.type === "item"
            ? wearShopItemAction(bought.kind, bought.slug)
            : wearBundleAction(bought.slug),
        false,
      );
      if (done) setWorn(true);
      else setFailed(true);
      router.refresh();
    });

  if (!bought.owned) {
    return (
      <div
        role="status"
        className="flex flex-wrap items-center gap-3 rounded-[var(--radius-control)] border border-border bg-elevated px-3 py-2"
      >
        <Clock className="size-4 shrink-0 text-accent" aria-hidden="true" />
        <p className="min-w-0 flex-1 text-sm font-semibold text-text-primary">
          {onItsWayLine(bought.name)}
        </p>
        <Button
          type="button"
          size="sm"
          variant="secondary"
          disabled={pending}
          onClick={() => startTransition(() => router.refresh())}
        >
          {pending ? (
            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
          ) : (
            <RefreshCw className="size-4" aria-hidden="true" />
          )}
          {REFRESH}
        </Button>
      </div>
    );
  }

  return (
    <div
      role="status"
      className="flex flex-wrap items-center gap-3 rounded-[var(--radius-control)] border border-success/40 bg-success/10 px-3 py-2"
    >
      <CheckCircle2 className="size-4 shrink-0 text-success" aria-hidden="true" />
      <p className="min-w-0 flex-1 text-sm font-semibold text-success">
        {failed ? TRY_AGAIN : boughtLine(bought.name)}
      </p>
      {worn ? (
        <span className="text-sm font-semibold text-text-secondary">{WEARING}</span>
      ) : (
        <Button type="button" size="sm" disabled={pending} onClick={wear}>
          {pending && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
          {bought.type === "item" ? WEAR : WEAR_SET}
        </Button>
      )}
    </div>
  );
}
