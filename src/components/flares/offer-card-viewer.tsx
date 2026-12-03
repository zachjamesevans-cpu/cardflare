"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight, Trash2, X } from "lucide-react";

import { REMOVE_FROM_OFFER } from "@/lib/local/offer-message";

/** One card in the viewer: what it shows, and the key it is removed by. */
export interface OfferViewerCard {
  key: string;
  imageUrl: string | null;
  name: string;
  /** The printing, under the name. */
  caption: string | null;
}

/**
 * THE CLASSIC FULL VIEW, FOR THE CARDS IN AN OFFER BEING BUILT.
 *
 * The founder (build 122): tapping a card in the review opens the card
 * view everyone knows (the page blurred, the card large, the arrows on
 * its sides to move along the offer) with "Remove from offer" under it.
 * The card zoom's look, owned by the review rather than by a thumbnail,
 * because the thumbnail is the thing being removed. The app's
 * `OfferCardViewer` in mobile/src/ui.tsx is the same view.
 *
 * Remove takes the shown card out at once, no confirm; the view stays
 * at the same place in the row, which is now the next card (or the one
 * before, when the last went), and closes when nothing is left.
 */
export function OfferCardViewer({
  cards,
  index,
  onClose,
  onRemove,
  below,
}: {
  cards: OfferViewerCard[];
  index: number;
  onClose: () => void;
  onRemove: (key: string) => void;
  /** Anything else under the card, for the shown one: the review's stepper. */
  below?: (key: string) => ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [at, setAt] = useState(index);
  const touchFrom = useRef<number | null>(null);

  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
  }, []);

  /* A card went: stay put, which is now the next one; nothing left, go. */
  const count = cards.length;
  useEffect(() => {
    if (count === 0) onClose();
  }, [count, onClose]);
  const shown = cards[Math.min(at, count - 1)];
  if (!shown) return null;
  const place = Math.min(at, count - 1);

  const go = (step: number) => setAt(Math.max(0, Math.min(count - 1, place + step)));

  return (
    <dialog
      ref={dialog}
      aria-label={shown.name}
      onCancel={(event) => {
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }}
      onClick={(event) => {
        event.stopPropagation();
        if (event.target === dialog.current) onClose();
      }}
      onKeyDown={(event) => {
        if (event.key === "ArrowRight") go(1);
        if (event.key === "ArrowLeft") go(-1);
      }}
      onTouchStart={(event) => {
        touchFrom.current = event.touches[0]?.clientX ?? null;
      }}
      onTouchEnd={(event) => {
        const from = touchFrom.current;
        touchFrom.current = null;
        if (from === null) return;
        const travelled = (event.changedTouches[0]?.clientX ?? from) - from;
        if (Math.abs(travelled) >= 40) go(travelled < 0 ? 1 : -1);
      }}
      className="m-auto max-h-[92dvh] w-[min(92vw,26rem)] overflow-visible border-0 bg-transparent p-0 backdrop:bg-black/50 backdrop:backdrop-blur-[14px]"
    >
      <div className="flex flex-col gap-3 p-2 text-text-primary">
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 flex-col">
            <p className="truncate font-semibold">{shown.name}</p>
            <p className="truncate text-xs text-text-muted">
              {shown.caption ?? "Any printing"}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="-m-1 shrink-0 cursor-pointer rounded-full p-1 text-text-muted hover:text-text-primary focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
          >
            <X className="size-5" aria-hidden="true" />
          </button>
        </div>

        <div className="relative mx-auto aspect-[63/88] max-h-[calc(92dvh-12rem)] w-full overflow-hidden rounded-[8px] bg-elevated">
          {shown.imageUrl && (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              key={shown.key}
              src={shown.imageUrl}
              alt={shown.name}
              className="size-full object-contain"
            />
          )}
          {count > 1 && (
            <>
              <button
                type="button"
                aria-label="Previous card"
                disabled={place === 0}
                onClick={() => go(-1)}
                className="absolute top-1/2 left-2 -translate-y-1/2 cursor-pointer rounded-full border border-white/20 bg-black/55 p-2 text-white backdrop-blur-sm transition-colors hover:bg-black/75 focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none disabled:opacity-0"
              >
                <ChevronLeft className="size-5" aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-label="Next card"
                disabled={place === count - 1}
                onClick={() => go(1)}
                className="absolute top-1/2 right-2 -translate-y-1/2 cursor-pointer rounded-full border border-white/20 bg-black/55 p-2 text-white backdrop-blur-sm transition-colors hover:bg-black/75 focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none disabled:opacity-0"
              >
                <ChevronRight className="size-5" aria-hidden="true" />
              </button>
              <p
                aria-live="polite"
                className="pointer-events-none absolute bottom-2 left-1/2 -translate-x-1/2 rounded-full bg-black/55 px-2 py-0.5 text-[11px] text-white/90 tabular-nums backdrop-blur-sm"
              >
                {place + 1} of {count}
              </p>
            </>
          )}
        </div>

        <div className="flex flex-col items-center gap-2">
          {below?.(shown.key)}
          <button
            type="button"
            onClick={() => onRemove(shown.key)}
            className="flex cursor-pointer items-center gap-1.5 rounded-full border border-border-strong bg-black/55 px-4 py-2.5 text-sm font-bold text-danger hover:bg-black/75 focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
          >
            <Trash2 className="size-4" aria-hidden="true" />
            {REMOVE_FROM_OFFER}
          </button>
        </div>
      </div>
    </dialog>
  );
}
