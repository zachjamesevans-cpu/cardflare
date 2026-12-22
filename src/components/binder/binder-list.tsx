import Link from "next/link";
import type { ReactNode } from "react";

import { isRenderableImageUrl } from "@/lib/cards/images";
import { BINDERS_EMPTY, BINDERS_EMPTY_HINT } from "@/lib/copy/empty-copy";
import type { BinderSummary } from "@/lib/binder/binder";
import { EVENT_ONLY_TAG } from "@/lib/events/night-binder-rules";

/**
 * Every binder as a tile, two to a row (2026-12-22, the founder: the
 * binder screens "need to be simplified"): the Binders tab on the
 * profile. The app's binder-list.tsx draws the same tiles with the
 * same words.
 *
 * One tile per binder, in the owner's order: not a drawn binder cover
 * ("we tried too hard to make binders look realistic") but its first
 * four cards, two by two, or a plain tile while it is empty; the name
 * under it, and one quiet line, how many cards and, on the owner's own
 * tiles, whether it is up for trade, in the one style (lime words when
 * up, muted otherwise; no pill beside plain text). A visitor is handed
 * only the binders up for trade, so their tiles say the count alone.
 *
 * `newTile` is the last tile on your own list: the dashed outline of a
 * binder that starts a new one, where a button used to sit above.
 *
 * A night's "Binders they're bringing" uses the same tiles, with the
 * night on every link (a private binder brought to a night opens only
 * through it) and "This Night only" on the private ones.
 */
export function BinderList({
  binders,
  yours,
  base,
  query = "",
  eventOnly,
  newTile,
}: {
  binders: (Pick<BinderSummary, "id" | "name" | "count" | "forTrade"> & {
    /** The first four cards' pictures; missing on a list built elsewhere. */
    preview?: string[];
    /** Shown on the profile without being up for trade. */
    isPublic?: boolean;
  })[];
  yours: boolean;
  /** Where the binder pages live: "/profile", or "/p/<id>". */
  base: string;
  /** Added to every tile's link, e.g. "?night=<event id>". */
  query?: string;
  /** Binders shown by their owner's choice to one night only. */
  eventOnly?: ReadonlySet<string>;
  /** The owner's "New binder" tile, last. */
  newTile?: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3">
      {/* Your own list with nothing in it: what a binder is for and
          what filling one takes, above the tile that starts one. The
          app says the same two lines. Somebody else's empty list is
          said by the page that draws it. */}
      {yours && binders.length === 0 && (
        <div className="flex flex-col gap-1 text-sm text-text-muted">
          <p>{BINDERS_EMPTY}</p>
          <p>{BINDERS_EMPTY_HINT}</p>
        </div>
      )}
      {(binders.length > 0 || newTile) && (
        <ul className="grid grid-cols-2 gap-x-3 gap-y-4">
          {binders.map((binder) => {
            const status = eventOnly?.has(binder.id)
              ? { words: EVENT_ONLY_TAG, lit: false }
              : yours
                ? binder.forTrade
                  ? { words: "Up for trade", lit: true }
                  : { words: binder.isPublic ? "On profile" : "Private", lit: false }
                : null;
            return (
              <li key={binder.id}>
                <Link
                  href={`${base}/binders/${binder.id}${query}`}
                  className="group flex flex-col items-center gap-1.5 rounded-[var(--radius-card)] focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
                >
                  <Preview urls={binder.preview ?? []} />
                  <span className="max-w-full truncate font-bold text-text-primary">
                    {binder.name}
                  </span>
                  <span className="-mt-1 max-w-full truncate text-xs">
                    <span className="text-text-secondary">
                      {binderCardsLine(binder.count)}
                    </span>
                    {status && (
                      <span
                        className={
                          status.lit ? "font-bold text-accent" : "text-text-muted"
                        }
                      >
                        {` · ${status.words}`}
                      </span>
                    )}
                  </span>
                </Link>
              </li>
            );
          })}
          {newTile && <li>{newTile}</li>}
        </ul>
      )}
    </div>
  );
}

/** "12 cards", "1 card", "0 cards": the row's count, the same on both platforms. */
export function binderCardsLine(count: number): string {
  return `${count} ${count === 1 ? "card" : "cards"}`;
}

/**
 * A binder as what is in it: its first four cards two by two, the
 * places past the last card left as faint tiles, and an empty binder a
 * plain tile. No drawn cover, no zipper. The app's Preview.
 */
function Preview({ urls }: { urls: string[] }) {
  const shown = urls.filter(isRenderableImageUrl);
  if (shown.length === 0) {
    return (
      <span
        aria-hidden="true"
        className="block aspect-[126/176] w-[80%] rounded-[6px] bg-elevated transition-transform group-hover:-translate-y-0.5"
      />
    );
  }
  return (
    <span
      aria-hidden="true"
      className="grid w-[80%] grid-cols-2 gap-[3px] transition-transform group-hover:-translate-y-0.5"
    >
      {[0, 1, 2, 3].map((index) =>
        shown[index] ? (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img
            key={index}
            src={shown[index]}
            alt=""
            loading="lazy"
            decoding="async"
            className="aspect-[63/88] w-full rounded-[4px] object-cover"
          />
        ) : (
          <span
            key={index}
            className="aspect-[63/88] w-full rounded-[4px] bg-elevated"
          />
        ),
      )}
    </span>
  );
}
