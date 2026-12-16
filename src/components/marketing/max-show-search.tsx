import Image from "next/image";
import { Search } from "lucide-react";

import { PLACES } from "@/components/marketing/places";
import { cn } from "@/lib/cn";

/* The sample: a card FlareCast's sample room hunts on the Ultra band,
   with the same art from public/flarecast, so nothing is fetched from
   anybody else. Illustrative, never live data. */
export const MAX_SAMPLE = {
  cardName: "Trafalgar Law",
  cardNumber: "OP14-009",
  imageUrl: "/flarecast/op14-009.webp",
  grade: "PSA 10",
  hall: "Hall B",
} as const;

/** The picture in one line, for a screen reader. */
export const MAX_SEARCH_DESCRIPTION = `Illustration: a buyer at a card show searches for ${MAX_SAMPLE.cardName} and finds a ${MAX_SAMPLE.grade} at ${PLACES.show.line.replace(" · ", ", ").toLowerCase()}.`;

/**
 * What a buyer sees when they search a card at a show, drawn the way
 * the homepage draws a Flare's answers (found-panel.tsx): the card on
 * top, then the answer in the show's colour with the thing to do next.
 *
 * A picture, not a control: the whole drawing is hidden from assistive
 * technology and one sentence stands in for it. PRODUCT.md: never a
 * price. The grade is the reason to cross a hall; the number on the
 * sticker is booth talk.
 */
export function MaxShowSearch({ className }: { className?: string }) {
  const show = PLACES.show;
  return (
    <div className={className}>
      <p className="sr-only">{MAX_SEARCH_DESCRIPTION}</p>
      <div
        aria-hidden="true"
        className="pointer-events-none overflow-hidden rounded-[var(--radius-panel)] border border-border bg-surface shadow-[var(--shadow-panel)] select-none"
      >
        {/* The search, as the buyer typed it. */}
        <div className="flex flex-col gap-3 border-b border-border bg-elevated/60 px-4 py-3">
          <div className="flex items-center justify-between gap-3">
            <p
              className={cn(
                "flex items-center gap-1.5 text-[10px] font-bold tracking-[0.16em] uppercase",
                show.tone,
              )}
            >
              <show.icon className="size-3" />
              {show.eyebrow}
            </p>
            <span className="flex shrink-0 items-center gap-1.5 rounded-full bg-accent/15 px-2.5 py-1 text-[10px] font-bold tracking-wider text-accent uppercase">
              <span className="size-1.5 rounded-full bg-accent" />1 found
            </span>
          </div>
          <div className="flex items-center gap-2 rounded-[var(--radius-control)] border border-border bg-canvas px-3 py-2 text-sm text-text-primary">
            <Search className="size-4 shrink-0 text-text-muted" />
            <span className="truncate">{MAX_SAMPLE.cardName}</span>
          </div>
        </div>

        {/* The result: the card, and the slab it is in. */}
        <div className="flex items-center gap-4 border-b border-border px-4 py-4">
          <Image
            src={MAX_SAMPLE.imageUrl}
            alt=""
            width={750}
            height={1050}
            sizes="64px"
            className="h-auto w-14 shrink-0 sm:w-16"
          />
          <div className="min-w-0 flex-1">
            <p className="truncate text-base font-bold text-text-primary">
              {MAX_SAMPLE.cardName}
            </p>
            <p className="truncate text-xs text-text-muted">{MAX_SAMPLE.cardNumber}</p>
          </div>
          <span className="shrink-0 rounded-[var(--radius-control)] border border-gold/50 bg-gold/10 px-2.5 py-1 text-sm font-bold text-gold tabular-nums">
            {MAX_SAMPLE.grade}
          </span>
        </div>

        {/* The answer, in the show's colour. */}
        <div className="flex items-center gap-3 px-4 py-4 sm:gap-4">
          <span
            className={cn(
              "flex size-10 shrink-0 items-center justify-center rounded-full bg-elevated",
              show.tone,
            )}
          >
            <show.icon className="size-5" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-base leading-tight font-bold text-text-primary sm:text-lg">
              {show.line}
            </p>
            <p className="text-xs text-text-muted">
              {MAX_SAMPLE.grade} · {MAX_SAMPLE.hall}
            </p>
          </div>
          <span className="hidden shrink-0 rounded-[var(--radius-control)] bg-accent px-3 py-1.5 text-xs font-semibold text-accent-contrast sm:inline-flex">
            {show.action}
          </span>
        </div>
      </div>
    </div>
  );
}
