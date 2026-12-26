import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";

import { CardImageZoom, type ZoomCard } from "@/components/cards/card-image-zoom";
import { PlayerAvatar } from "@/components/players/player-avatar";
import { cardImagesEnabled } from "@/lib/cards/images";
import {
  CHECK_IN_TO_SEE,
  LIVE_TRADE_ROOM,
  PLAYERS_LOOKING_FOR,
  flaresCount,
} from "@/lib/stores/store-page-copy";
import type { PeekCard } from "@/lib/stores/store-peek";
import { cn } from "@/lib/cn";

/**
 * The store page's smaller pieces, the website's half of
 * mobile/src/store-parts.tsx: the same sections with the same words.
 * The minimal pass (2026-12-24) made the page Instagram's profile: the
 * picture beside three numbers, a short bio, whose local it is, one row
 * of actions, the live room, then the tabs.
 */

/** "1,204 Followers · 312 Trades · 84 Locals": evenly across, figure over word. */
export function StatRow({ items }: { items: { value: string; label: string }[] }) {
  if (items.length === 0) return null;
  return (
    <dl className="flex min-w-0 flex-1">
      {items.map((item) => (
        <div key={item.label} className="flex flex-1 flex-col-reverse items-center">
          <dt className="text-[13px] text-text-secondary">{item.label}</dt>
          <dd className="text-lg leading-tight font-semibold text-text-primary tabular-nums">
            {item.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** Faces, overlapping, the first few, at 22px. */
export function FaceStack({
  faces,
  max = 3,
}: {
  faces: { id: string; name: string; avatarUrl: string | null }[];
  max?: number;
}) {
  return (
    <span className="flex shrink-0" aria-hidden="true">
      {faces.slice(0, max).map((face, index) => (
        <span
          key={face.id}
          className={cn(
            "flex rounded-full border-2 border-canvas",
            index > 0 && "-ml-[7px]",
          )}
        >
          {/* 22px: important, because cn joins classes without
              resolving them and the avatar's own size is "sm". */}
          <PlayerAvatar
            displayName={face.name}
            seed={face.id}
            avatarUrl={face.avatarUrl}
            size="sm"
            className="!size-[22px] !text-[9px]"
          />
        </span>
      ))}
    </span>
  );
}

/**
 * "**Kaito**, **Maya Chen** and 82 others call this their local", faces
 * first (regularsParts): names a shade brighter, two lines at most. The
 * app's LocalsRow.
 */
export function LocalsRow({
  faces,
  parts,
}: {
  faces: { id: string; name: string; avatarUrl: string | null }[];
  parts: { text: string; name: boolean }[];
}) {
  return (
    <div className="flex items-center gap-2.5">
      {faces.length > 0 && <FaceStack faces={faces} />}
      <p className="line-clamp-2 flex-1 text-[13px] leading-[17px] text-text-secondary">
        {parts.map((part, index) =>
          part.name ? (
            <span key={index} className="font-semibold text-text-primary">
              {part.text}
            </span>
          ) : (
            <span key={index}>{part.text}</span>
          ),
        )}
      </p>
    </div>
  );
}

/** A small lime dot that says "live", steady and flat on a store's
    page: no pulse to reduce, no glow (the room keeps its glow). */
export function LiveDot() {
  return <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-accent" />;
}

/** A section heading inside a pane: "Hours", "Games". */
export function PaneHeading({ children }: { children: ReactNode }) {
  return <h3 className="text-[15px] font-bold text-text-primary">{children}</h3>;
}

/** One group in About, a hairline above it, no box around it. */
export function AboutGroup({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2 border-t border-border py-4 first:border-t-0">
      {children}
    </div>
  );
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
 * One night on a store's calendar (the minimal pass, 2026-12-24): the
 * date in a narrow column, the name, the day and time, when the board
 * opens if it is not open yet, and "12 going" with the button at the
 * end. Hairlines between rows, no boxes; the rest lives on the night
 * itself. The app's EventRow.
 */
export function EventRow({
  name,
  startsAt,
  timeZone,
  every,
  boardOpens,
  live,
  children,
}: {
  name: string;
  startsAt: string;
  timeZone: string;
  /** groupNights' "Every Friday", or null for a dated night. */
  every: string | null;
  boardOpens: ReactNode;
  live: boolean;
  children?: ReactNode;
}) {
  const part = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat("en-US", { ...options, timeZone }).format(
      new Date(startsAt),
    );
  /* "6 PM", "6:30 PM": minutes only when there are some. */
  const minutes = part({ minute: "numeric" });
  const time = part({
    hour: "numeric",
    minute: Number(minutes) === 0 ? undefined : "2-digit",
  });
  const when = `${every ?? part({ weekday: "long" })} · ${time}`;
  return (
    <li className="flex gap-4 border-t border-border py-3.5 first:border-t-0">
      <span
        aria-hidden="true"
        className="flex w-9 shrink-0 flex-col items-center pt-0.5"
      >
        <span className="text-[11px] font-bold tracking-[0.6px] text-accent">
          {part({ month: "short" }).toUpperCase()}
        </span>
        <span className="text-xl leading-tight font-bold text-text-primary tabular-nums">
          {part({ day: "numeric" })}
        </span>
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <h3 className="flex items-center gap-2 text-[15px] font-semibold text-text-primary">
          {live && <LiveDot />}
          <span className="min-w-0">{name}</span>
        </h3>
        <p className="text-[13px] text-text-secondary">{when}</p>
        {boardOpens && <p className="text-[13px] text-text-muted">{boardOpens}</p>}
        {children && (
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
            {children}
          </div>
        )}
      </div>
    </li>
  );
}

/**
 * LIVE TRADE ROOM, the one thing on a store's profile that Instagram
 * does not have (the minimal pass, 2026-12-24): a heading with the count
 * on the right, the cards people there want in a row, and the way in.
 *
 * From away the count is Flares, never people, and never names or faces
 * (the founder, 2026-12-01: a stacked room of people with expensive
 * cards is a safety question). The website has no way to know a viewer
 * is checked in at this store and seated in its room, so it always
 * draws the from-away version; the players count and the heading as
 * the way in (2026-12-25) are the app's, at the store.
 */
export function LivePreview({
  flareCount,
  wants,
}: {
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
  return (
    <section aria-labelledby="live-trade-room" className="flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <LiveDot />
        <h2
          id="live-trade-room"
          className="text-[15px] font-semibold text-text-primary"
        >
          {LIVE_TRADE_ROOM}
        </h2>
        <span className="flex-1" />
        <span className="text-[13px] text-text-muted tabular-nums">
          {flaresCount(flareCount)}
        </span>
      </div>

      {wants.length > 0 && (
        /* About four across, the fifth peeking so the row reads as a
           row; on a phone it runs to the screen's right edge. */
        <ul
          aria-label={PLAYERS_LOOKING_FOR}
          className="-mx-4 flex [scrollbar-width:none] gap-2 overflow-x-auto px-4 sm:mx-0 sm:px-0 [&::-webkit-scrollbar]:hidden"
        >
          {wants.map((card, index) => (
            <li key={card.id} className="w-[22%] shrink-0">
              <CardImageZoom
                imageUrl={card.imageUrl}
                exactName={card.cardName}
                cardNumber=""
                enabled={cardImagesEnabled()}
                direction="want"
                siblings={shelf}
                position={index}
                thumbClassName="w-full"
                thumbSizes="(min-width: 672px) 140px, 22vw"
              />
            </li>
          ))}
        </ul>
      )}

      <p className="text-[13px] text-text-muted">{CHECK_IN_TO_SEE}</p>
    </section>
  );
}
