"use client";

import { useOptimistic, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Ban, Check, ChevronRight, Shirt } from "lucide-react";

import { CosmeticArt } from "@/components/players/cosmetic-art";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import type { ShopBundle, ShopItem } from "@/lib/shop/shop";
import { wearBundleAction, wearShopItemAction } from "@/lib/shop/shop-actions";
import {
  FIND_ONE,
  KIND_LABEL,
  LOCKER_INTRO,
  NONE,
  SHOP_KINDS,
  TRY_AGAIN,
  WEAR_SET,
  type ShopKind,
} from "@/lib/shop/shop-rules";
import { LookPreview } from "./look-preview";
import { wearing, type ArtMap, type Look, type ShopOwner } from "./types";

type Change =
  { kind: ShopKind; slug: string | null } | { set: { kind: ShopKind; slug: string }[] };

/**
 * The Locker: how cosmetics are put on, rebuilt (2026-12-03).
 *
 * You, live, pinned at the top - picture, name and a showcase card on
 * the scene - and under it one row per kind of everything you own,
 * with None first. A tap wears it at once (no Done to forget): the
 * preview changes on the tap, the save goes behind it, and a save that
 * fails puts the old piece back.
 */
export function Locker({
  locker,
  bundles,
  look,
  art,
  owner,
}: {
  locker: ShopItem[];
  bundles: ShopBundle[];
  look: Look;
  art: ArtMap;
  owner: ShopOwner;
}) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [failed, setFailed] = useState(false);
  const [shown, change] = useOptimistic(look, (now: Look, next: Change): Look =>
    "set" in next ? wearing(now, next.set) : { ...now, [next.kind]: next.slug },
  );

  const wear = (kind: ShopKind, slug: string | null) =>
    startTransition(async () => {
      setFailed(false);
      change({ kind, slug });
      const done = await wearShopItemAction(kind, slug);
      if (!done) setFailed(true);
      router.refresh();
    });

  const owns = new Set(locker.map((item) => item.slug));
  const kindOf = new Map(locker.map((item) => [item.slug, item.kind]));
  const sets = bundles.filter((bundle) => bundle.owned);

  const wearSet = (bundle: ShopBundle) =>
    startTransition(async () => {
      setFailed(false);
      change({
        set: bundle.items.flatMap((slug) => {
          const kind = kindOf.get(slug);
          return kind && owns.has(slug) ? [{ kind, slug }] : [];
        }),
      });
      const done = await wearBundleAction(bundle.slug);
      if (!done) setFailed(true);
      router.refresh();
    });

  return (
    <div className="flex flex-col gap-6">
      {/* You, as everyone sees you, on every tap. */}
      <div className="sticky top-2 z-10 flex flex-col gap-2 rounded-[var(--radius-card)] bg-canvas/85 pb-2 backdrop-blur">
        <LookPreview owner={owner} look={shown} art={art} />
        <p className="px-1 text-xs text-text-muted">{LOCKER_INTRO}</p>
        {failed && (
          <p role="alert" className="px-1 text-sm font-semibold text-warning">
            {TRY_AGAIN}
          </p>
        )}
      </div>

      {sets.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {sets.map((bundle) => (
            <li key={bundle.slug}>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => wearSet(bundle)}
              >
                <Shirt className="size-4 text-accent" aria-hidden="true" />
                {WEAR_SET}: {bundle.name}
              </Button>
            </li>
          ))}
        </ul>
      )}

      {SHOP_KINDS.map((kind) => {
        const owned = locker.filter((item) => item.kind === kind);
        const current = shown[kind] ?? null;
        return (
          <section
            key={kind}
            aria-labelledby={`locker-${kind}`}
            className="flex flex-col gap-2"
          >
            <h2 id={`locker-${kind}`} className="text-sm font-bold text-text-primary">
              {KIND_LABEL[kind]}
            </h2>
            {owned.length === 0 ? (
              <Link
                href={`/shop?kind=${kind}`}
                className="flex items-center gap-2 rounded-[var(--radius-control)] border border-dashed border-border px-3 py-3 text-sm text-text-secondary hover:border-border-strong hover:text-text-primary"
              >
                <span className="flex-1">{FIND_ONE}</span>
                <ChevronRight className="size-4" aria-hidden="true" />
              </Link>
            ) : (
              <ul className="flex [scrollbar-width:thin] gap-2 overflow-x-auto pb-1">
                <li className="shrink-0">
                  <Slot
                    label={NONE}
                    on={current === null}
                    onClick={() => wear(kind, null)}
                  >
                    <Ban className="size-7 text-text-muted" aria-hidden="true" />
                  </Slot>
                </li>
                {owned.map((item) => {
                  const on = current === item.slug;
                  return (
                    <li key={item.slug} className="shrink-0">
                      <Slot
                        label={item.name}
                        on={on}
                        onClick={() => wear(kind, on ? null : item.slug)}
                      >
                        <CosmeticArt
                          kind={kind}
                          slug={item.slug}
                          art={art[item.slug] ?? null}
                          className={
                            kind === "scene" || kind === "background"
                              ? "w-full"
                              : "origin-center scale-75"
                          }
                        />
                      </Slot>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );
}

function Slot({
  label,
  on,
  onClick,
  children,
}: {
  label: string;
  on: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cn(
        "flex w-28 cursor-pointer flex-col items-center gap-1.5 rounded-[var(--radius-control)] p-2 text-center transition-colors",
        on
          ? "border-2 border-accent bg-accent/10"
          : "border border-border bg-elevated hover:border-border-strong",
      )}
    >
      <span className="grid h-20 w-full place-items-center overflow-hidden">
        {children}
      </span>
      <span
        className={cn(
          "line-clamp-1 text-xs",
          on ? "font-bold text-text-primary" : "font-medium text-text-secondary",
        )}
      >
        {label}
        {on && <Check className="ml-1 inline size-3 text-accent" aria-hidden="true" />}
      </span>
    </button>
  );
}
