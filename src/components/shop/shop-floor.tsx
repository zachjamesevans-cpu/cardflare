"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Gift, Info, Shuffle, X } from "lucide-react";

import { WornSceneLayer } from "@/components/players/worn";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/controls";
import { cn } from "@/lib/cn";
import type { ShopBundle, ShopDrop, ShopGift, ShopItem } from "@/lib/shop/shop";
import {
  markGiftsSeenAction,
  setWishedAction,
  wearShopItemAction,
} from "@/lib/shop/shop-actions";
import {
  ALL,
  DISMISS,
  FIND_YOUR_STYLE,
  FIND_YOUR_STYLE_INFO,
  GET_THE_REST,
  giftedLine,
  KIND_LABEL,
  NOTHING_HERE,
  OWNED,
  SETS,
  restOfSet,
  SHOP_KINDS,
  SHUFFLE,
  SORT_LABEL,
  sortItems,
  TRY_AGAIN,
  WEAR,
  type ShopKind,
  type ShopSort,
} from "@/lib/shop/shop-rules";
import { safeAction } from "@/lib/safe-action";
import { BundleSheet } from "./bundle-sheet";
import { Countdown } from "./countdown";
import { ItemSheet } from "./item-sheet";
import { ItemTile } from "./item-tile";
import { LookPreview } from "./look-preview";
import { Price } from "./price";
import { bare, onlyThese, type ArtMap, type Look, type ShopOwner } from "./types";

type Open =
  | { type: "item"; slug: string; gift: boolean }
  | { type: "bundle"; slug: string }
  | null;

/**
 * The Shop tab, Discord's floor for cosmetics: a gift banner when
 * somebody sent you something, the featured drop with its bundles and
 * pieces in a row of big tiles, then "Find your style", everything on
 * sale with a sort, a shuffle and a chip per kind. Every tile opens a
 * sheet that tries it on you.
 */
export function ShopFloor({
  items,
  bundles,
  drop,
  gifts,
  locker,
  look,
  art,
  owner,
  balance,
  canGift = false,
  initialKind,
}: {
  items: ShopItem[];
  bundles: ShopBundle[];
  drop: ShopDrop | null;
  gifts: ShopGift[];
  locker: ShopItem[];
  look: Look;
  art: ArtMap;
  owner: ShopOwner;
  /** The spendable balance, for the sheets' Embers button. */
  balance: number;
  /** May send a gift (shop.ts, canGift); off, Gift says why. */
  canGift?: boolean;
  initialKind: ShopKind | null;
}) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [sort, setSort] = useState<ShopSort>("for-you");
  const [seed, setSeed] = useState(0);
  const [kind, setKind] = useState<ShopKind | null>(initialKind);
  const [open, setOpen] = useState<Open>(null);
  const [infoOpen, setInfoOpen] = useState(false);
  /* The hearts, ahead of the server: tapped now, saved behind. */
  const [wishes, setWishes] = useState<Record<string, boolean>>({});
  const [giftsShown, setGiftsShown] = useState(gifts.length > 0);
  const [giftFailed, setGiftFailed] = useState(false);

  const bySlug = useMemo(
    () => new Map(items.map((item) => [item.slug, item])),
    [items],
  );
  const isWished = (item: ShopItem) => wishes[item.slug] ?? item.wished;

  const wish = (slug: string, wished: boolean) => {
    setWishes((now) => ({ ...now, [slug]: wished }));
    void setWishedAction(slug, wished)
      .then((saved) => {
        if (saved !== wished) setWishes((now) => ({ ...now, [slug]: saved }));
      })
      .catch(() => setWishes((now) => ({ ...now, [slug]: !wished })));
  };

  const shown = useMemo(() => {
    const kept = kind ? items.filter((item) => item.kind === kind) : items;
    return sortItems(
      kept.map((item) => ({ ...item, wished: wishes[item.slug] ?? item.wished })),
      sort,
      seed,
    );
  }, [items, kind, sort, seed, wishes]);

  const kindsPresent = SHOP_KINDS.filter((entry) =>
    items.some((item) => item.kind === entry),
  );

  const dropBundles = drop
    ? drop.bundles.flatMap((slug) => bundles.filter((bundle) => bundle.slug === slug))
    : [];
  const dropItems = drop
    ? drop.items.flatMap((slug) => {
        const item = bySlug.get(slug);
        return item ? [item] : [];
      })
    : [];
  /* The drop's own scene, if it has one, plays behind its heading. */
  const dropScene =
    [...dropBundles.flatMap((bundle) => bundle.items), ...(drop?.items ?? [])]
      .map((slug) => bySlug.get(slug))
      .find((item) => item?.kind === "scene") ?? null;

  const itemsOf = (bundle: ShopBundle) =>
    bundle.items.flatMap((slug) => {
      const item = bySlug.get(slug);
      return item ? [item] : [];
    });
  const piecesOf = (bundle: ShopBundle) =>
    itemsOf(bundle).map((item) => ({ kind: item.kind, slug: item.slug }));

  const dismissGifts = () => {
    setGiftsShown(false);
    /* Dropped: the note comes back on the next visit, which is right. */
    markGiftsSeenAction().catch(() => undefined);
  };

  const wearGift = (gift: ShopGift) => {
    const item =
      locker.find((entry) => entry.slug === gift.slug) ?? bySlug.get(gift.slug);
    if (!item) return;
    startTransition(async () => {
      /* Not worn: the gift stays on screen, with its button, to press again. */
      const worn = await safeAction(
        () => wearShopItemAction(item.kind, item.slug),
        false,
      );
      if (!worn) {
        setGiftFailed(true);
        return;
      }
      setGiftFailed(false);
      await safeAction(() => markGiftsSeenAction(), undefined);
      setGiftsShown(false);
      router.refresh();
    });
  };

  /* One set's tile, in the drop and in Sets alike. */
  const setTile = (bundle: ShopBundle) => (
    <li key={bundle.slug} className="shrink-0 snap-start">
      <button
        type="button"
        onClick={() => setOpen({ type: "bundle", slug: bundle.slug })}
        className="group flex w-72 cursor-pointer flex-col overflow-hidden rounded-[var(--radius-card)] border border-gold/45 bg-surface text-left shadow-[0_0_32px_-12px_var(--color-gold)] transition-colors hover:border-gold/70 sm:w-80"
      >
        <LookPreview
          owner={bare(owner)}
          look={onlyThese(piecesOf(bundle))}
          art={art}
          compact
          className="h-44 rounded-none border-0 border-b border-border"
        />
        <span className="flex flex-col gap-1 px-3 py-2.5">
          <span className="flex items-center gap-2">
            <span className="truncate font-semibold text-text-primary">
              {bundle.name}
            </span>
          </span>
          {bundle.owned ? (
            <span className="text-xs font-semibold text-text-secondary">{OWNED}</span>
          ) : (
            <span className="flex flex-wrap items-center gap-x-2">
              <Price
                price={bundle.price}
                fullPrice={bundle.fullPrice}
                money={bundle.money}
                className="text-sm"
              />
              {/* Owned in part: no set price in money, the
                  rest piece by piece (restOfSet). */}
              {restOfSet(itemsOf(bundle)) && (
                <span className="text-xs font-semibold text-text-secondary">
                  {GET_THE_REST}
                </span>
              )}
            </span>
          )}
        </span>
      </button>
    </li>
  );
  /* Every set on sale outside the drop (2026-12-16): never hidden for
     want of a drop, and where a set released later lands. The app's
     twin is SetsRow in mobile/src/screens/shop.tsx. */
  const otherSets = bundles.filter((bundle) => !drop?.bundles.includes(bundle.slug));

  const openItem = open?.type === "item" ? (bySlug.get(open.slug) ?? null) : null;
  const openBundle =
    open?.type === "bundle"
      ? (bundles.find((bundle) => bundle.slug === open.slug) ?? null)
      : null;

  return (
    <div className="flex flex-col gap-8">
      {/* Somebody sent you something. */}
      {giftsShown && gifts.length > 0 && (
        <section
          aria-label="Gifts"
          className="relative flex flex-col gap-3 rounded-[var(--radius-card)] border border-accent/40 bg-accent/10 p-4 pr-12"
        >
          <button
            type="button"
            onClick={dismissGifts}
            aria-label={DISMISS}
            className="absolute top-3 right-3 grid size-8 cursor-pointer place-items-center rounded-full text-text-secondary hover:bg-elevated hover:text-text-primary"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
          {gifts.map((gift) => (
            <div key={gift.id} className="flex flex-wrap items-center gap-3">
              <Gift className="size-5 shrink-0 text-accent" aria-hidden="true" />
              <div className="flex min-w-0 flex-1 flex-col">
                <p className="font-semibold text-text-primary">
                  {giftedLine(gift.fromName, gift.name)}
                </p>
                {gift.note && (
                  <p className="text-sm text-text-secondary">“{gift.note}”</p>
                )}
              </div>
              <Button type="button" size="sm" onClick={() => wearGift(gift)}>
                {WEAR}
              </Button>
            </div>
          ))}
          {giftFailed && (
            <p role="alert" className="text-sm font-semibold text-warning">
              {TRY_AGAIN}
            </p>
          )}
        </section>
      )}

      {/* The featured drop. */}
      {drop && (dropBundles.length > 0 || dropItems.length > 0) && (
        <section aria-labelledby="shop-drop" className="flex flex-col gap-4">
          <div className="relative isolate overflow-hidden rounded-[var(--radius-panel)] border border-border bg-surface px-5 py-6">
            {dropScene && (
              <WornSceneLayer
                worn={{ scene: dropScene.slug }}
                rive={{ scene: art[dropScene.slug] ?? null }}
              />
            )}
            <div className="relative flex flex-col items-start gap-2">
              <Countdown endsAt={drop.endsAt} />
              <h2
                id="shop-drop"
                className="text-3xl font-extrabold tracking-tight text-text-primary sm:text-4xl"
              >
                {drop.name}
              </h2>
              {drop.tagline && (
                <p className="max-w-md text-sm text-text-secondary">{drop.tagline}</p>
              )}
            </div>
          </div>

          <ul className="flex snap-x [scrollbar-width:thin] gap-3 overflow-x-auto pb-2">
            {dropBundles.map(setTile)}
            {dropItems.map((item) => (
              <li key={item.slug} className="shrink-0 snap-start">
                <ItemTile
                  item={item}
                  art={art}
                  wished={isWished(item)}
                  worn={look[item.kind] === item.slug}
                  large
                  onOpen={() => setOpen({ type: "item", slug: item.slug, gift: false })}
                  onGift={() => setOpen({ type: "item", slug: item.slug, gift: true })}
                  onWish={(wished) => wish(item.slug, wished)}
                />
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Find your style. */}
      <section aria-labelledby="shop-style" className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <h2 id="shop-style" className="text-xl font-bold text-text-primary">
              {FIND_YOUR_STYLE}
            </h2>
            <button
              type="button"
              aria-expanded={infoOpen}
              aria-label={`About ${FIND_YOUR_STYLE}`}
              onClick={() => setInfoOpen((now) => !now)}
              className="grid size-7 cursor-pointer place-items-center rounded-full text-text-muted hover:bg-elevated hover:text-text-primary"
            >
              <Info className="size-4" aria-hidden="true" />
            </button>
          </div>
          <div className="flex items-center gap-2">
            <Select
              aria-label="Sort"
              value={sort}
              onChange={(event) => setSort(event.target.value as ShopSort)}
              className="h-9 py-0 text-sm"
            >
              {(Object.keys(SORT_LABEL) as ShopSort[]).map((key) => (
                <option key={key} value={key}>
                  {SORT_LABEL[key]}
                </option>
              ))}
            </Select>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => {
                setSort("for-you");
                setSeed((now) => now + 1);
              }}
            >
              <Shuffle className="size-4" aria-hidden="true" />
              {SHUFFLE}
            </Button>
          </div>
        </div>
        {infoOpen && (
          <p className="text-sm text-text-secondary">{FIND_YOUR_STYLE_INFO}</p>
        )}

        <div
          role="group"
          aria-label="Kinds"
          className="flex [scrollbar-width:none] gap-2 overflow-x-auto pb-1"
        >
          {[null, ...kindsPresent].map((entry) => {
            const on = entry === kind;
            return (
              <button
                key={entry ?? "all"}
                type="button"
                aria-pressed={on}
                onClick={() => setKind(entry)}
                className={cn(
                  "shrink-0 cursor-pointer rounded-full border px-3.5 py-1.5 text-sm font-semibold transition-colors",
                  on
                    ? "border-accent bg-accent/10 text-accent"
                    : "border-border bg-elevated text-text-secondary hover:text-text-primary",
                )}
              >
                {entry ? KIND_LABEL[entry] : ALL}
              </button>
            );
          })}
        </div>

        {shown.length === 0 ? (
          <p className="text-sm text-text-muted">{NOTHING_HERE}</p>
        ) : (
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {shown.map((item) => (
              <li key={item.slug}>
                <ItemTile
                  item={item}
                  art={art}
                  wished={item.wished}
                  worn={look[item.kind] === item.slug}
                  onOpen={() => setOpen({ type: "item", slug: item.slug, gift: false })}
                  onGift={() => setOpen({ type: "item", slug: item.slug, gift: true })}
                  onWish={(wished) => wish(item.slug, wished)}
                />
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Sets on sale outside the drop. */}
      {otherSets.length > 0 && (
        <section aria-labelledby="shop-sets" className="flex flex-col gap-4">
          <h2 id="shop-sets" className="text-xl font-bold text-text-primary">
            {SETS}
          </h2>
          <ul className="flex snap-x [scrollbar-width:thin] gap-3 overflow-x-auto pb-2">
            {otherSets.map(setTile)}
          </ul>
        </section>
      )}

      <ItemSheet
        item={openItem}
        owner={owner}
        look={look}
        art={art}
        wished={openItem ? isWished(openItem) : false}
        balance={balance}
        onWish={wish}
        canGift={canGift}
        startWithGift={open?.type === "item" && open.gift}
        onClose={() => setOpen(null)}
      />
      <BundleSheet
        bundle={openBundle}
        items={bySlug}
        owner={owner}
        art={art}
        balance={balance}
        onClose={() => setOpen(null)}
      />
    </div>
  );
}
