import type { ReactNode } from "react";

import { CardImageZoom, type ZoomCard } from "@/components/cards/card-image-zoom";
import { CosmeticCard } from "@/components/players/cosmetic-card";
import type { CosmeticArtFileRef } from "@/components/players/cosmetic-art";
import {
  backgroundClass,
  WornBackdrop,
  WornCardShell,
  type Worn,
} from "@/components/players/worn";
import { cn } from "@/lib/cn";
import type { ShowcaseCard } from "@/lib/players/profile";
import {
  SHOWCASE_WORDS,
  wornOnCard,
  type CardDressKind,
} from "@/lib/players/showcase-dress";

/**
 * The Showcase tab: the cards a player is proudest of, in a grid, each
 * one large and wearing its own border, holo and animation.
 *
 * The founder (2026-12-02): "making 'showcase' the first tab ... people
 * being able to post the cards they're most proud of will create a lot
 * of flare to their profiles." So the shelf that was a rail of 56px
 * thumbnails is three across now, and it is where a profile opens.
 *
 * This file is the part both profiles share and the server can draw:
 * the dressed card face, the panel with the worn background, and
 * somebody else's showcase, where a tap opens the card full size. Your
 * own showcase is the same grid with the Dress view behind each card
 * (showcase-dress.tsx). The app draws the same grid
 * (mobile/src/showcase-grid.tsx).
 */

/** The legacy defaults every card has always worn under the catalogue. */
export interface ShelfLegacy {
  frame: string | null;
  holo: string | null;
  effect: string | null;
}

/** The art files for whatever the shelf wears, by slug. */
export type ShelfArt = Record<string, CosmeticArtFileRef>;

/** The worn map for one card, and the files that draw it. */
export function cardWear(
  worn: Record<CardDressKind, string | null>,
  art: ShelfArt,
): { worn: Worn; rive: Partial<Record<CardDressKind, CosmeticArtFileRef | null>> } {
  return {
    worn,
    rive: {
      border: worn.border ? (art[worn.border] ?? null) : null,
      pattern: worn.pattern ? (art[worn.pattern] ?? null) : null,
      animation: worn.animation ? (art[worn.animation] ?? null) : null,
    },
  };
}

/** One showcase card, dressed: its own picks over the profile's. */
export function ShowcaseFace({
  card,
  worn,
  art,
  imagesEnabled,
  className,
}: {
  card: Pick<ShowcaseCard, "imageUrl" | "name" | "number" | "frame" | "holo">;
  worn: Record<CardDressKind, string | null>;
  art: ShelfArt;
  /** No longer drawn: a showcase card wears only what its Dress rows
      show. The founder (2026-12-04): "the card still has a clear holo
      and sheen even with no holo selected" - the old profile-wide
      frame, holo and hearts sat under every pick, with no way to see or
      remove them in the Dress view. */
  legacy?: ShelfLegacy;
  imagesEnabled: boolean;
  className?: string;
}) {
  const dressed = cardWear(worn, art);
  return (
    <WornCardShell
      worn={dressed.worn}
      rive={dressed.rive}
      className={cn("w-full", className)}
    >
      <CosmeticCard
        imageUrl={card.imageUrl}
        name={card.name}
        number={card.number}
        imagesEnabled={imagesEnabled}
        frame={null}
        holo={null}
        effect={null}
        className="w-full"
      />
    </WornCardShell>
  );
}

/** The panel the grid sits in, on the worn background when there is one. */
export function ShowcasePanel({
  background,
  backgroundArt,
  children,
}: {
  background: string | null;
  backgroundArt: CosmeticArtFileRef | null;
  children: ReactNode;
}) {
  const bg = backgroundClass({ background });
  return (
    <div
      className={cn(
        "relative",
        (background || backgroundArt) &&
          "overflow-hidden rounded-[var(--radius-control)] p-3",
        bg,
      )}
    >
      <WornBackdrop rive={{ background: backgroundArt }} background={background} />
      {children}
    </div>
  );
}

/** Three across on a phone, the grid both profiles draw. */
export const SHOWCASE_GRID = "relative grid grid-cols-3 gap-3";

/** Somebody else's showcase: a tap opens the card full size. */
export function TheirShowcase({
  cards,
  equips,
  art,
  legacy,
  imagesEnabled,
}: {
  cards: ShowcaseCard[];
  /** The profile's own equips: only the background is read here; a card
      wears its own picks and nothing else (wornOnCard). */
  equips: Partial<Record<string, string | null>>;
  art: ShelfArt;
  legacy: ShelfLegacy;
  imagesEnabled: boolean;
}) {
  if (cards.length === 0) {
    return <p className="text-sm text-text-muted">{SHOWCASE_WORDS.emptyTheirs}</p>;
  }

  /* The shelf the zoom pages along, the note riding with its card. */
  const shelf: ZoomCard[] = cards.map((entry) => ({
    imageUrl: entry.imageUrl,
    exactName: entry.name,
    cardNumber: entry.number,
    note: entry.note,
    direction: "showcase",
  }));

  return (
    <ShowcasePanel
      background={equips.background ?? null}
      backgroundArt={equips.background ? (art[equips.background] ?? null) : null}
    >
      <ul className={SHOWCASE_GRID} aria-label={SHOWCASE_WORDS.tab}>
        {cards.map((entry, index) => (
          <li key={entry.id} className="flex min-w-0 flex-col gap-1">
            <CardImageZoom
              imageUrl={entry.imageUrl}
              exactName={entry.name}
              cardNumber={entry.number}
              note={entry.note}
              direction="showcase"
              siblings={shelf}
              position={index}
              enabled={imagesEnabled}
              thumbClassName="w-full"
              thumb={
                <ShowcaseFace
                  card={entry}
                  worn={wornOnCard(entry.dress)}
                  art={art}
                  legacy={legacy}
                  imagesEnabled={imagesEnabled}
                />
              }
            />
            <span className="truncate text-xs text-text-secondary">{entry.name}</span>
          </li>
        ))}
      </ul>
    </ShowcasePanel>
  );
}
