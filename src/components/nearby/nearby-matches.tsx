"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";

import { CardThumbnail } from "@/components/cards/card-thumbnail";
import { startDraft } from "@/components/local/drafts";
import { PlayerAvatar } from "@/components/players/player-avatar";
import { cn } from "@/lib/cn";
import { openDirectThreadAction } from "@/lib/local/actions";
import {
  KIND_ORDER,
  draftForMatch,
  rowCards,
  type MatchPerson,
} from "@/lib/nearby/matches-rank";
import {
  MATCHES_EARLIER,
  MATCHES_EMPTY,
  MATCHES_NEW,
  hasLine,
  shortMiles,
  wantsLine,
} from "@/lib/nearby/shared";
import { DROPPED_LINE, safeAction } from "@/lib/safe-action";

const threadHref = (threadId: string) =>
  `/local?thread=${encodeURIComponent(threadId)}`;

/**
 * ONE VISIT (2026-12-26). Opening the page marks the list seen, so
 * coming back to it by a link or the browser's Back would find this
 * visit's New people under Earlier. The first view's New people are
 * kept in sessionStorage, stamped, and while the stamp is under
 * VISIT_MS old the list keeps them under New. The stamp moves on every
 * view and when the page is left, so the visit ends once the player has
 * been elsewhere for longer than that. This tab only, this device only.
 */
export const VISIT_KEY = "cardflare:nearby-matches-visit";
export const VISIT_MS = 30 * 60 * 1000;

export interface MatchesVisit {
  at: number;
  ids: string[];
}

/** The visit to keep: the one still going plus anybody new now, or a fresh one. */
export function continueVisit(
  stored: MatchesVisit | null,
  newNow: readonly string[],
  now: number,
): MatchesVisit {
  const going = stored && now - stored.at >= 0 && now - stored.at < VISIT_MS;
  const ids = going ? [...new Set([...stored.ids, ...newNow])] : [...newNow];
  return { at: now, ids };
}

/** The list with this visit's New people under New, in the list's order. */
export function withVisit(
  people: readonly MatchPerson[],
  visitIds: ReadonlySet<string>,
): MatchPerson[] {
  return people
    .map((person, index) => ({
      person: {
        ...person,
        isNew: person.isNew || visitIds.has(person.player.playerId),
      },
      index,
    }))
    .sort(
      (a, b) =>
        Number(b.person.isNew) - Number(a.person.isNew) ||
        KIND_ORDER[a.person.kind] - KIND_ORDER[b.person.kind] ||
        a.person.miles - b.person.miles ||
        a.index - b.index,
    )
    .map(({ person }) => person);
}

function readVisit(): MatchesVisit | null {
  try {
    const raw = window.sessionStorage.getItem(VISIT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<MatchesVisit>;
    return typeof parsed.at === "number" && Array.isArray(parsed.ids)
      ? { at: parsed.at, ids: parsed.ids.filter((id) => typeof id === "string") }
      : null;
  } catch {
    return null;
  }
}

function writeVisit(visit: MatchesVisit): void {
  try {
    window.sessionStorage.setItem(VISIT_KEY, JSON.stringify(visit));
  } catch {
    /* Storage off or full: the list still works, as the server drew it. */
  }
}

/** This visit's New people, kept across a return within the visit. */
function useVisitIds(people: readonly MatchPerson[]): ReadonlySet<string> {
  const [ids, setIds] = useState<ReadonlySet<string>>(() => new Set());
  const newNow = people
    .filter((person) => person.isNew)
    .map((person) => person.player.playerId)
    .join(",");
  useEffect(() => {
    const visit = continueVisit(
      readVisit(),
      newNow ? newNow.split(",") : [],
      Date.now(),
    );
    writeVisit(visit);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- sessionStorage is only readable after hydration
    setIds(new Set(visit.ids));
    /* Leaving restamps it: the 30 minutes count from when they left. */
    const restamp = () => {
      const current = readVisit();
      if (current) writeVisit({ ...current, at: Date.now() });
    };
    window.addEventListener("pagehide", restamp);
    return () => {
      window.removeEventListener("pagehide", restamp);
      restamp();
    };
  }, [newNow]);
  return ids;
}

/**
 * NEARBY MATCHES (2026-12-26): one ranked list of people near you who
 * match you, either or both ways, New then Earlier. The app's screen in
 * a browser (mobile/src/screens/wanted.tsx). The row opens the
 * conversation with the person, a first line already written naming
 * the cards as @ mentions; the face opens the profile; a card opens the
 * card. No sheet, no Message buttons, no prices.
 */
export function NearbyMatchesList({
  people,
  images,
}: {
  people: MatchPerson[];
  /** Card pictures on (cardImagesEnabled, read on the server). */
  images: boolean;
}) {
  const visitIds = useVisitIds(people);
  if (people.length === 0) {
    return <p className="py-12 text-center text-sm text-text-muted">{MATCHES_EMPTY}</p>;
  }
  const listed = visitIds.size > 0 ? withVisit(people, visitIds) : people;
  const fresh = listed.filter((person) => person.isNew);
  const earlier = listed.filter((person) => !person.isNew);
  return (
    <div className="flex flex-col gap-4">
      {fresh.length > 0 && (
        <Section heading={MATCHES_NEW} people={fresh} images={images} />
      )}
      {earlier.length > 0 && (
        <Section heading={MATCHES_EARLIER} people={earlier} images={images} />
      )}
    </div>
  );
}

function Section({
  heading,
  people,
  images,
}: {
  heading: string;
  people: MatchPerson[];
  images: boolean;
}) {
  return (
    <section className="flex flex-col">
      <h2 className="text-xs font-semibold tracking-[0.14em] text-text-muted uppercase">
        {heading}
      </h2>
      <ul className="flex flex-col">
        {people.map((person) => (
          <MatchRow key={person.player.playerId} person={person} images={images} />
        ))}
      </ul>
    </section>
  );
}

function MatchRow({ person, images }: { person: MatchPerson; images: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const { player } = person;
  const lines = [hasLine(person.has), wantsLine(person.wants)].filter(
    (line): line is string => Boolean(line),
  );
  const cards = rowCards(person);

  /* The pair's one conversation, found or made, with the first line
     waiting in the box. Nothing is sent until Send. */
  const open = () =>
    start(async () => {
      setError(null);
      let threadId = person.threadId;
      if (!threadId) {
        const result = await safeAction(() => openDirectThreadAction(player.playerId), {
          ok: false as const,
          message: DROPPED_LINE,
        });
        if (!result.ok) {
          setError(result.message);
          return;
        }
        threadId = result.threadId;
      }
      const draft = draftForMatch(person);
      startDraft(threadId, draft.text, draft.mentions);
      router.push(threadHref(threadId));
    });

  const name = `${player.displayName} · ${shortMiles(person.miles)}`;
  return (
    <li className="flex items-center gap-3 py-2.5">
      <Link
        href={`/p/${player.playerId}`}
        aria-label={`${player.displayName}'s profile`}
        className="shrink-0 p-1"
      >
        <PlayerAvatar
          displayName={player.displayName}
          seed={player.playerId}
          avatarUrl={player.avatarUrl}
          frame={player.frame}
          ring={player.ring}
          aura={player.aura}
          size="md"
        />
      </Link>
      <button
        type="button"
        onClick={open}
        disabled={pending}
        aria-label={`Message ${player.displayName}. ${lines.join(". ")}`}
        className={cn(
          "flex min-w-0 flex-1 flex-col gap-0.5 rounded-[var(--radius-control)] text-left transition-opacity active:opacity-70",
          pending && "opacity-60",
        )}
      >
        <span className="truncate text-[15px] font-semibold text-text-primary">
          {name}
        </span>
        {lines.map((line) => (
          <span key={line} className="truncate text-[13px] text-text-secondary">
            {line}
          </span>
        ))}
        {person.note && (
          <span className="truncate text-[13px] text-text-muted italic">
            “{person.note}”
          </span>
        )}
        {error && <span className="text-[13px] text-danger">{error}</span>}
      </button>
      <span className="flex shrink-0 items-center gap-1.5">
        {cards.map((card) => (
          <Link
            key={card.cardId}
            href={`/cards/${card.cardId}`}
            aria-label={card.cardName}
            className="block"
          >
            <CardThumbnail
              imageUrl={card.imageUrl}
              exactName={card.cardName}
              cardNumber=""
              enabled={images}
              sizes="34px"
              className="w-[34px]"
            />
          </Link>
        ))}
      </span>
    </li>
  );
}
