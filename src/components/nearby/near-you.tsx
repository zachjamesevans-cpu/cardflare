"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { XCircle } from "lucide-react";

import { CardThumbnail } from "@/components/cards/card-thumbnail";
import { PlayerAvatar } from "@/components/players/player-avatar";
import { DotsMenu, type MenuItem } from "@/components/ui/menu";
import { cn } from "@/lib/cn";
import { openDirectThreadAction } from "@/lib/local/actions";
import { stopTradingAction } from "@/lib/nearby/actions";
import type { HavePerson } from "@/lib/nearby/have-near-you";
import type { WantedGroup } from "@/lib/nearby/matching";
import {
  HAVE_EMPTY,
  NOT_TRADING,
  personLine,
  TAB_HAVE,
  TAB_WANT,
  tabLabel,
  WANT_EMPTY,
  WANTED_PATH,
  WANTED_PRIVATE_LINE,
  newMessageHref,
  type NearYouTab,
} from "@/lib/nearby/shared";
import { DROPPED_LINE, safeAction } from "@/lib/safe-action";

const threadHref = (threadId: string) =>
  `/local?thread=${encodeURIComponent(threadId)}`;

type Match = WantedGroup["people"][number];

/** One wanter, with every card of yours they asked about. */
interface WantPerson {
  wanter: Match["wanter"];
  miles: number;
  note: string | null;
  threadId: string | null;
  asks: { match: Match; group: WantedGroup }[];
}

/** The groups (by card) turned into people, most cards then closest first. */
function peopleOf(groups: WantedGroup[]): WantPerson[] {
  const byPlayer = new Map<string, WantPerson>();
  for (const group of groups) {
    for (const match of group.people) {
      const key = match.wanter.playerId;
      const person = byPlayer.get(key) ?? {
        wanter: match.wanter,
        miles: match.miles,
        note: null,
        threadId: null,
        asks: [],
      };
      person.asks.push({ match, group });
      person.miles = Math.min(person.miles, match.miles);
      person.note = person.note ?? match.note ?? null;
      person.threadId = person.threadId ?? match.threadId;
      byPlayer.set(key, person);
    }
  }
  return [...byPlayer.values()].sort(
    (a, b) => b.asks.length - a.asks.length || a.miles - b.miles,
  );
}

/**
 * NEAR YOU (2026-12-26, the redesign): one list of people, two tabs, the
 * app's screen in a browser (mobile/src/screens/wanted.tsx). The founder:
 * "app needs to be sleek and sexy. unified design language." Every row
 * is the same: face, name, the cards and how far, the cards small at the
 * end. The row opens the conversation; the face opens the profile; "Not
 * trading this anymore" is behind the dots on a wanter's row.
 */
export function NearYou({
  tab,
  have,
  groups,
  moreHref,
  images,
}: {
  tab: NearYouTab;
  have: HavePerson[];
  groups: WantedGroup[];
  moreHref: string | null;
  /** Card pictures on (cardImagesEnabled, read on the server). */
  images: boolean;
}) {
  const wanters = peopleOf(groups);
  return (
    <div className="flex flex-col">
      <nav role="tablist" aria-label="Near you" className="flex border-b border-border">
        {(
          [
            ["have", tabLabel(TAB_HAVE, have.length)],
            ["want", tabLabel(TAB_WANT, wanters.length)],
          ] as const
        ).map(([key, label]) => (
          <Link
            key={key}
            href={`${WANTED_PATH}?show=${key}`}
            role="tab"
            aria-selected={tab === key}
            scroll={false}
            replace
            className={cn(
              "relative flex h-11 flex-1 items-center justify-center text-sm",
              tab === key
                ? "font-bold text-text-primary"
                : "font-medium text-text-muted hover:text-text-secondary",
            )}
          >
            {label}
            <span
              aria-hidden="true"
              className={cn(
                "absolute inset-x-0 bottom-0 h-0.5",
                tab === key ? "bg-accent" : "bg-transparent",
              )}
            />
          </Link>
        ))}
      </nav>

      <ul className="flex flex-col pt-2">
        {tab === "have" &&
          (have.length === 0 ? (
            <Empty line={HAVE_EMPTY} />
          ) : (
            have.map((person) => (
              <HaveRow key={person.player.playerId} person={person} images={images} />
            ))
          ))}
        {tab === "want" &&
          (wanters.length === 0 ? (
            <Empty line={WANT_EMPTY} />
          ) : (
            wanters.map((person) => (
              <WantRow key={person.wanter.playerId} person={person} images={images} />
            ))
          ))}
      </ul>

      {tab === "want" && moreHref && (
        <Link
          href={moreHref}
          scroll={false}
          className="py-4 text-center text-sm font-semibold text-text-secondary hover:text-text-primary"
        >
          Show more
        </Link>
      )}

      <p className="mt-6 text-center text-xs text-text-muted">{WANTED_PRIVATE_LINE}</p>
    </div>
  );
}

function Empty({ line }: { line: string }) {
  return <li className="py-12 text-center text-sm text-text-muted">{line}</li>;
}

/** The shared row: face (the profile), words, little cards. */
function Row({
  face,
  name,
  line,
  note,
  cards,
  children,
  trailing,
  images,
}: {
  face: {
    playerId: string;
    displayName: string;
    avatarUrl: string | null;
    frame: string | null;
    ring?: string | null;
    aura?: string | null;
  };
  name: string;
  line: string;
  note?: string | null;
  cards: { id: string; name: string; imageUrl: string | null }[];
  /** The tap: a link or a button over the words and cards. */
  children: (body: React.ReactNode) => React.ReactNode;
  trailing?: React.ReactNode;
  images: boolean;
}) {
  const body = (
    <>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="truncate text-[15px] font-semibold text-text-primary">
          {name}
        </span>
        <span className="truncate text-[13px] text-text-secondary">{line}</span>
        {note && (
          <span className="truncate text-[13px] text-text-muted italic">“{note}”</span>
        )}
      </span>
      <span className="flex shrink-0" aria-hidden="true">
        {cards.slice(0, 3).map((card, index) => (
          <span key={card.id} className={index === 0 ? "" : "-ml-3.5"}>
            <CardThumbnail
              imageUrl={card.imageUrl}
              exactName={card.name}
              cardNumber=""
              enabled={images}
              sizes="30px"
              className="w-[30px]"
            />
          </span>
        ))}
      </span>
    </>
  );
  return (
    <li className="flex items-center gap-3 py-2.5">
      <Link
        href={`/p/${face.playerId}`}
        aria-label={`${name}'s profile`}
        className="shrink-0 p-1"
      >
        <PlayerAvatar
          displayName={face.displayName}
          seed={face.playerId}
          avatarUrl={face.avatarUrl}
          frame={face.frame}
          ring={face.ring ?? null}
          aura={face.aura ?? null}
          size="md"
        />
      </Link>
      {children(body)}
      {trailing}
    </li>
  );
}

const TAP =
  "flex min-w-0 flex-1 items-center gap-3 rounded-[var(--radius-control)] text-left transition-opacity active:opacity-70";

function HaveRow({ person, images }: { person: HavePerson; images: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const open = () =>
    start(async () => {
      setError(null);
      const result = await openDirectThreadAction(person.player.playerId);
      if (!result.ok) {
        setError(result.message);
        return;
      }
      router.push(threadHref(result.threadId));
    });
  const line = personLine(
    person.cards.map((card) => card.cardName),
    person.miles,
  );
  return (
    <Row
      images={images}
      face={person.player}
      name={person.player.displayName}
      line={error ?? line}
      cards={person.cards.map((card) => ({
        id: card.cardId,
        name: card.cardName,
        imageUrl: card.imageUrl,
      }))}
    >
      {(body) => (
        <button
          type="button"
          onClick={open}
          disabled={pending}
          aria-label={`Message ${person.player.displayName}. ${line}`}
          className={cn(TAP, pending && "opacity-60")}
        >
          {body}
        </button>
      )}
    </Row>
  );
}

function WantRow({ person, images }: { person: WantPerson; images: boolean }) {
  const router = useRouter();
  const [, start] = useTransition();
  const first = person.asks[0];
  const href = person.threadId
    ? threadHref(person.threadId)
    : newMessageHref(first.match.ask);
  const line = personLine(
    person.asks.map(({ match }) => match.card.cardName),
    person.miles,
  );
  const items: MenuItem[] = person.asks.map(({ match, group }) => ({
    key: group.haveEntryId,
    label: NOT_TRADING(match.card.cardName),
    icon: <XCircle />,
    onSelect: () =>
      start(async () => {
        const result = await safeAction(() => stopTradingAction(group.haveEntryId), {
          ok: false as const,
          message: DROPPED_LINE,
        });
        if (result.ok) router.refresh();
      }),
  }));
  return (
    <Row
      images={images}
      face={person.wanter}
      name={person.wanter.displayName}
      line={line}
      note={person.note}
      cards={person.asks.map(({ match }) => ({
        id: match.card.cardId,
        name: match.card.cardName,
        imageUrl: match.card.imageUrl,
      }))}
      trailing={
        <DotsMenu items={items} label={`More for ${person.wanter.displayName}`} />
      }
    >
      {(body) => (
        <Link
          href={href}
          aria-label={`Message ${person.wanter.displayName}. ${line}`}
          className={TAP}
        >
          {body}
        </Link>
      )}
    </Row>
  );
}
