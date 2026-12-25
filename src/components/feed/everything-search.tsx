"use client";

import Image from "next/image";
import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { Clock, Search, X } from "lucide-react";

import {
  readRecent,
  recentKey,
  withRecent,
  writeRecent,
} from "@/components/feed/recent-searches";
import { PlayerAvatar } from "@/components/players/player-avatar";
import { VerifiedMark } from "@/components/stores/verified-mark";
import { TextInput } from "@/components/ui/controls";
import { isRenderableImageUrl } from "@/lib/cards/images";
import {
  MAX_QUERY_LENGTH,
  pickBasePrinting,
  type CardResult,
} from "@/lib/cards/schema";
import { cn } from "@/lib/cn";
import { searchEmpty } from "@/lib/copy/empty-copy";
import { gameShortName, TCG_GAMES, type GameSlug } from "@/lib/players/games-catalog";
import { formatHandle } from "@/lib/players/handle";
import type { FoundPlayer } from "@/lib/players/search";
import {
  askSearch,
  SEARCH_FAILED,
  SEARCH_FAILED_HINT,
  type SearchAnswer,
  type SearchKind,
} from "@/lib/search/ask";
import {
  matchScore,
  rankBy,
  readQuery,
  SEARCH_TABS,
  TOP_LIMITS,
  topOrder,
  type SearchTab,
  type TopSection,
} from "@/lib/search/rank";
import type { FoundStore } from "@/lib/stores/search";
import { storeHandleLabel, storePath } from "@/lib/stores/store-handle";

/**
 * One search for everything, from the Feed.
 *
 * One field, and four tabs under it: Top, Players, Cards, Stores
 * (SEARCH_TABS, shared with the app). The founder: "When I search for
 * someone named Luffy as a username, a bunch of Luffy cards pop up,
 * with the username being all the way at the bottom." So every list is
 * ranked by how well it matches (src/lib/search/rank.ts), and Top puts
 * a player or store whose name IS the search, or starts with it, above
 * the cards. Top shows a few of each (TOP_LIMITS) with "See all", which
 * is the tab. A search starting "@" asks for players and nothing else.
 *
 * Before anything is typed, the recent searches on this device, newest
 * first, with a Clear. A search is remembered when a result is opened
 * or the field is submitted, the way Instagram's is, so half-typed
 * words never fill the list.
 *
 * Searching as you type, after two characters and a short pause, in one
 * request for all three kinds (src/lib/search/ask.ts), so the tabs never
 * show a card for one word and a player for the last. A newer search calls
 * off the one before it.
 *
 * When the asking itself failed (no signal), the page says that, with
 * Try again: "Nothing matched that." was an answer nobody had given. A
 * kind that failed while others have rows stays quiet. The profile keeps its
 * own player search (player-search.tsx); the app's Search screen is
 * this component, drawn the same.
 *
 * When nothing matched, it says so and says what to try
 * (src/lib/copy/empty-copy.ts, the app's words): on a kind's tab with
 * other kinds matched it names them, with one button back to Top.
 */

interface Found {
  /** What was asked, without the "@". */
  text: string;
  cards: CardResult[];
  players: FoundPlayer[];
  stores: FoundStore[];
  /** The kinds that could not be asked: not the same as none matching. */
  failed: SearchKind[];
}

const DEBOUNCE_MS = 250;
const MIN_CHARS = 2;

/* How each kind is matched: players and stores by name and handle,
   cards by name and number. */
const playerScore = (text: string) => (person: FoundPlayer) =>
  matchScore(text, [person.displayName, person.handle]);
const storeScore = (text: string) => (store: FoundStore) =>
  matchScore(text, [store.name, store.handle]);
const cardScore = (text: string) => (card: CardResult) =>
  matchScore(text, [card.exactName, card.canonicalCardNumber]);

const best = <T,>(items: T[], score: (item: T) => number) =>
  items.reduce((top, item) => Math.max(top, score(item)), 0);

/** Games with no cards in the catalogue yet: a tile, not a link. */
const NO_CATALOG: ReadonlySet<string> = new Set(["flesh-and-blood"]);

export function EverythingSearch({
  account = null,
  flaredCardIds = [],
  game: hubGame = null,
  adding: composerAdding = false,
  showcaseReturn,
  onOpenCard,
  onChatPick,
}: {
  /**
   * The message box's "+" (chat-cards.tsx, 2026-12-03): cards only, and
   * a result is handed back here instead of opening its page, so the
   * picker can show its arts and add the one chosen. The app's
   * SearchLabScreen takes `chatPick`.
   */
  onChatPick?: (card: CardResult) => void;
  /** As "Add cards" from the composer (/search?adding=1): cards only. */
  adding?: boolean;
  /**
   * The Showcase's Add a card (add-showcase-form.tsx): cards only, and a
   * result opens the card's own view as ever, with ?showcase=<this path>
   * so it offers "Add to showcase" for the art on show - every alt art
   * can be chosen. A game's tile chooses that game here instead of
   * leaving for its hub. The app's SearchLabScreen takes `showcase`.
   */
  showcaseReturn?: string;
  /** A result was opened: the sheet around this search steps aside. */
  onOpenCard?: () => void;
  account?: string | null;
  /** Cards on your open Flares: a "Flared" tag on the result. */
  flaredCardIds?: string[];
  /** Cards from one game only, from its hub's "Search Lorcana". */
  game?: GameSlug | null;
}) {
  const picking = showcaseReturn !== undefined || onChatPick !== undefined;
  /* Players and stores are not something a Flare or a showcase holds. */
  const adding = composerAdding || picking;
  /* Picking: a game chosen from its tile, here, until it is cleared. */
  const [pickedGame, setPickedGame] = useState<GameSlug | null>(null);
  const game = picking ? pickedGame : hubGame;

  const [query, setQuery] = useState("");
  const [found, setFound] = useState<Found | null>(null);
  const [tab, setTab] = useState<SearchTab>("top");

  /* This component only ever draws in the browser (SearchPanel skips
     the server render), so the device's list is read on the client,
     never during a server render. */
  const storageKey = recentKey(account);
  const [recent, setRecent] = useState<string[]>(() => readRecent(storageKey));

  /* The debounce, and the guard against answers landing out of order.
     Driven from the change handler, not an effect: typing is the event,
     so the event handler is where the work belongs. */
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const asked = useRef<AbortController | null>(null);
  /* Try again was pressed, and its answer is still out. */
  const [retrying, setRetrying] = useState(false);

  /* Nobody is waiting for an answer once this is off the page. */
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
      asked.current?.abort();
    },
    [],
  );

  const { playersOnly } = readQuery(query);
  /* "@" is a handle search, whichever tab was open: handles are one pool
     for players and stores (2026-12-25), so it asks both and never
     cards, and the Cards tab rests. Adding cards to a Flare is cards and
     nothing else. */
  const shown: SearchTab = adding
    ? "cards"
    : playersOnly && tab === "cards"
      ? "top"
      : tab;

  const search = (value: string, inGame: GameSlug | null = game) => {
    setQuery(value);
    if (timer.current) clearTimeout(timer.current);
    asked.current?.abort();
    setRetrying(false);

    if (readQuery(value).text.length < MIN_CHARS) {
      setFound(null);
      return;
    }
    timer.current = setTimeout(() => void ask(value, inGame), DEBOUNCE_MS);
  };

  /** One search, asked now. */
  const ask = async (value: string, inGame: GameSlug | null) => {
    const { text, playersOnly: onlyPlayers } = readQuery(value);
    const kinds: SearchKind[] = adding
      ? ["cards"]
      : onlyPlayers
        ? ["players", "stores"]
        : ["cards", "players", "stores"];
    const controller = new AbortController();
    asked.current = controller;

    let answer: Partial<SearchAnswer>;
    try {
      answer = await askSearch(text, kinds, {
        game: inGame,
        signal: controller.signal,
      });
    } catch {
      answer = {};
    }
    /* Called off: a newer search is on its way, or the page is gone. */
    if (controller.signal.aborted) return;

    const cards = answer.cards ?? [];
    const players = answer.players ?? [];
    const stores = answer.stores ?? [];
    setRetrying(false);
    setFound({
      text,
      cards: rankBy(cards, cardScore(text)),
      players: rankBy(players, playerScore(text)),
      stores: rankBy(stores, storeScore(text)),
      failed: kinds.filter((kind) => !answer[kind]),
    });
  };

  const retry = () => {
    if (retrying) return;
    setRetrying(true);
    void ask(query, game);
  };

  const remember = (value: string) => {
    const next = withRecent(recent, value);
    setRecent(next);
    writeRecent(storageKey, next);
  };

  const clearRecent = () => {
    setRecent([]);
    writeRecent(storageKey, []);
  };

  /* The sections a tab draws, in order, and how many rows of each. */
  const sections: { kind: TopSection; limit?: number }[] =
    shown === "top"
      ? found
        ? topOrder(
            best(found.players, playerScore(found.text)),
            best(found.stores, storeScore(found.text)),
          ).map((kind) => ({ kind, limit: TOP_LIMITS[kind] }))
        : []
      : [{ kind: shown }];

  const nothing =
    found !== null && sections.every(({ kind }) => found[kind].length === 0);

  /* Nothing to show, and one of the kinds here could not be asked. */
  const unasked =
    nothing &&
    found !== null &&
    sections.some(({ kind }) => found.failed.includes(kind));

  /* What to say when nothing matched: the line, what to try, and the
     way back to Top when another kind has rows. */
  const empty =
    nothing && !unasked && found
      ? searchEmpty(shown, {
          players: found.players.length,
          cards: found.cards.length,
          stores: found.stores.length,
        })
      : null;

  const typing = query.trim() !== "";

  /** One section, or nothing when it has no rows. */
  const section = (kind: TopSection, limit?: number) => {
    if (!found) return null;
    const rows = found[kind];
    const more =
      limit !== undefined && rows.length > limit ? () => setTab(kind) : undefined;
    const opened = () => remember(query);
    const top = shown === "top";

    switch (kind) {
      case "cards": {
        const cards = found.cards.slice(0, limit);
        return (
          found.cards.length > 0 && (
            <Section key={kind} heading="Cards" visible={top} onSeeAll={more}>
              {cards.map((card) => {
                const art = pickBasePrinting(card.printings, card.exactName)?.imageUrl;
                return (
                  <li key={card.id} className="border-t border-border first:border-t-0">
                    <RowLink
                      href={
                        showcaseReturn !== undefined
                          ? `/cards/${card.id}?showcase=${encodeURIComponent(showcaseReturn)}`
                          : `/cards/${card.id}`
                      }
                      onPick={onChatPick ? () => onChatPick(card) : undefined}
                      onClick={() => {
                        opened();
                        onOpenCard?.();
                      }}
                      className="flex w-full cursor-pointer items-center gap-3 py-2.5 text-left underline-offset-4 hover:underline"
                    >
                      {/* The art thumb: the row's shape held whether or not
                          a picture exists, so the list never reflows. */}
                      <span className="block h-14 w-10 shrink-0 overflow-hidden rounded-[4px] border border-border bg-elevated">
                        {isRenderableImageUrl(art) && (
                          /* eslint-disable-next-line @next/next/no-img-element */
                          <img
                            src={art}
                            alt=""
                            loading="lazy"
                            decoding="async"
                            className="size-full object-cover"
                          />
                        )}
                      </span>
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="flex min-w-0 items-center gap-2">
                          <span className="truncate font-semibold text-text-primary">
                            {card.exactName}
                          </span>
                          {/* Already on your Flares, any art of it: the
                              founder, "maybe just a small rounded rectangle
                              instead". A marker, not a button. */}
                          {flaredCardIds.includes(card.id) && (
                            <span
                              aria-label="On your Flares"
                              className="shrink-0 rounded-[6px] bg-accent px-1.5 py-0.5 text-[11px] leading-none font-extrabold text-accent-contrast"
                            >
                              Flared
                            </span>
                          )}
                        </span>
                        <span className="truncate text-xs text-text-muted">
                          {card.canonicalCardNumber}
                          {card.game && (
                            <>
                              <span aria-hidden="true"> · </span>
                              {gameShortName(card.game)}
                            </>
                          )}
                        </span>
                      </span>
                    </RowLink>
                  </li>
                );
              })}
            </Section>
          )
        );
      }

      case "players": {
        const players = found.players.slice(0, limit);
        return (
          found.players.length > 0 && (
            <Section key={kind} heading="Players" visible={top} onSeeAll={more}>
              {players.map((person) => (
                <li
                  key={person.playerId}
                  className="flex items-center gap-3 border-t border-border py-2.5 first:border-t-0"
                >
                  <PlayerAvatar
                    displayName={person.displayName}
                    seed={person.playerId}
                    avatarUrl={person.avatarUrl}
                    frame={person.frame}
                    ring={person.ring}
                    aura={person.aura}
                    size="sm"
                  />
                  {/* Both, because a result list is exactly where two
                      people called Zach turn up together and the handle
                      is the only thing that tells them apart. */}
                  <Link
                    href={`/p/${person.playerId}`}
                    onClick={opened}
                    className="flex min-w-0 flex-1 flex-col underline-offset-4 hover:underline"
                  >
                    <span className="truncate font-semibold text-text-primary">
                      {person.displayName}
                    </span>
                    <span className="truncate text-xs text-text-muted">
                      {formatHandle(person.handle)}
                    </span>
                  </Link>
                </li>
              ))}
            </Section>
          )
        );
      }

      case "stores": {
        const stores = found.stores.slice(0, limit);
        return (
          found.stores.length > 0 && (
            <Section key={kind} heading="Stores" visible={top} onSeeAll={more}>
              {stores.map((store) => (
                <li
                  key={store.storeId}
                  className="border-t border-border first:border-t-0"
                >
                  <Link
                    href={storePath(store)}
                    onClick={opened}
                    className="flex min-w-0 flex-col py-2.5 underline-offset-4 hover:underline"
                  >
                    <span className="flex items-center gap-1.5 truncate font-semibold text-text-primary">
                      {store.name}
                      {store.verified && <VerifiedMark className="size-4" />}
                    </span>
                    {/* "@dragonslair · Austin, TX": the handle under the
                        name, the way a player's sits under theirs. */}
                    {(storeHandleLabel(store.handle) || store.city || store.region) && (
                      <span className="truncate text-xs text-text-muted">
                        {[
                          storeHandleLabel(store.handle),
                          [store.city, store.region].filter(Boolean).join(", "),
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                    )}
                  </Link>
                </li>
              ))}
            </Section>
          )
        );
      }
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <form
        role="search"
        onSubmit={(event) => {
          event.preventDefault();
          if (readQuery(query).text.length >= MIN_CHARS) remember(query);
        }}
      >
        <label className="relative block">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-text-muted"
            aria-hidden="true"
          />
          <TextInput
            value={query}
            onChange={(event) => search(event.target.value)}
            placeholder={
              adding ? "Find a card to add" : "Search cards, players, stores"
            }
            aria-label={adding ? "Search cards" : "Search cards, players and stores"}
            autoFocus
            enterKeyHint="search"
            maxLength={MAX_QUERY_LENGTH}
            className="w-full pl-9"
          />
        </label>
      </form>

      {/* Before typing: what this device searched for last. */}
      {!typing && recent.length > 0 && (
        <section className="flex flex-col gap-1">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-xs font-semibold tracking-[0.14em] text-text-muted uppercase">
              Recent
            </h2>
            <button
              type="button"
              onClick={clearRecent}
              className="text-sm font-semibold text-accent hover:text-accent-hover"
            >
              Clear
            </button>
          </div>
          <ul className="flex flex-col">
            {recent.map((item) => (
              <li key={item} className="border-t border-border first:border-t-0">
                <button
                  type="button"
                  onClick={() => search(item)}
                  className="flex w-full items-center gap-3 py-2.5 text-left text-text-primary underline-offset-4 hover:underline"
                >
                  <Clock
                    className="size-4 shrink-0 text-text-muted"
                    aria-hidden="true"
                  />
                  <span className="truncate">{item}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* A game's hub sent you here: its cards only, until this is cleared. */}
      {game &&
        (picking ? (
          /* Picking: the game was chosen here, so it is cleared here. */
          <button
            type="button"
            onClick={() => {
              setPickedGame(null);
              search(query, null);
            }}
            className="inline-flex cursor-pointer items-center gap-1.5 self-start rounded-full bg-accent px-3 py-1.5 text-sm font-bold text-accent-contrast"
          >
            {gameShortName(game)}
            <X className="size-3.5" aria-hidden="true" />
            <span className="sr-only">Search every game</span>
          </button>
        ) : (
          <Link
            href="/search"
            className="inline-flex items-center gap-1.5 self-start rounded-full bg-accent px-3 py-1.5 text-sm font-bold text-accent-contrast"
          >
            {gameShortName(game)}
            <X className="size-3.5" aria-hidden="true" />
            <span className="sr-only">Search every game</span>
          </Link>
        ))}

      {/* Before typing: each game's hub (src/app/games/[game]), its logo
          in cardflare green, as the app's Search draws them. */}
      {!typing && !game && (
        <section className="flex flex-col gap-2">
          <h2 className="text-xs font-semibold tracking-[0.14em] text-text-muted uppercase">
            Browse by game
          </h2>
          <ul className="grid grid-cols-2 gap-2.5">
            {TCG_GAMES.map((entry) => (
              <li key={entry.slug}>
                {NO_CATALOG.has(entry.slug) ? (
                  /* No cards for it yet (Scrydex does not carry it): said,
                     not linked to an empty hub. The app's tile is the same. */
                  <span className="flex aspect-[1.6] flex-col items-center justify-center gap-1 rounded-[var(--radius-card)] border border-border bg-surface p-4 opacity-60">
                    <Image
                      src={`/games/${entry.slug}.png`}
                      alt=""
                      width={600}
                      height={260}
                      className="max-h-[70%] w-auto object-contain"
                    />
                    <span className="text-[11px] font-bold text-text-muted">
                      {entry.shortName} · Coming soon
                    </span>
                  </span>
                ) : picking ? (
                  /* Picking: that game's cards, here, not its hub. */
                  <button
                    type="button"
                    onClick={() => {
                      setPickedGame(entry.slug);
                      search(query, entry.slug);
                    }}
                    aria-label={`Search ${entry.shortName}`}
                    className="flex aspect-[1.6] w-full cursor-pointer items-center justify-center rounded-[var(--radius-card)] border border-border bg-surface p-4 transition-colors hover:border-border-strong"
                  >
                    <Image
                      src={`/games/${entry.slug}.png`}
                      alt=""
                      width={600}
                      height={260}
                      className="max-h-full w-auto object-contain"
                    />
                  </button>
                ) : (
                  <Link
                    href={`/games/${entry.slug}`}
                    aria-label={`${entry.shortName}: most hunted and searched`}
                    className="flex aspect-[1.6] items-center justify-center rounded-[var(--radius-card)] border border-border bg-surface p-4 transition-colors hover:border-border-strong"
                  >
                    <Image
                      src={`/games/${entry.slug}.png`}
                      alt=""
                      width={600}
                      height={260}
                      className="max-h-full w-auto object-contain"
                    />
                  </Link>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Top · Players · Cards · Stores, once there is something to sort. */}
      {typing && !adding && (
        <div
          role="tablist"
          aria-label="Search results"
          className="flex border-b border-border"
        >
          {SEARCH_TABS.map(({ id, label }) => {
            const on = shown === id;
            const off = playersOnly && id === "cards";
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={on}
                disabled={off}
                onClick={() => setTab(id)}
                className={cn(
                  "-mb-px flex-1 border-b-2 py-2 text-sm font-semibold transition-colors disabled:opacity-40",
                  on
                    ? "border-accent text-text-primary"
                    : "border-transparent text-text-muted hover:text-text-secondary",
                )}
              >
                {label}
              </button>
            );
          })}
        </div>
      )}

      {/* It could not be asked: said, never "nothing matched". */}
      {unasked && (
        <div role="alert" className="flex flex-col items-start gap-1">
          <p className="text-text-secondary">{SEARCH_FAILED}</p>
          <p className="text-sm text-text-muted">{SEARCH_FAILED_HINT}</p>
          <button
            type="button"
            onClick={retry}
            disabled={retrying}
            className="min-h-11 text-sm font-semibold text-accent hover:text-accent-hover"
          >
            {retrying ? "Searching…" : "Try again"}
          </button>
        </div>
      )}

      {/* Nothing matched: what is true, what to try, and one way on
          when there is one. */}
      {empty && (
        <div className="flex flex-col items-start gap-1">
          <p className="text-text-secondary">{empty.line}</p>
          <p className="text-sm text-text-muted">{empty.hint}</p>
          {empty.action && (
            <button
              type="button"
              onClick={() => setTab("top")}
              className="py-2 text-sm font-semibold text-accent hover:text-accent-hover"
            >
              {empty.action}
            </button>
          )}
        </div>
      )}

      {sections.map(({ kind, limit }) => section(kind, limit))}
    </div>
  );
}

/**
 * One section of results: the heading, its rows, and "See all" when
 * Top is holding some back. The heading is drawn on Top only; under a
 * tab it would repeat the tab's own name, so it is there for screen
 * readers alone.
 */
function Section({
  heading,
  visible,
  onSeeAll,
  children,
}: {
  heading: string;
  visible: boolean;
  onSeeAll?: () => void;
  children: ReactNode;
}) {
  return (
    <section className="flex flex-col gap-1">
      <div
        className={cn("flex items-center justify-between gap-3", !visible && "sr-only")}
      >
        <h2 className="text-xs font-semibold tracking-[0.14em] text-text-muted uppercase">
          {heading}
        </h2>
        {onSeeAll && (
          <button
            type="button"
            onClick={onSeeAll}
            className="text-sm font-semibold text-accent hover:text-accent-hover"
          >
            See all
          </button>
        )}
      </div>
      <ul className="flex flex-col">{children}</ul>
    </section>
  );
}

/**
 * A card result: its page, or, while the "+" in a conversation is
 * picking, a button that hands the card back (chat-cards.tsx).
 */
function RowLink({
  href,
  onPick,
  onClick,
  className,
  children,
}: {
  href: string;
  onPick?: () => void;
  onClick: () => void;
  className: string;
  children: ReactNode;
}) {
  if (onPick) {
    return (
      <button
        type="button"
        onClick={() => {
          onClick();
          onPick();
        }}
        className={className}
      >
        {children}
      </button>
    );
  }
  return (
    <Link href={href} onClick={onClick} className={className}>
      {children}
    </Link>
  );
}
