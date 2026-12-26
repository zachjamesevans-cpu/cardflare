"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Loader2 } from "lucide-react";

import { CosmeticArt } from "@/components/players/cosmetic-art";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { cn } from "@/lib/cn";
import type { ShopBundle, ShopItem } from "@/lib/shop/shop";
import { buyShopBundleAction, wearBundleAction } from "@/lib/shop/shop-actions";
import {
  boughtLine,
  IN_THIS_SET,
  KIND_SINGULAR,
  NOT_ENOUGH,
  NOT_FOR_SALE,
  OWNED,
  PREVIEW_NOTE,
  restOfSet,
  setSavingLine,
  TRY_AGAIN,
  TRY_IT_ON,
  WEAR_SET,
} from "@/lib/shop/shop-rules";
import { safeAction } from "@/lib/safe-action";
import { BuyButtons } from "./buy-buttons";
import { CosmeticZoom } from "@/components/players/cosmetic-zoom";
import { LookPreview, ZoomedLook } from "./look-preview";
import { Price } from "./price";
import { bare, onlyThese, type ArtMap, type ShopOwner } from "./types";

/**
 * A bundle, up close: its pieces tried on the viewer together and
 * nothing else they wear (onlyThese), the
 * price of only what is left to own, Buy (money or Embers, BuyButtons),
 * then "Wear the set".
 */
export function BundleSheet({
  bundle,
  items,
  owner,
  art,
  balance,
  onClose,
}: {
  bundle: ShopBundle | null;
  items: Map<string, ShopItem>;
  owner: ShopOwner;
  art: ArtMap;
  /** The spendable balance, to say when Embers will not cover it. */
  balance: number;
  onClose: () => void;
}) {
  return (
    <Sheet
      open={bundle !== null}
      onClose={onClose}
      title={bundle?.name ?? ""}
      className="w-[min(96vw,32rem)]"
    >
      {bundle && (
        <BundleBody
          key={bundle.slug}
          bundle={bundle}
          items={items}
          owner={owner}
          art={art}
          balance={balance}
        />
      )}
    </Sheet>
  );
}

function BundleBody({
  bundle,
  items,
  owner,
  art,
  balance,
}: {
  bundle: ShopBundle;
  items: Map<string, ShopItem>;
  owner: ShopOwner;
  art: ArtMap;
  balance: number;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [ownedNow, setOwnedNow] = useState(bundle.owned);
  const [note, setNote] = useState<{ tone: "good" | "bad"; text: string } | null>(null);
  const pieces = bundle.items.flatMap((slug) => {
    const item = items.get(slug);
    return item ? [item] : [];
  });
  const tried = onlyThese(
    pieces.map((piece) => ({ kind: piece.kind, slug: piece.slug })),
  );
  const [zoomed, setZoomed] = useState(false);
  /* Owned in part: "Get the rest", piece by piece (restOfSet). */
  const rest = restOfSet(pieces);

  const buy = () =>
    startTransition(async () => {
      setNote(null);
      const outcome = await safeAction(
        () => buyShopBundleAction(bundle.slug),
        "failed" as const,
      );
      if (outcome === "bought" || outcome === "owned") {
        setOwnedNow(true);
        setNote({ tone: "good", text: boughtLine(bundle.name) });
      } else if (outcome === "too-expensive")
        setNote({ tone: "bad", text: NOT_ENOUGH });
      else if (outcome === "not-for-sale") setNote({ tone: "bad", text: NOT_FOR_SALE });
      else setNote({ tone: "bad", text: TRY_AGAIN });
      router.refresh();
    });

  const wearSet = () =>
    startTransition(async () => {
      setNote(null);
      const done = await safeAction(() => wearBundleAction(bundle.slug), false);
      if (!done) setNote({ tone: "bad", text: TRY_AGAIN });
      router.refresh();
    });

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <p className="text-xs font-semibold tracking-wide text-text-muted uppercase">
          {TRY_IT_ON}
        </p>
        <LookPreview
          owner={bare(owner)}
          look={onlyThese(
            pieces.map((piece) => ({ kind: piece.kind, slug: piece.slug })),
          )}
          art={art}
          onZoom={() => setZoomed(true)}
        />
        <p className="text-xs text-text-muted">{PREVIEW_NOTE}</p>
        <CosmeticZoom
          open={zoomed}
          onClose={() => setZoomed(false)}
          label={bundle.name}
        >
          <ZoomedLook owner={bare(owner)} look={tried} art={art} />
        </CosmeticZoom>
      </div>

      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <h2 className="text-xl font-bold text-text-primary">{bundle.name}</h2>
          {bundle.tagline && (
            <p className="text-sm text-text-secondary">{bundle.tagline}</p>
          )}
        </div>
        {ownedNow ? (
          <span className="shrink-0 text-sm font-semibold text-text-secondary">
            {OWNED}
          </span>
        ) : (
          <Price
            price={bundle.price}
            money={bundle.money}
            className="shrink-0 justify-end text-right text-lg"
          />
        )}
      </div>

      {/* The saving, said with what it is measured against: Embers, over
          buying each piece on its own (setSavingLine). */}
      {!ownedNow && setSavingLine(bundle.price, bundle.fullPrice) && (
        <p className="text-sm font-semibold text-success">
          {setSavingLine(bundle.price, bundle.fullPrice)}
        </p>
      )}

      <div className="flex flex-col gap-2">
        <p className="text-sm font-semibold text-text-primary">{IN_THIS_SET}</p>
        <ul className="grid grid-cols-3 gap-2">
          {pieces.map((piece) => (
            <li
              key={piece.slug}
              className="flex flex-col items-center gap-1.5 overflow-hidden rounded-[var(--radius-control)] border border-border bg-elevated p-2 text-center"
            >
              <span className="grid min-h-16 w-full place-items-center">
                <CosmeticArt
                  kind={piece.kind}
                  slug={piece.slug}
                  art={art[piece.slug] ?? null}
                  className="w-full scale-75"
                />
              </span>
              <span className="line-clamp-1 text-xs font-semibold text-text-primary">
                {piece.name}
              </span>
              <span className="text-[11px] text-text-muted">
                {piece.owned ? (
                  <>
                    <Check className="inline size-3 text-success" aria-hidden="true" />{" "}
                    {OWNED}
                  </>
                ) : (
                  KIND_SINGULAR[piece.kind]
                )}
              </span>
            </li>
          ))}
        </ul>
      </div>

      {note && (
        <p
          role="status"
          className={cn(
            "rounded-[var(--radius-control)] border px-3 py-2 text-sm font-semibold",
            note.tone === "good"
              ? "border-success/40 bg-success/10 text-success"
              : "border-warning/40 bg-warning/10 text-warning",
          )}
        >
          {note.text}
        </p>
      )}

      {ownedNow ? (
        <Button type="button" disabled={pending} onClick={wearSet}>
          {pending && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
          {WEAR_SET}
        </Button>
      ) : (
        <BuyButtons
          target={{ bundle: bundle.slug }}
          money={bundle.money}
          price={bundle.price}
          balance={balance}
          pending={pending}
          onEmbers={buy}
          rest={
            rest && {
              have: rest.have.map((piece) => piece.name),
              missing: rest.missing.map((piece) => ({
                slug: piece.slug,
                name: piece.name,
                money: piece.money,
              })),
            }
          }
        />
      )}
    </div>
  );
}
