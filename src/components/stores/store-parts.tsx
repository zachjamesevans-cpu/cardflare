import type { ReactNode } from "react";
import { MapPin, type LucideIcon } from "lucide-react";

import { CardImageZoom, type ZoomCard } from "@/components/cards/card-image-zoom";
import { PlayerAvatar } from "@/components/players/player-avatar";
import { cardImagesEnabled } from "@/lib/cards/images";
import {
  CHECK_IN_TO_SEE,
  LIVE_AT,
  NO_FLARES_YET,
  PLAYERS_LOOKING_FOR,
  presenceLine,
  ROOM_QUIET,
} from "@/lib/stores/store-page-copy";
import type { PeekCard } from "@/lib/stores/store-peek";
import { cn } from "@/lib/cn";

/**
 * The store page's smaller pieces (2026-12-24), the website's half of
 * mobile/src/store-parts.tsx: the same sections with the same words.
 */

/** "1,204 Followers   312 Trades   84 Locals": figures first. */
export function StatRow({ items }: { items: { value: string; label: string }[] }) {
  if (items.length === 0) return null;
  return (
    <dl className="flex gap-6">
      {items.map((item) => (
        <div key={item.label} className="flex flex-col-reverse">
          <dt className="text-[13px] text-text-muted">{item.label}</dt>
          <dd className="text-lg font-extrabold text-text-primary tabular-nums">
            {item.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** Faces, overlapping, the first few. */
export function FaceStack({
  faces,
  max = 3,
}: {
  faces: { id: string; name: string; avatarUrl: string | null }[];
  max?: number;
}) {
  return (
    <span className="flex shrink-0">
      {faces.slice(0, max).map((face, index) => (
        <span
          key={face.id}
          className={cn("rounded-full border-2 border-canvas", index > 0 && "-ml-2")}
        >
          <PlayerAvatar
            displayName={face.name}
            seed={face.id}
            avatarUrl={face.avatarUrl}
            size="sm"
          />
        </span>
      ))}
    </span>
  );
}

/** A small green dot that says "live", steady: no pulse to reduce. */
export function LiveDot() {
  return (
    <span
      aria-hidden="true"
      className="size-2 shrink-0 rounded-full bg-accent shadow-[0_0_4px_var(--color-accent)]"
    />
  );
}

/** A section heading inside a pane: "Hours", "Contact". */
export function PaneHeading({ children }: { children: ReactNode }) {
  return <h3 className="text-[15px] font-bold text-text-primary">{children}</h3>;
}

/** A pane with nothing in it yet: an icon and a line, never a blank. */
export function EmptyPane({
  icon: Icon,
  text,
  hint,
}: {
  icon: LucideIcon;
  text: string;
  hint?: string;
}) {
  return (
    <div className="flex flex-col items-center gap-2 py-8 text-center">
      <Icon className="size-7 text-text-muted" aria-hidden="true" />
      <p className="text-[15px] font-semibold text-text-secondary">{text}</p>
      {hint && <p className="text-[13px] text-text-muted">{hint}</p>}
    </div>
  );
}

/**
 * One night on a store's calendar: a date tile you can read across a
 * room, the name, when, and the Going control. Rows between hairlines,
 * not boxes in boxes. The app's EventRow.
 */
export function EventRow({
  name,
  startsAt,
  timeZone,
  when,
  next,
  boardOpens,
  live,
  children,
}: {
  name: string;
  startsAt: string;
  timeZone: string;
  when: string;
  next: string | null;
  boardOpens: ReactNode;
  live: boolean;
  children?: ReactNode;
}) {
  const part = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat("en-US", { ...options, timeZone }).format(
      new Date(startsAt),
    );
  return (
    <li className="flex gap-3.5 border-t border-border py-4 first:border-t-0">
      <span
        aria-hidden="true"
        className="flex w-13 shrink-0 flex-col items-center self-start rounded-[var(--radius-control)] bg-elevated py-1.5"
      >
        <span className="text-[11px] font-extrabold tracking-[0.8px] text-accent">
          {part({ month: "short" }).toUpperCase()}
        </span>
        <span className="text-[22px] leading-tight font-extrabold text-text-primary tabular-nums">
          {part({ day: "numeric" })}
        </span>
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <h3 className="flex items-center gap-2 text-[17px] font-bold text-text-primary">
          {live && <LiveDot />}
          {name}
        </h3>
        <p className="text-sm text-text-secondary">{when}</p>
        {next && <p className="text-[13px] text-text-muted">{next}</p>}
        {boardOpens && <p className="text-[13px] text-text-muted">{boardOpens}</p>}
        {children && (
          <div className="mt-2 flex flex-wrap items-center gap-3">{children}</div>
        )}
      </div>
    </li>
  );
}

/**
 * LIVE AT THE STORE: why walk in. From anywhere, the cards people there
 * are looking for and how many Flares are up. Never names, faces or a
 * headcount to someone who is not checked in (the founder, 2026-12-01:
 * a stacked room of people with expensive cards is a safety question).
 *
 * The website has no way to know a viewer is checked in at this store
 * and seated in its room, so it always draws the from-away version; the
 * people and Enter trade room are the app's, at the store.
 */
export function LivePreview({
  storeName,
  flareCount,
  wants,
}: {
  storeName: string;
  flareCount: number;
  /** Wants only (storePeek's wantsOnly): never what anyone carries. */
  wants: PeekCard[];
}) {
  const shelf: ZoomCard[] = wants.map((card) => ({
    imageUrl: card.imageUrl,
    exactName: card.cardName,
    cardNumber: "",
    direction: "want",
  }));
  const line =
    flareCount === 0 ? ROOM_QUIET : (presenceLine(null, flareCount) ?? NO_FLARES_YET);
  return (
    <section
      aria-label={LIVE_AT(storeName)}
      className="flex flex-col gap-3 border-y border-border py-4"
    >
      <div className="flex flex-col gap-1">
        <h2 className="flex items-center gap-2 text-[17px] font-extrabold text-text-primary">
          <LiveDot />
          {LIVE_AT(storeName)}
        </h2>
        <p className="text-sm text-text-secondary">{line}</p>
      </div>

      {wants.length > 0 && (
        <div className="flex flex-col gap-2">
          <p className="text-[13px] font-semibold text-text-secondary">
            {PLAYERS_LOOKING_FOR}
          </p>
          <ul className="-mx-2 flex gap-2.5 overflow-x-auto px-2 pb-1">
            {wants.map((card, index) => (
              <li key={card.id} className="w-24 shrink-0">
                <CardImageZoom
                  imageUrl={card.imageUrl}
                  exactName={card.cardName}
                  cardNumber=""
                  enabled={cardImagesEnabled()}
                  direction="want"
                  siblings={shelf}
                  position={index}
                  thumbClassName="w-full"
                  thumbSizes="96px"
                />
              </li>
            ))}
          </ul>
        </div>
      )}

      <p className="flex items-center gap-2 text-[13px] text-text-muted">
        <MapPin className="size-4 shrink-0" aria-hidden="true" />
        {CHECK_IN_TO_SEE}
      </p>
    </section>
  );
}
