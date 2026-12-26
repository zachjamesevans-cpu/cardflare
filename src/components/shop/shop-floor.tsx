"use client";

import { useMemo, useState } from "react";
import { ChevronRight, Gift } from "lucide-react";

import { WornSceneLayer } from "@/components/players/worn";
import { Select } from "@/components/ui/controls";
import type { ShopBundle, ShopDrop, ShopGift, ShopItem } from "@/lib/shop/shop";
import { markGiftsSeenAction, setWishedAction } from "@/lib/shop/shop-actions";
import {
  ALL,
  featuredSlugs,
  FIND_YOUR_STYLE,
  GET_THE_REST,
  giftedLine,
  KIND_LABEL,
  NOTHING_HERE,
  OWNED,
  SETS,
  restOfSet,
  showsNew,
  SHOP_KINDS,
  SORT_LABEL,
  sortItems,
  type ShopKind,
  type ShopSort,
} from "@/lib/shop/shop-rules";
import { BundleSheet } from "./bundle-sheet";
import { Countdown } from "./countdown";
import { ItemSheet } from "./item-sheet";
import { ItemTile } from "./item-tile";
import { LookPreview } from "./look-preview";
import { Price } from "./price";
import { useShopSeen } from "./shop-seen";
import { bare, onlyThese, type ArtMap, type Look, type ShopOwner } from "./types";
import { FilterChip } from "@/components/ui/filter-chip";

type Open =
  | { type: "item"; slug: string; gift: boolean; fromGift?: ShopGift }
  | { type: "bundle"; slug: string }
  | null;

/**
 * The Shop tab, Discord's floor for cosmetics: one quiet row when
 * somebody sent you something, the featured drop with its bundles and
 * pieces in a row of big tiles, then "Find your style", everything on
 * sale with a sort and a chip per kind. Every tile opens a sheet that
 * tries it on you.
 *
 * Decluttered 2026-12-25 (the design audit, founder-approved), the
 * app's same changes in mobile/src/screens/shop.tsx: the gift banner
 * (note, Wear, close) is a row that opens the gift's own preview; the
 * drop says its name and how long is left, no kicker and no tagline;
 * a price reads "450 Embers or $9.99"; Find your style lost its
 * explainer and the Shuffle button.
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
  const [sort, setSort] = useState<ShopSort>("for-you");
  const [kind, setKind] = useState<ShopKind | null>(initialKind);
  const [open, setOpenState] = useState<Open>(null);
  /* Opening a piece is seeing it: its tile stops saying NEW (showsNew). */
  const { seen, markSeen } = useShopSeen();
  const setOpen = (next: Open) => {
    if (next?.type === "item") markSeen(next.slug);
    setOpenState(next);
  };
  /* The hearts, ahead of the server: tapped now, saved behind. */
  const [wishes, setWishes] = useState<Record<string, boolean>>({});
  /* Gifts opened on this visit; the server has them as seen behind. */
  const [viewed, setViewed] = useState<string[]>([]);

  const bySlug = useMemo(
    () => new Map(items.map((item) => [item.slug, item])),
    [items],
  );
  /* What you own, for a gift's preview: a gift is in the locker. */
  const ownedBySlug = useMemo(
    () => new Map(locker.map((item) => [item.slug, item])),
    [locker],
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
    );
  }, [items, kind, sort, wishes]);

  const kindsPresent = SHOP_KINDS.filter((entry) =>
    items.some((item) => item.kind === entry),
  );

  /* What the drop above already shows: never tagged NEW below it. */
  const featured = featuredSlugs(drop, bundles);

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

  /* The newest gift not yet opened, one row at a time. A gift whose
     cosmetic cannot be drawn here has no preview to open, so no row. */
  const gift =
    gifts.find(
      (entry) =>
        !viewed.includes(entry.id) &&
        (ownedBySlug.has(entry.slug) || bySlug.has(entry.slug)),
    ) ?? null;

  /* The row opens the gift's preview, and opening it is seeing it: gone
     from the top for good, kept among what you own. A dropped save
     brings the row back next visit, which is right. */
  const openGift = (entry: ShopGift) => {
    setViewed((now) => [...now, entry.id]);
    setOpen({ type: "item", slug: entry.slug, gift: false, fromGift: entry });
    markGiftsSeenAction(entry.id).catch(() => undefined);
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
              <Price price={bundle.price} money={bundle.money} className="text-sm" />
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

  const openItem =
    open?.type === "item"
      ? (ownedBySlug.get(open.slug) ?? bySlug.get(open.slug) ?? null)
      : null;
  const openGiftShown = open?.type === "item" ? (open.fromGift ?? null) : null;
  const openBundle =
    open?.type === "bundle"
      ? (bundles.find((bundle) => bundle.slug === open.slug) ?? null)
      : null;

  return (
    <div className="flex flex-col gap-8">
      {/* Somebody sent you something: one quiet row, the whole row the
          tap. Its note and Wear are in the preview it opens. */}
      {gift && (
        <button
          type="button"
          onClick={() => openGift(gift)}
          className="-mb-4 flex w-full cursor-pointer items-center gap-3 rounded-[var(--radius-control)] px-1 py-2 text-left transition-colors hover:bg-elevated"
        >
          <Gift className="size-5 shrink-0 text-text-secondary" aria-hidden="true" />
          <span className="min-w-0 flex-1 truncate font-semibold text-text-primary">
            {giftedLine(gift.fromName, gift.name)}
          </span>
          <ChevronRight
            className="size-4 shrink-0 text-text-muted"
            aria-hidden="true"
          />
        </button>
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
            {/* The name and how long is left: no kicker, no tagline. */}
            <div className="relative flex flex-wrap items-end justify-between gap-3">
              <h2
                id="shop-drop"
                className="text-3xl font-extrabold tracking-tight text-text-primary sm:text-4xl"
              >
                {drop.name}
              </h2>
              <Countdown endsAt={drop.endsAt} />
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
        {/* The heading and one sort. No explainer, no Shuffle. */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="shop-style" className="text-xl font-bold text-text-primary">
            {FIND_YOUR_STYLE}
          </h2>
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
        </div>

        <div
          role="group"
          aria-label="Kinds"
          className="flex [scrollbar-width:none] gap-2 overflow-x-auto pb-1"
        >
          {[null, ...kindsPresent].map((entry) => {
            const on = entry === kind;
            return (
              <FilterChip
                key={entry ?? "all"}
                selected={on}
                onClick={() => setKind(entry)}
              >
                {entry ? KIND_LABEL[entry] : ALL}
              </FilterChip>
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
                  fresh={showsNew(item, featured, seen)}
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
        gift={openGiftShown}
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
