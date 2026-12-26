"use client";

import { Gift, Heart } from "lucide-react";

import { CosmeticArt } from "@/components/players/cosmetic-art";
import { cn } from "@/lib/cn";
import type { ShopItem } from "@/lib/shop/shop";
import {
  ADD_WISH,
  buyMoneyLabel,
  embersLabel,
  GIFT,
  KIND_SINGULAR,
  NEW_TAG,
  OWNED,
  REMOVE_WISH,
  WEARING,
} from "@/lib/shop/shop-rules";
import { Price } from "./price";
import { RARITY_EDGE } from "./rarity";
import type { ArtMap } from "./types";

/**
 * One cosmetic on the shop floor, Discord's way: the art big, the name
 * and both prices under it (Embers and, when it has one, money), a
 * heart in the corner, and on hover (or focus) a buy button and a gift button sliding up over the art. A tap anywhere
 * else opens the sheet, where it is tried on.
 *
 * Not a button wrapping buttons: the art is one button, the heart and
 * the hover bar are their own, side by side in the DOM.
 */
export function ItemTile({
  item,
  art,
  wished,
  worn,
  large = false,
  fresh = false,
  onOpen,
  onGift,
  onWish,
}: {
  item: ShopItem;
  art: ArtMap;
  wished: boolean;
  worn: boolean;
  large?: boolean;
  /** Not opened yet and not in the drop above (shop-rules.ts showsNew). */
  fresh?: boolean;
  onOpen: () => void;
  onGift: () => void;
  onWish: (wished: boolean) => void;
}) {
  const wide = item.kind === "scene" || item.kind === "background";

  return (
    <div
      className={cn(
        "group relative flex flex-col overflow-hidden rounded-[var(--radius-card)] border bg-surface transition-colors",
        "focus-within:border-border-strong hover:border-border-strong",
        RARITY_EDGE[item.rarity],
        large ? "w-56 shrink-0 snap-start sm:w-60" : "w-full",
      )}
    >
      <div
        className={cn(
          "relative grid place-items-center overflow-hidden bg-canvas",
          large ? "h-44" : "h-32 sm:h-36",
        )}
      >
        <CosmeticArt
          kind={item.kind}
          slug={item.slug}
          art={art[item.slug] ?? null}
          className={wide ? "absolute inset-0 size-full rounded-none border-0" : ""}
        />

        {/* The whole art is the door to the sheet. */}
        <button
          type="button"
          onClick={onOpen}
          className="absolute inset-0 z-[1] cursor-pointer"
          aria-label={`${item.name}, ${KIND_SINGULAR[item.kind]}`}
        />

        {/* Small and quiet: only on what you have not opened. */}
        {fresh && (
          <span className="pointer-events-none absolute top-2 left-2 z-[2] rounded-full bg-canvas/70 px-1.5 py-px text-[9px] font-extrabold tracking-wider text-accent backdrop-blur">
            {NEW_TAG}
          </span>
        )}

        {!item.owned && (
          <div className="absolute inset-x-2 bottom-2 z-[2] flex translate-y-2 gap-1.5 opacity-0 transition-[opacity,transform] duration-[var(--duration-base)] group-focus-within:translate-y-0 group-focus-within:opacity-100 group-hover:translate-y-0 group-hover:opacity-100 motion-reduce:transition-none">
            <button
              type="button"
              onClick={onOpen}
              className="h-9 flex-1 cursor-pointer truncate rounded-[var(--radius-control)] bg-accent px-2 text-xs font-bold text-accent-contrast hover:bg-accent-hover"
            >
              {item.money ? buyMoneyLabel(item.money.label) : embersLabel(item.price)}
            </button>
            <button
              type="button"
              onClick={onGift}
              aria-label={`${GIFT} ${item.name}`}
              className="grid size-9 shrink-0 cursor-pointer place-items-center rounded-[var(--radius-control)] bg-elevated/90 text-text-primary backdrop-blur hover:bg-elevated"
            >
              <Gift className="size-4" aria-hidden="true" />
            </button>
          </div>
        )}

        <button
          type="button"
          aria-pressed={wished}
          aria-label={`${wished ? REMOVE_WISH : ADD_WISH}: ${item.name}`}
          onClick={() => onWish(!wished)}
          className="absolute top-2 right-2 z-[2] grid size-8 cursor-pointer place-items-center rounded-full bg-canvas/70 backdrop-blur transition-colors hover:bg-canvas"
        >
          <Heart
            className={cn(
              "size-4",
              wished ? "fill-rose text-rose" : "text-text-secondary",
            )}
            aria-hidden="true"
          />
        </button>
      </div>

      <div className="flex min-w-0 flex-col gap-0.5 px-3 py-2.5">
        <p className="truncate text-sm font-semibold text-text-primary">{item.name}</p>
        <span className="truncate text-xs text-text-muted">
          {KIND_SINGULAR[item.kind]}
        </span>
        {/* Its own line: "450 Embers or $9.99" needs the tile's width. */}
        {item.owned ? (
          <span className="text-xs font-semibold text-text-secondary">
            {worn ? WEARING : OWNED}
          </span>
        ) : (
          <Price price={item.price} money={item.money} className="text-xs" />
        )}
      </div>
    </div>
  );
}
