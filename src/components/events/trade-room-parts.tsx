"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  useTransition,
  type ReactNode,
} from "react";
import { useFormStatus } from "react-dom";
import {
  ArrowLeftRight,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  ChevronsUpDown,
  LayoutGrid,
  Loader2,
  MessageCircle,
  Search,
  Tag,
  Users,
} from "lucide-react";

import { CardImageZoom, type ZoomCard } from "@/components/cards/card-image-zoom";
import {
  GRID_PAGE,
  OPEN_COMPOSER_EVENT,
  ROOM_VIEW_KEY,
  YOUR_FLARES_ID,
  type RoomMatches,
  type RoomMode,
  type RoomPerson,
  type RoomTile,
  type RoomView,
} from "@/components/events/trade-room-data";
import { PlayerAvatar } from "@/components/players/player-avatar";
import { PlayerPeek } from "@/components/players/player-peek";
import { buttonStyles } from "@/components/ui/button";
import { QuantityBadge } from "@/components/ui/quantity-badge";
import { cn } from "@/lib/cn";
import { roomTimersAction } from "@/lib/event-hub/room-timer-actions";
import { readRoomTimer, type RoomTimerWire } from "@/lib/event-hub/room-timer-wire";
import { setOpenToTradesAction } from "@/lib/events/join-event-actions";
import type { MatchCard, MatchPlayer } from "@/lib/events/night-matches";
import { FLARES_AT_THIS_NIGHT } from "@/lib/events/night-copy";
import { openDirectThreadAction } from "@/lib/local/actions";
import {
  ALL_FLARES,
  CARD_FILTERS,
  CARDS_VIEW,
  DONE,
  JUST_BROWSING,
  LOOKING_FOR,
  MANAGE,
  MESSAGE,
  NO_CARDS_FOUND,
  NO_MATCHES,
  NO_MATCHES_HINT,
  OFFERING,
  OPEN_TO_TRADES,
  PLAYERS_VIEW,
  POST_A_FLARE,
  SEARCH_CARDS,
  VIEW_BINDER,
  YOU_HAVE,
  YOU_WANT_THIS,
  activeFlaresLine,
  matchesTab,
  FEWER_CLOCKS,
  VIEW_MATCH,
  moreClocks,
  mutualHeadline,
  playerMatchLine,
  sideLabel,
  theyHaveHeadline,
  theyHaveLabel,
  theyWantHeadline,
  theyWantThis,
  youHoldLine,
  yourStatusLine,
  type CardFilter,
} from "@/lib/events/trade-room-copy";

/**
 * The live trade room's pieces on the web (2026-12-24, the redesign):
 * "Who should I trade with while I'm here?" Built around the people and
 * their cards: the clocks folded to one line each, your own status at
 * the top, then every player as a small open binder with art big enough
 * to know across a table. The app's twin is mobile/src/room-parts.tsx,
 * with the same words from trade-room-copy.ts. The header and your own
 * Flare rows draw on the server (room-topper.tsx); these are the parts
 * a tap changes.
 */

/* ------------------------------------------------------------------ */
/* The clocks                                                          */
/* ------------------------------------------------------------------ */

/** Five minutes left: the clock turns amber, never red. */
const CLOCK_WARN_MS = 5 * 60_000;

/**
 * The store's tournament clocks, one line each: game, round, time. The
 * game on your board leads; the rest fold under it. Polls for itself on
 * the room's cadence, the way the old clocks card did, so a reset or a
 * new tournament shows up without a refresh.
 */
export function CompactTimers({
  initial,
  code,
  prefer,
}: {
  initial: RoomTimerWire[];
  code: string;
  /** The game chip picked, or null on All. */
  prefer: string | null;
}) {
  const [timers, setTimers] = useState(initial);
  const [now, setNow] = useState(() => Date.now());
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let current = true;
    const poll = () => {
      if (document.visibilityState !== "visible") return;
      void roomTimersAction(code).then((next) => {
        if (current) setTimers(next);
      });
    };
    const id = setInterval(poll, 12_000);
    const onVisible = () => {
      if (document.visibilityState === "visible") poll();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      current = false;
      clearInterval(id);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [code]);

  useEffect(() => {
    if (timers.length === 0) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [timers.length]);

  const ordered = useMemo(
    () =>
      [...timers].sort((a, b) => Number(b.game === prefer) - Number(a.game === prefer)),
    [timers, prefer],
  );
  if (ordered.length === 0) return null;
  const shown = open ? ordered : ordered.slice(0, 1);
  const rest = ordered.length - 1;

  return (
    <section
      aria-label="Tournament clocks"
      className="flex flex-col rounded-[var(--radius-card)] bg-surface px-3.5 py-1"
    >
      {shown.map((wire, index) => {
        const reading = readRoomTimer(wire, now);
        const ends = wire.endsAt ? Date.parse(wire.endsAt) - now : null;
        const warn =
          reading.atTime || (ends !== null && ends > 0 && ends < CLOCK_WARN_MS);
        return (
          <div
            key={wire.id}
            className={cn(
              "flex min-h-11 items-center gap-3",
              index > 0 && "border-t border-border",
            )}
          >
            <p className="min-w-0 flex-1 truncate text-[15px] font-bold text-text-primary">
              {wire.gameName}
            </p>
            <p
              suppressHydrationWarning
              className={cn(
                "shrink-0 truncate text-[13px]",
                warn ? "text-warning" : "text-text-muted",
              )}
            >
              {reading.atTime
                ? reading.label
                : wire.round !== null
                  ? `Round ${wire.round}`
                  : reading.label}
            </p>
            <p
              suppressHydrationWarning
              className={cn(
                "min-w-16 shrink-0 text-right text-[19px] font-extrabold tabular-nums",
                warn ? "text-warning" : "text-text-primary",
              )}
            >
              {reading.clock}
            </p>
          </div>
        );
      })}
      {rest > 0 && (
        <button
          type="button"
          onClick={() => setOpen((value) => !value)}
          aria-expanded={open}
          className="flex min-h-9 cursor-pointer items-center gap-1 border-t border-border text-[13px] font-semibold text-text-muted hover:text-text-secondary"
        >
          {open ? FEWER_CLOCKS : moreClocks(rest)}
          {open ? (
            <ChevronUp className="size-3.5" aria-hidden="true" />
          ) : (
            <ChevronDown className="size-3.5" aria-hidden="true" />
          )}
        </button>
      )}
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* You                                                                  */
/* ------------------------------------------------------------------ */

function StatusSwitch({ open, count }: { open: boolean; count: number }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      role="switch"
      aria-checked={open}
      aria-label={OPEN_TO_TRADES}
      disabled={pending}
      className={cn(
        "flex min-w-0 flex-1 cursor-pointer flex-col items-start gap-0.5 text-left",
        pending && "opacity-60",
      )}
    >
      <span className="flex items-center gap-2">
        <span
          aria-hidden="true"
          className={cn(
            "size-[9px] shrink-0 rounded-full",
            open ? "bg-accent" : "bg-text-muted",
          )}
        />
        <span className="text-[15px] font-bold text-text-primary">
          {yourStatusLine(open)}
        </span>
        {pending ? (
          <Loader2
            className="size-3.5 animate-spin text-text-muted"
            aria-hidden="true"
          />
        ) : (
          <ChevronsUpDown className="size-3.5 text-text-muted" aria-hidden="true" />
        )}
      </span>
      <span className="ml-[17px] text-[13px] text-text-muted">
        {activeFlaresLine(count)}
      </span>
    </button>
  );
}

/**
 * Your own place in the room, at the top: what people see about you
 * (a tap switches Open to trades and Just browsing), how many Flares
 * you have up, and Manage, which opens your Flares in place with Post a
 * Flare under them.
 */
export function PresenceBar({
  code,
  open,
  count,
  initialExpanded,
  canPost,
  children,
}: {
  code: string;
  open: boolean;
  count: number;
  /** Open on arrival when somebody has offered on one of your Flares. */
  initialExpanded: boolean;
  /** An account with a seat while the board is writable. */
  canPost: boolean;
  /** Your Flares as rows, drawn on the server. */
  children: ReactNode;
}) {
  const [expanded, setExpanded] = useState(initialExpanded);

  /* The offers line links here; the panel opens to meet it. */
  useEffect(() => {
    const onHash = () => {
      if (window.location.hash === `#${YOUR_FLARES_ID}`) setExpanded(true);
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  return (
    <section
      id={YOUR_FLARES_ID}
      data-tour="room:yours"
      className="flex scroll-mt-4 flex-col gap-3 rounded-[var(--radius-card)] bg-surface px-3.5 py-3"
    >
      <div className="flex items-center gap-3">
        <form action={setOpenToTradesAction} className="flex min-w-0 flex-1">
          <input type="hidden" name="code" value={code} />
          <input type="hidden" name="open" value={open ? "off" : "on"} />
          <StatusSwitch open={open} count={count} />
        </form>
        <button
          type="button"
          onClick={() => setExpanded((value) => !value)}
          aria-expanded={expanded}
          aria-controls={`${YOUR_FLARES_ID}-panel`}
          className="flex min-h-9 shrink-0 cursor-pointer items-center gap-0.5 text-[15px] font-bold text-accent hover:text-accent-hover"
        >
          {expanded ? DONE : MANAGE}
          {!expanded && <ChevronRight className="size-4" aria-hidden="true" />}
        </button>
      </div>
      <div
        id={`${YOUR_FLARES_ID}-panel`}
        hidden={!expanded}
        className={cn("flex flex-col gap-3", !expanded && "hidden")}
      >
        {children}
        {canPost && (
          <button
            type="button"
            onClick={() => window.dispatchEvent(new Event(OPEN_COMPOSER_EVENT))}
            className={cn(buttonStyles("secondary", "md"), "w-full")}
          >
            {POST_A_FLARE}
          </button>
        )}
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Message                                                              */
/* ------------------------------------------------------------------ */

/**
 * Opens (or finds) the direct conversation with a player and goes
 * there. Nothing is written for you: the thread opens empty.
 */
function useMessage(playerId: string) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const open = () => {
    if (pending) return;
    setError(null);
    start(async () => {
      const result = await openDirectThreadAction(playerId);
      if (!result.ok) {
        setError(result.message);
        return;
      }
      router.push(`/local?thread=${encodeURIComponent(result.threadId)}`);
    });
  };
  return { open, pending, error };
}

function MessageIcon({ playerId, name }: { playerId: string; name: string }) {
  const { open, pending, error } = useMessage(playerId);
  return (
    <span className="flex shrink-0 flex-col items-end gap-1">
      <button
        type="button"
        onClick={open}
        disabled={pending}
        aria-label={`${MESSAGE} ${name}`}
        title={`${MESSAGE} ${name}`}
        className="inline-flex size-10 cursor-pointer items-center justify-center rounded-full bg-surface text-text-primary transition-colors hover:bg-elevated"
      >
        {pending ? (
          <Loader2 className="size-[18px] animate-spin" aria-hidden="true" />
        ) : (
          <MessageCircle className="size-[18px]" aria-hidden="true" />
        )}
      </button>
      {error && (
        <span role="alert" className="max-w-40 text-right text-xs text-danger">
          {error}
        </span>
      )}
    </span>
  );
}

function MessageWide({ playerId }: { playerId: string }) {
  const { open, pending, error } = useMessage(playerId);
  return (
    <span className="flex min-w-0 flex-1 flex-col gap-1">
      <button
        type="button"
        onClick={open}
        disabled={pending}
        className={cn(buttonStyles("primary", "md"), "w-full")}
      >
        {pending && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
        {MESSAGE}
      </button>
      {error && (
        <span role="alert" className="text-xs text-danger">
          {error}
        </span>
      )}
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* A card tile                                                          */
/* ------------------------------------------------------------------ */

/**
 * One card, big: the art, the variant in its corner, how many when more
 * than one, and a lime ring when it crosses with you. A tap opens the
 * card the way every card on the site opens, with its offer inside.
 */
function RoomCardTile({
  tile,
  siblings,
  position,
  imagesEnabled,
  sizes,
}: {
  tile: RoomTile;
  siblings: ZoomCard[];
  position: number;
  imagesEnabled: boolean;
  sizes: string;
}) {
  return (
    <div
      className={cn(
        "relative flex rounded-[8px] p-0.5 ring-2",
        tile.match
          ? "shadow-[0_0_14px_-4px_var(--color-accent)] ring-accent"
          : "ring-transparent",
        tile.dim && "opacity-60 grayscale",
      )}
    >
      <CardImageZoom
        imageUrl={tile.zoom.imageUrl}
        exactName={tile.zoom.exactName}
        cardNumber={tile.zoom.cardNumber}
        anyPrinting={tile.zoom.anyPrinting}
        caption={tile.zoom.caption}
        note={tile.zoom.note}
        lookingFor={tile.zoom.lookingFor}
        direction={tile.zoom.direction}
        stillNeeds={tile.zoom.stillNeeds}
        terms={tile.zoom.terms}
        pledges={tile.zoom.pledges}
        youHave={tile.zoom.youHave}
        offer={tile.zoom.offer}
        enabled={imagesEnabled}
        siblings={siblings}
        position={position}
        thumbClassName="w-full"
        thumbSizes={sizes}
      />
      {tile.match && (
        <span className="sr-only">
          {tile.intent === "showcase" ? `, ${YOU_WANT_THIS}` : ", You have this"}
        </span>
      )}
      {tile.badge && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-1.5 left-1.5 rounded-[5px] bg-canvas/80 px-1.5 py-px text-[10px] font-extrabold tracking-wide text-text-primary"
        >
          {tile.badge}
        </span>
      )}
      <QuantityBadge
        quantity={tile.quantity}
        size="md"
        className="pointer-events-none absolute top-1.5 right-1.5"
      />
    </div>
  );
}

/** "Looking for · 3" with its glyph: words, not just a colour. */
function SideLabel({ side, count }: { side: "want" | "showcase"; count: number }) {
  const want = side === "want";
  const Icon = want ? Search : Tag;
  return (
    <p
      className={cn(
        "flex items-center gap-1.5 text-[13px] font-bold",
        want ? "text-accent" : "text-text-primary",
      )}
    >
      <Icon className="size-[13px]" aria-hidden="true" />
      {sideLabel(side, count)}
    </p>
  );
}

/* ------------------------------------------------------------------ */
/* A player                                                             */
/* ------------------------------------------------------------------ */

function StatusLine({ open, matches }: { open: boolean; matches: number }) {
  const matchLine = playerMatchLine(matches);
  return (
    <span className="flex min-w-0 items-center gap-1.5 text-[13px] text-text-secondary">
      <span
        aria-hidden="true"
        className={cn(
          "size-[7px] shrink-0 rounded-full",
          open ? "bg-accent" : "bg-text-muted",
        )}
      />
      <span className="min-w-0 truncate">
        {open ? OPEN_TO_TRADES : JUST_BROWSING}
        {matchLine && (
          <span className="font-bold text-accent">{` · ${matchLine}`}</span>
        )}
      </span>
    </span>
  );
}

/**
 * One player as a small open binder: who, whether they are trading,
 * then what they are looking for and what they are offering, each its
 * own labelled row of big cards. Message is an icon on their line;
 * View binder is a quiet word under the cards.
 */
function PlayerSection({
  person,
  tiles,
  matches,
  code,
  imagesEnabled,
  canMessage,
}: {
  person: RoomPerson;
  tiles: RoomTile[];
  matches: number;
  code: string;
  imagesEnabled: boolean;
  canMessage: boolean;
}) {
  /* Cards that cross with you lead their row: the part that concerns you. */
  const first = (list: RoomTile[]) =>
    list
      .map((tile, index) => ({ tile, index }))
      .sort((a, b) => Number(b.tile.match) - Number(a.tile.match) || a.index - b.index)
      .map((entry) => entry.tile);
  const wants = first(tiles.filter((tile) => tile.intent === "want"));
  const offers = first(tiles.filter((tile) => tile.intent === "showcase"));
  const shelf = [...wants, ...offers];
  const zooms = shelf.map((tile) => tile.zoom);
  const holdLine = youHoldLine(wants.filter((tile) => tile.held).length);
  const headingId = `room-player-${person.sessionId}`;

  const rail = (list: RoomTile[], offset: number, side: "want" | "showcase") => (
    <ul
      aria-label={sideLabel(side, list.length)}
      className="-mx-5 flex gap-2.5 overflow-x-auto px-5 py-1 sm:mx-0 sm:px-0"
    >
      {list.map((tile, index) => (
        <li key={tile.id} className="w-[calc((100%-1.5rem)/3.6)] shrink-0 sm:w-36">
          <RoomCardTile
            tile={tile}
            siblings={zooms}
            position={offset + index}
            imagesEnabled={imagesEnabled}
            sizes="(min-width: 640px) 144px, 30vw"
          />
        </li>
      ))}
    </ul>
  );

  return (
    <li
      aria-labelledby={headingId}
      className="flex flex-col gap-3 border-t border-border pt-5 first:border-t-0 first:pt-0"
    >
      <div className="flex items-center gap-3">
        <span id={headingId} className="flex min-w-0 flex-1 items-center gap-3">
          {person.playerId ? (
            <PlayerPeek
              playerId={person.playerId}
              displayName={person.name}
              seed={person.sessionId}
              avatarUrl={person.avatarUrl}
              frame={person.frame}
              ring={person.ring}
              aura={person.aura}
              ringArt={person.ringArt}
              auraArt={person.auraArt}
              imagesEnabled={imagesEnabled}
              nameClassName="text-[17px] font-bold"
              size="md"
              className="min-w-0 flex-1"
              below={<StatusLine open={person.open} matches={matches} />}
            />
          ) : (
            <>
              <PlayerAvatar
                displayName={person.name}
                seed={person.sessionId}
                avatarUrl={person.avatarUrl}
                frame={person.frame}
                ring={person.ring}
                aura={person.aura}
                ringArt={person.ringArt}
                auraArt={person.auraArt}
                size="md"
                className="size-11!"
              />
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="truncate text-[17px] font-bold text-text-primary">
                  {person.name}
                </span>
                <StatusLine open={person.open} matches={matches} />
              </span>
            </>
          )}
        </span>
        {canMessage && person.playerId && (
          <MessageIcon playerId={person.playerId} name={person.name} />
        )}
      </div>

      {wants.length > 0 && (
        <div className="flex flex-col gap-2">
          <SideLabel side="want" count={wants.length} />
          {rail(wants, 0, "want")}
        </div>
      )}
      {offers.length > 0 && (
        <div className="flex flex-col gap-2">
          <SideLabel side="showcase" count={offers.length} />
          {rail(offers, wants.length, "showcase")}
        </div>
      )}

      {(holdLine || person.playerId) && (
        <div className="flex items-center justify-between gap-3">
          <span className="text-sm font-bold text-accent">{holdLine ?? ""}</span>
          {person.playerId && (
            <Link
              href={`/e/${code}/p/${person.playerId}`}
              className="inline-flex items-center gap-0.5 text-sm font-semibold text-text-secondary hover:text-text-primary"
            >
              {VIEW_BINDER}
              <ChevronRight className="size-3.5 text-text-muted" aria-hidden="true" />
            </Link>
          )}
        </div>
      )}
    </li>
  );
}

/* ------------------------------------------------------------------ */
/* Matches                                                              */
/* ------------------------------------------------------------------ */

function MatchArt({
  card,
  imagesEnabled,
  direction,
}: {
  card: MatchCard;
  imagesEnabled: boolean;
  direction: "want" | "showcase";
}) {
  return (
    <CardImageZoom
      imageUrl={card.imageUrl}
      exactName={card.name}
      cardNumber={card.number}
      enabled={imagesEnabled}
      anyPrinting={!card.printingLabel}
      caption={card.printingLabel ?? "Any printing"}
      direction={direction}
      thumbClassName="w-full"
      thumbSizes="(min-width: 640px) 150px, 40vw"
    />
  );
}

function MatchShell({
  player,
  headline,
  code,
  canMessage,
  children,
}: {
  player: MatchPlayer;
  headline: string;
  code: string;
  canMessage: boolean;
  children: ReactNode;
}) {
  return (
    <li className="flex flex-col gap-3 border-t border-border pt-5 first:border-t-0 first:pt-0">
      <div className="flex items-center gap-3">
        <PlayerAvatar
          displayName={player.displayName}
          seed={player.playerId}
          avatarUrl={player.avatarUrl}
          frame={player.frame}
          ring={player.ring}
          aura={player.aura}
          size="sm"
          className="size-9!"
        />
        <p className="min-w-0 flex-1 text-base font-bold text-text-primary">
          {headline}
        </p>
      </div>
      {children}
      <div className="flex gap-2">
        <Link
          href={`/e/${code}/p/${player.playerId}`}
          className={cn(buttonStyles("secondary", "md"), "flex-1")}
        >
          {VIEW_MATCH}
        </Link>
        {canMessage && <MessageWide playerId={player.playerId} />}
      </div>
    </li>
  );
}

/**
 * Your matches here, the matcher's own answer: a trade both ways first,
 * then cards of yours someone wants, then cards you want someone has.
 * Nothing is sent from here; Message opens a conversation for you to
 * write.
 */
function MatchList({
  matches,
  code,
  imagesEnabled,
  canMessage,
}: {
  matches: RoomMatches;
  code: string;
  imagesEnabled: boolean;
  canMessage: boolean;
}) {
  const mutualIds = new Set(matches.mutual.map((m) => m.player.playerId));
  const theyWant = matches.theyWant.filter((m) => !mutualIds.has(m.player.playerId));
  const theyHave = matches.theyHave.filter((m) => !mutualIds.has(m.player.playerId));

  if (matches.mutual.length + theyWant.length + theyHave.length === 0) {
    return (
      <div className="flex flex-col items-center gap-2 py-12 text-center">
        <ArrowLeftRight className="size-7 text-text-muted" aria-hidden="true" />
        <p className="text-[15px] font-semibold text-text-secondary">{NO_MATCHES}</p>
        <p className="max-w-xs text-[13px] text-text-muted">{NO_MATCHES_HINT}</p>
      </div>
    );
  }

  const row = (cards: MatchCard[], direction: "want" | "showcase") => (
    <ul className="-mx-5 flex gap-2.5 overflow-x-auto px-5 py-1 sm:mx-0 sm:px-0">
      {cards.map((card) => (
        <li key={card.cardId} className="w-28 shrink-0">
          <MatchArt card={card} imagesEnabled={imagesEnabled} direction={direction} />
        </li>
      ))}
    </ul>
  );

  return (
    <ul className="flex flex-col gap-5">
      {matches.mutual.map((m) => (
        <MatchShell
          key={`mutual-${m.player.playerId}`}
          player={m.player}
          headline={mutualHeadline(m.player.displayName)}
          code={code}
          canMessage={canMessage}
        >
          <div className="grid grid-cols-2 gap-4">
            <div className="flex max-w-[150px] flex-col gap-1.5">
              <p className="text-[13px] font-bold text-text-secondary">{YOU_HAVE}</p>
              {m.theyWant[0] && (
                <MatchArt
                  card={m.theyWant[0]}
                  imagesEnabled={imagesEnabled}
                  direction="want"
                />
              )}
              <p className="text-xs text-text-muted">
                {theyWantThis(m.player.displayName)}
              </p>
            </div>
            <div className="flex max-w-[150px] flex-col gap-1.5">
              <p className="text-[13px] font-bold text-text-secondary">
                {theyHaveLabel(m.player.displayName)}
              </p>
              {m.youWant[0] && (
                <MatchArt
                  card={m.youWant[0]}
                  imagesEnabled={imagesEnabled}
                  direction="showcase"
                />
              )}
              <p className="text-xs text-text-muted">{YOU_WANT_THIS}</p>
            </div>
          </div>
        </MatchShell>
      ))}
      {theyWant.map((m) => (
        <MatchShell
          key={`want-${m.player.playerId}`}
          player={m.player}
          headline={theyWantHeadline(m.player.displayName, m.cards[0]?.name ?? "card")}
          code={code}
          canMessage={canMessage}
        >
          {row(m.cards, "want")}
        </MatchShell>
      ))}
      {theyHave.map((m) => (
        <MatchShell
          key={`have-${m.player.playerId}`}
          player={m.player}
          headline={theyHaveHeadline(
            m.player.displayName,
            m.cards.some((c) => c.source === "flare"),
          )}
          code={code}
          canMessage={canMessage}
        >
          {row(
            m.cards.map(({ card }) => card),
            "showcase",
          )}
        </MatchShell>
      ))}
    </ul>
  );
}

/* ------------------------------------------------------------------ */
/* The Cards view                                                       */
/* ------------------------------------------------------------------ */

/**
 * Every card in the room as one grid, three across on a phone: who it
 * belongs to, which way it points, and whether it is a match. Search
 * reads names and set numbers; the filter is one short row. Drawn
 * GRID_PAGE at a time so a 150-player room stays light.
 */
export function CardGrid({
  tiles,
  people,
  code,
  imagesEnabled,
}: {
  tiles: RoomTile[];
  people: Map<string, RoomPerson>;
  code: string;
  imagesEnabled: boolean;
}) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<CardFilter>("all");
  const [limit, setLimit] = useState(GRID_PAGE);
  const needle = query.trim().toLowerCase();
  const shown = tiles.filter(
    (tile) =>
      (filter === "all" || tile.intent === filter) &&
      (!needle ||
        tile.cardName.toLowerCase().includes(needle) ||
        tile.cardNumber.toLowerCase().includes(needle)),
  );
  const page = shown.slice(0, limit);
  const zooms = page.map((tile) => tile.zoom);

  return (
    <div className="flex flex-col gap-3">
      <label className="flex min-h-10 items-center gap-2 rounded-[var(--radius-control)] bg-surface px-3 focus-within:ring-2 focus-within:ring-accent">
        <Search className="size-4 shrink-0 text-text-muted" aria-hidden="true" />
        <span className="sr-only">{SEARCH_CARDS}</span>
        <input
          type="search"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setLimit(GRID_PAGE);
          }}
          placeholder={SEARCH_CARDS}
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          className="min-w-0 flex-1 bg-transparent py-2 text-[15px] text-text-primary placeholder:text-text-muted focus:outline-none"
        />
      </label>
      <div className="flex gap-2">
        {CARD_FILTERS.map((entry) => {
          const on = entry.id === filter;
          return (
            <button
              key={entry.id}
              type="button"
              aria-pressed={on}
              onClick={() => {
                setFilter(entry.id);
                setLimit(GRID_PAGE);
              }}
              className={cn(
                "min-h-8 cursor-pointer rounded-full border px-3 text-[13px] font-bold",
                on
                  ? "border-text-primary text-text-primary"
                  : "border-border text-text-secondary hover:border-border-strong",
              )}
            >
              {entry.label}
            </button>
          );
        })}
      </div>
      {shown.length === 0 ? (
        <p className="py-12 text-center text-sm text-text-muted">{NO_CARDS_FOUND}</p>
      ) : (
        <ul className="grid grid-cols-3 gap-2.5 sm:grid-cols-4">
          {page.map((tile, index) => {
            const person = people.get(tile.sessionId);
            const name = person?.name ?? "A player";
            const want = tile.intent === "want";
            const owner = (
              <>
                <PlayerAvatar
                  displayName={name}
                  seed={tile.sessionId}
                  avatarUrl={person?.avatarUrl ?? null}
                  size="sm"
                  className="size-[18px]! text-[8px]"
                />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-xs font-semibold text-text-primary">
                    {name}
                  </span>
                  <span
                    className={cn(
                      "truncate text-[11px] font-semibold",
                      want ? "text-accent" : "text-text-secondary",
                    )}
                  >
                    {want ? LOOKING_FOR : OFFERING}
                  </span>
                </span>
              </>
            );
            return (
              <li key={tile.id} className="flex min-w-0 flex-col gap-1.5">
                <RoomCardTile
                  tile={tile}
                  siblings={zooms}
                  position={index}
                  imagesEnabled={imagesEnabled}
                  sizes="(min-width: 640px) 160px, 33vw"
                />
                {person?.playerId ? (
                  <Link
                    href={`/e/${code}/p/${person.playerId}`}
                    aria-label={`${name}, ${want ? LOOKING_FOR : OFFERING}`}
                    className="flex min-w-0 items-center gap-1.5"
                  >
                    {owner}
                  </Link>
                ) : (
                  <span className="flex min-w-0 items-center gap-1.5">{owner}</span>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {shown.length > limit && (
        <button
          type="button"
          onClick={() => setLimit((value) => value + GRID_PAGE)}
          className="min-h-10 cursor-pointer self-center px-4 text-sm font-bold text-accent hover:text-accent-hover"
        >
          {`Show ${Math.min(GRID_PAGE, shown.length - limit)} more`}
        </button>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* The board: the switch, then players, matches or cards                */
/* ------------------------------------------------------------------ */

/* Players or Cards, remembered on this device. Read through
   useSyncExternalStore so the server's render (players) and the
   browser's agree, then the remembered choice takes over. */
const VIEW_EVENT = "cardflare:room-view";

function readView(): RoomView {
  try {
    return window.localStorage.getItem(ROOM_VIEW_KEY) === "cards" ? "cards" : "players";
  } catch {
    return "players";
  }
}

function onViewChange(changed: () => void): () => void {
  window.addEventListener(VIEW_EVENT, changed);
  window.addEventListener("storage", changed);
  return () => {
    window.removeEventListener(VIEW_EVENT, changed);
    window.removeEventListener("storage", changed);
  };
}

let viewHere: RoomView | null = null;

function chooseView(view: RoomView): void {
  viewHere = view;
  try {
    window.localStorage.setItem(ROOM_VIEW_KEY, view);
  } catch {
    /* Private mode: this visit remembers it in memory. */
  }
  window.dispatchEvent(new Event(VIEW_EVENT));
}

/**
 * The room below your own panel: the game chips, the switch (All Flares
 * or Matches, and Players or Cards), then the people, the matches or
 * the grid.
 */
export function TradeRoomBoard({
  code,
  imagesEnabled,
  people,
  order,
  tiles,
  perPlayer,
  matches,
  matchCount,
  canMessage,
  emptyLine,
  chips,
}: {
  code: string;
  imagesEnabled: boolean;
  people: RoomPerson[];
  /** Other players' sections, already in the order that helps. */
  order: string[];
  /** Everybody else's cards on the board (the chosen game). */
  tiles: RoomTile[];
  perPlayer: Record<string, number>;
  matches: RoomMatches;
  matchCount: number;
  /** An account can start a conversation; a guest cannot. */
  canMessage: boolean;
  /** What the Players view says with nobody to draw. */
  emptyLine: string;
  /** The game chips, drawn on the server. */
  chips: ReactNode;
}) {
  const [mode, setMode] = useState<RoomMode>("all");
  const view = useSyncExternalStore(
    onViewChange,
    () => viewHere ?? readView(),
    () => "players" as RoomView,
  );
  const byId = useMemo(
    () => new Map(people.map((person) => [person.sessionId, person])),
    [people],
  );
  const bySession = useMemo(() => {
    const map = new Map<string, RoomTile[]>();
    for (const tile of tiles) {
      const list = map.get(tile.sessionId) ?? [];
      list.push(tile);
      map.set(tile.sessionId, list);
    }
    return map;
  }, [tiles]);
  const next: RoomView = view === "players" ? "cards" : "players";

  const segment = (key: RoomMode, label: string) => {
    const on = mode === key;
    return (
      <button
        key={key}
        type="button"
        role="tab"
        aria-selected={on}
        onClick={() => setMode(key)}
        className={cn(
          "min-h-[34px] cursor-pointer rounded-full px-3.5 text-sm font-bold tabular-nums",
          on
            ? "bg-text-primary text-canvas"
            : "text-text-secondary hover:text-text-primary",
        )}
      >
        {label}
      </button>
    );
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3">
        {chips}
        <div className="flex items-center gap-1">
          <div role="tablist" className="flex rounded-full bg-surface p-[3px]">
            {segment("all", ALL_FLARES)}
            {segment("matches", matchesTab(matchCount))}
          </div>
          <span className="flex-1" />
          <button
            type="button"
            onClick={() => chooseView(next)}
            aria-label={`Show ${next === "cards" ? CARDS_VIEW : PLAYERS_VIEW}`}
            title={next === "cards" ? CARDS_VIEW : PLAYERS_VIEW}
            className="inline-flex size-10 cursor-pointer items-center justify-center rounded-full bg-surface text-text-primary hover:bg-elevated"
          >
            {view === "players" ? (
              <LayoutGrid className="size-[19px]" aria-hidden="true" />
            ) : (
              <Users className="size-[19px]" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      <section aria-label={FLARES_AT_THIS_NIGHT} data-tour="room:board">
        {view === "cards" ? (
          <CardGrid
            tiles={mode === "matches" ? tiles.filter((tile) => tile.match) : tiles}
            people={byId}
            code={code}
            imagesEnabled={imagesEnabled}
          />
        ) : mode === "matches" ? (
          <MatchList
            matches={matches}
            code={code}
            imagesEnabled={imagesEnabled}
            canMessage={canMessage}
          />
        ) : order.length === 0 ? (
          <p className="py-12 text-center text-text-secondary">{emptyLine}</p>
        ) : (
          <ul className="flex flex-col gap-5">
            {order.map((id) => {
              const person = byId.get(id);
              if (!person) return null;
              return (
                <PlayerSection
                  key={id}
                  person={person}
                  tiles={bySession.get(id) ?? []}
                  matches={person.playerId ? (perPlayer[person.playerId] ?? 0) : 0}
                  code={code}
                  imagesEnabled={imagesEnabled}
                  canMessage={canMessage}
                />
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
