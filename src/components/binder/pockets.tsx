"use client";

import type { ReactNode } from "react";
import Link from "next/link";

import { QuantityBadge } from "@/components/ui/quantity-badge";
import { isRenderableImageUrl } from "@/lib/cards/images";
import { Flame } from "lucide-react";

import { pocketPrice } from "@/lib/binder/binder-value";
import { wantedBadgeLabel } from "@/lib/binder/binder-status";
import { cn } from "@/lib/cn";

/**
 * The pockets a page is made of: what a binder and a hunt share.
 *
 * A hunt is drawn like a binder (the founder: "Do you think the Hunts
 * feature should just be binders instead of lists? So it's all kinda
 * the same language."), so the pocket, the "+" pocket, the empty
 * pocket, the arrows and the dots live here once, and binder-page.tsx
 * and hunt-binder.tsx both import them. The geometry is the binder's
 * and does not vary: three by three, the card's 63:88 face, the black
 * sleeve with its lip. The app's pockets.tsx is the same split.
 */

/* Three across, three down: the one page a binder has. */
export const COLUMNS = 3;
export const POCKETS_PER_PAGE = COLUMNS * COLUMNS;

/* PLAIN (2026-12-22, the founder: "we tried too hard to make binders
   look realistic, like irl binders. when in reality we should just use
   a 3x3 grid, simple. no effects, nothing like that."): a card is the
   card, edge to edge with rounded corners. No sleeve, no plastic, no
   shine, no page, no ring holes. The app's Pocket is the same. */
export const POCKET = "relative aspect-[63/88] w-full overflow-hidden rounded-[6px]";

/** What a pocket needs to know about the card in it. */
export interface PocketCard {
  name: string;
  number: string;
  imageUrl: string | null;
  /** Copies, when more than one is in the pocket: the binder's "x2". */
  quantity?: number;
  /** The binder's "ON YOUR HUNT" band, for a visitor hunting this card. */
  onYourHunt?: boolean;
}

export function PocketTile({
  card,
  imagesEnabled,
  dim = false,
  wanted = 0,
  fresh = false,
  price = null,
  children,
}: {
  card: PocketCard;
  imagesEnabled: boolean;
  /** How many nearby want the owner's card: a flame and the number. */
  wanted?: number;
  /** Just went in, opened from a friend's pickup: the NEW strip. */
  fresh?: boolean;
  /** Faded: a hunt's card with every copy found. */
  dim?: boolean;
  /**
   * The pocket's market price (2026-12-18), bottom right: "$41",
   * "$8.24". Null or missing draws nothing. The app's PriceTag.
   */
  price?: number | null;
  /** Anything else drawn over the art: a hunt's check or count chip. */
  children?: ReactNode;
}) {
  const art = imagesEnabled && isRenderableImageUrl(card.imageUrl);

  return (
    <div className={POCKET}>
      {/* The art alone goes black and white when dimmed - the Feed's
          found card, FeedTile - so the found veil's check over it stays crisp. */}
      <div
        className={cn(
          "size-full overflow-hidden rounded-[6px]",
          dim && "opacity-60 grayscale",
        )}
      >
        {art ? (
          /* The picture is not its own drag source: the pocket is, so
             the whole tile travels, not the image out of it. */
          /* eslint-disable-next-line @next/next/no-img-element */
          <img
            src={card.imageUrl ?? ""}
            alt=""
            loading="lazy"
            decoding="async"
            draggable={false}
            className="size-full object-cover"
          />
        ) : (
          <span className="flex size-full flex-col items-center justify-center gap-0.5 bg-elevated px-1 text-center">
            <span className="line-clamp-2 text-[10px] font-semibold text-text-primary">
              {card.name}
            </span>
            <span className="text-[9px] text-text-muted">{card.number}</span>
          </span>
        )}
      </div>
      {card.quantity !== undefined && (
        <QuantityBadge quantity={card.quantity} className="absolute top-1 left-1" />
      )}
      {wanted > 0 && (
        <span
          title={wantedBadgeLabel(wanted)}
          className="absolute top-1 right-1 inline-flex items-center gap-0.5 rounded-full bg-accent px-1.5 py-px text-[10px] font-extrabold text-accent-contrast"
        >
          <Flame className="size-2.5" aria-hidden="true" />
          {wanted}
          <span className="sr-only">, {wantedBadgeLabel(wanted)}</span>
        </span>
      )}
      {(card.onYourHunt || fresh) && (
        <span className="absolute inset-x-0 bottom-0 bg-accent py-0.5 text-center text-[8px] font-bold tracking-wider text-accent-contrast uppercase">
          {card.onYourHunt ? "ON YOUR HUNT" : "NEW"}
        </span>
      )}
      {/* The price, raised above the strip when the pocket wears one. */}
      {typeof price === "number" && Number.isFinite(price) && (
        <span
          className={cn(
            /* Lighter than it was (2026-12-22): a quiet fact on the
               card, not a label over its art. The app's PriceTag. */
            "pointer-events-none absolute right-1 rounded-full bg-canvas/55 px-1 py-px text-[9px] leading-tight font-semibold text-text-primary tabular-nums",
            card.onYourHunt || fresh ? "bottom-[18px]" : "bottom-1",
          )}
        >
          {pocketPrice(price)}
        </span>
      )}
      {children}
    </div>
  );
}

/**
 * A visitor's empty pocket: black, and nothing to press. `faint` draws
 * a dashed outline instead, for a visitor's hunt, where solid black
 * slots under a few cards read as "9 boxes, mostly black".
 */
export function EmptyPocket({ faint = false }: { faint?: boolean }) {
  if (faint) {
    return (
      <div
        aria-hidden="true"
        className="aspect-[63/88] w-full rounded-[6px] border border-dashed border-white/[0.08]"
      />
    );
  }
  return <div aria-hidden="true" className={POCKET} />;
}

const ADD_POCKET =
  "flex aspect-[63/88] w-full cursor-pointer flex-col items-center justify-center gap-0.5 rounded-[6px] border border-dashed border-border-strong text-accent transition-colors hover:border-accent hover:text-accent focus-visible:border-accent focus-visible:text-accent focus-visible:outline-none";

/**
 * The owner's empty pocket: a "+" that opens Add cards. The founder:
 * "there should be a + on the open card areas in the binder to add a
 * card that way." A binder opens its sheet (`onClick`); a hunt goes
 * to the composer with itself chosen (`href`).
 */
/* Not the page's first empty pocket: the faint outline alone, still a
   door to exactly this pocket. A page of nine loud "+ Add" boxes read
   as a form, not a binder, and a big Add beside a faint + read as two
   ways in (2026-12-22). The app's AddPocket matches. */
const QUIET_POCKET =
  "flex aspect-[63/88] w-full cursor-pointer items-center justify-center rounded-[6px] border border-dashed border-border-strong text-text-muted/60 transition-colors hover:border-accent hover:text-accent focus-visible:border-accent focus-visible:text-accent focus-visible:outline-none";

export function AddPocket({
  onClick,
  href,
  quiet = false,
}: {
  onClick?: () => void;
  href?: string;
  quiet?: boolean;
}) {
  const inside = quiet ? null : (
    <>
      <span aria-hidden="true" className="text-3xl leading-none font-light">
        +
      </span>
      <span className="text-[10px] font-semibold">Add</span>
    </>
  );
  const look = quiet ? QUIET_POCKET : ADD_POCKET;
  if (href) {
    return (
      <Link href={href} aria-label="Add a card" className={look}>
        {inside}
      </Link>
    );
  }
  return (
    <button type="button" onClick={onClick} aria-label="Add a card" className={look}>
      {inside}
    </button>
  );
}

/** The dots under the page: one per page, the current one long and lime. */
export function PageDots({
  pages,
  page,
  onPick,
}: {
  pages: number;
  page: number;
  onPick: (page: number) => void;
}) {
  return (
    <div className="flex items-center justify-center gap-1.5">
      {Array.from({ length: pages }, (_, index) => (
        <button
          key={index}
          type="button"
          aria-label={`Page ${index + 1}`}
          aria-current={index === page ? "page" : undefined}
          onClick={() => onPick(index)}
          className={cn(
            "h-1.5 cursor-pointer rounded-full transition-all",
            index === page ? "w-4 bg-accent" : "w-1.5 bg-border-strong",
          )}
        />
      ))}
    </div>
  );
}
