"use client";

import { useActionState } from "react";
import { Check } from "lucide-react";

import { Card } from "@/components/ui/card";
import { setShopSetStoreAction } from "@/lib/admin/release-actions";
import { CATALOG_IDLE, type CatalogState } from "@/lib/admin/catalog-schema";
import type { ShopSetEntry } from "@/lib/admin/shop-sets";
import { ReleaseBadge, StoreForm } from "./release-control";

/**
 * The shop's sets (shop_bundles), every one of them, with what each
 * holds and what it costs, and the two things the founder decides:
 * Live or Draft, and when it opens (2026-12-16).
 *
 * A set sells only while every piece of it is on sale too (shopFront),
 * so a piece that is still a draft, off shop or scheduled later is
 * named here: otherwise a live set that is not in the shop reads as a
 * bug.
 */
export function ShopSetsPanel({
  sets,
  pieces,
  now,
}: {
  sets: ShopSetEntry[];
  /** Each cosmetic slug's name and whether it is on sale right now. */
  pieces: Record<string, { name: string; onSale: boolean }>;
  now: number;
}) {
  /* Hidden, on sale now, or on sale from a moment; on sale opens any
     hidden pieces with it (setShopSetStore). */
  const [said, store] = useActionState<CatalogState, FormData>(
    setShopSetStoreAction,
    CATALOG_IDLE,
  );

  return (
    <Card className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h2 className="font-semibold text-text-primary">Sets</h2>
        <p className="text-sm text-text-secondary">
          The sets the shop sells whole. A live set opens at its release time, and only
          while every piece in it is on sale.
        </p>
      </div>

      {said.status !== "idle" && (
        <p
          role="status"
          className={`flex items-center gap-1.5 text-sm ${
            said.status === "error" ? "text-danger" : "text-text-secondary"
          }`}
        >
          {said.status === "done" && (
            <Check className="size-3.5 text-accent" aria-hidden="true" />
          )}
          {said.message}
        </p>
      )}

      {sets.length === 0 ? (
        <p className="text-sm text-text-muted">No sets yet.</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {sets.map((set) => {
            const waiting = set.items.filter((slug) => !pieces[slug]?.onSale);
            return (
              <li
                key={set.slug}
                className="flex flex-col gap-3 rounded-[var(--radius-control)] border border-border bg-elevated p-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex min-w-0 flex-col">
                    <span className="font-semibold text-text-primary">{set.name}</span>
                    <span className="text-xs text-text-muted">{set.slug}</span>
                    {set.tagline && (
                      <span className="text-xs text-text-secondary">{set.tagline}</span>
                    )}
                  </div>
                  <ReleaseBadge
                    status={set.status}
                    releaseAt={set.releaseAt}
                    now={now}
                  />
                </div>

                <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
                  <dt className="text-text-muted">Pieces</dt>
                  <dd className="text-text-secondary">
                    {set.items.length === 0
                      ? "None"
                      : set.items.map((slug) => pieces[slug]?.name ?? slug).join(", ")}
                  </dd>
                  <dt className="text-text-muted">Embers</dt>
                  <dd className="text-text-secondary tabular-nums">
                    {set.priceEmbers.toLocaleString("en-US")}
                  </dd>
                  <dt className="text-text-muted">Money</dt>
                  <dd className="text-text-secondary tabular-nums">
                    {set.priceCents === null
                      ? "Embers only"
                      : `$${(set.priceCents / 100).toFixed(2)}`}
                  </dd>
                  <dt className="text-text-muted">Apple product</dt>
                  <dd className="break-all text-text-secondary">
                    {set.appleProductId ?? "None, so Embers only on both platforms"}
                  </dd>
                </dl>

                {waiting.length > 0 && (
                  <p className="text-xs text-text-muted">
                    Waiting on pieces not on sale yet:{" "}
                    {waiting.map((slug) => pieces[slug]?.name ?? slug).join(", ")}.
                  </p>
                )}

                <StoreForm
                  slug={set.slug}
                  name={set.name}
                  status={set.status}
                  releaseAt={set.releaseAt}
                  now={now}
                  action={store}
                  note={
                    waiting.length > 0
                      ? "Saving opens its hidden pieces at the same time."
                      : undefined
                  }
                />
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}
