"use client";

import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, Palette } from "lucide-react";

import { CosmeticZoom } from "@/components/players/cosmetic-zoom";
import {
  SHOWCASE_GRID,
  ShowcaseFace,
  ShowcasePanel,
  type ShelfArt,
  type ShelfLegacy,
} from "@/components/players/showcase-shelf";
import { askForMotion, TiltCard } from "@/components/players/tilt-card";
import { cn } from "@/lib/cn";
import type { ShowcaseCard } from "@/lib/players/profile";
import { SHOWCASE_WORDS, wornOnCard } from "@/lib/players/showcase-dress";

/**
 * A showcase card, full screen and dressed, the way everyone sees it
 * (2026-12-11). It tilts with a finger, the mouse, or the phone
 * (tilt-card.tsx), and pages through the rest of the shelf.
 *
 * On your own showcase it carries a small Edit that opens the Dress
 * view. The founder: a tap should show the card "in a normal view, with
 * a small edit button so you can get a better view of what ppl see on
 * ur profile and how they see it." The app's twin is
 * mobile/src/showcase-zoom.tsx.
 */
export function ShowcaseViewer({
  cards,
  openId,
  onClose,
  onEdit,
  art,
  legacy,
  imagesEnabled,
}: {
  cards: readonly ShowcaseCard[];
  /** The card open, or null when closed. */
  openId: string | null;
  onClose: () => void;
  /** Your own showcase: Edit opens this card's Dress view. */
  onEdit?: (id: string) => void;
  art: ShelfArt;
  legacy: ShelfLegacy;
  imagesEnabled: boolean;
}) {
  const opened = Math.max(
    0,
    cards.findIndex((card) => card.id === openId),
  );
  /* Paged from the card that was opened; a new open starts there. */
  const [view, setView] = useState({ id: openId, at: opened });
  const at = view.id === openId ? view.at : opened;

  const card = openId ? (cards[at] ?? cards[opened]) : undefined;
  const paging = cards.length > 1;
  const step = (by: number) =>
    setView({ id: openId, at: (at + by + cards.length) % cards.length });

  useEffect(() => {
    if (!openId || !paging) return;
    const key = (event: KeyboardEvent) => {
      const by = event.key === "ArrowLeft" ? -1 : event.key === "ArrowRight" ? 1 : 0;
      if (by) setView({ id: openId, at: (at + by + cards.length) % cards.length });
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [openId, paging, at, cards.length]);

  const worn = card ? wornOnCard(card.dress) : null;
  const face = card && worn && (
    <ShowcaseFace
      card={card}
      worn={worn}
      art={art}
      legacy={legacy}
      imagesEnabled={imagesEnabled}
    />
  );

  const arrow =
    "flex size-9 cursor-pointer items-center justify-center rounded-full bg-white/15 text-text-primary transition-colors hover:bg-white/25";

  return (
    <CosmeticZoom
      open={card !== undefined}
      onClose={onClose}
      label={card?.name ?? SHOWCASE_WORDS.tab}
      backdrop={face}
      footer={
        card && (
          <div className="flex max-w-[26rem] flex-col items-center gap-1 text-center">
            <div className="flex items-center gap-3">
              {paging && (
                <button
                  type="button"
                  aria-label="Previous card"
                  className={arrow}
                  onClick={(event) => {
                    event.stopPropagation();
                    step(-1);
                  }}
                >
                  <ChevronLeft className="size-5" aria-hidden="true" />
                </button>
              )}
              <span className="font-semibold text-text-primary">{card.name}</span>
              {paging && (
                <button
                  type="button"
                  aria-label="Next card"
                  className={arrow}
                  onClick={(event) => {
                    event.stopPropagation();
                    step(1);
                  }}
                >
                  <ChevronRight className="size-5" aria-hidden="true" />
                </button>
              )}
            </div>
            {card.number && (
              <span className="text-xs text-text-muted">{card.number}</span>
            )}
            {card.note && (
              <p className="px-2 pt-1 text-sm text-text-secondary italic">
                {card.note}
              </p>
            )}
            {onEdit && (
              <button
                type="button"
                onClick={(event) => {
                  event.stopPropagation();
                  onEdit(card.id);
                }}
                aria-label={`${SHOWCASE_WORDS.edit} ${card.name}`}
                className={cn(
                  "mt-2 inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-border-strong bg-surface px-3 py-1.5",
                  "text-sm font-bold text-text-primary transition-colors hover:bg-elevated",
                )}
              >
                <Palette className="size-4" aria-hidden="true" />
                {SHOWCASE_WORDS.edit}
              </button>
            )}
          </div>
        )
      }
    >
      {card && worn && (
        <TiltCard
          key={card.id}
          holo={worn.pattern !== null}
          radius={worn.border ? 12 : 6}
        >
          {face}
        </TiltCard>
      )}
    </CosmeticZoom>
  );
}

/** Somebody else's showcase: a tap opens the card full size, dressed. */
export function TheirShowcaseGrid({
  cards,
  background,
  backgroundArt,
  art,
  legacy,
  imagesEnabled,
}: {
  cards: readonly ShowcaseCard[];
  background: string | null;
  backgroundArt: ShelfArt[string] | null;
  art: ShelfArt;
  legacy: ShelfLegacy;
  imagesEnabled: boolean;
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  return (
    <ShowcasePanel background={background} backgroundArt={backgroundArt}>
      <ul className={SHOWCASE_GRID} aria-label={SHOWCASE_WORDS.tab}>
        {cards.map((entry) => (
          <li key={entry.id} className="flex min-w-0 flex-col gap-1">
            <button
              type="button"
              onClick={() => {
                askForMotion();
                setOpenId(entry.id);
              }}
              aria-label={`View ${entry.name}`}
              className="w-full cursor-pointer rounded-[7px] transition-transform focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none active:scale-95"
            >
              <ShowcaseFace
                card={entry}
                worn={wornOnCard(entry.dress)}
                art={art}
                legacy={legacy}
                imagesEnabled={imagesEnabled}
              />
            </button>
            <span className="truncate text-xs text-text-secondary">{entry.name}</span>
          </li>
        ))}
      </ul>
      <ShowcaseViewer
        cards={cards}
        openId={openId}
        onClose={() => setOpenId(null)}
        art={art}
        legacy={legacy}
        imagesEnabled={imagesEnabled}
      />
    </ShowcasePanel>
  );
}
