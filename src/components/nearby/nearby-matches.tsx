"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { CardThumbnail } from "@/components/cards/card-thumbnail";
import { startDraft } from "@/components/local/drafts";
import { PlayerAvatar } from "@/components/players/player-avatar";
import { cn } from "@/lib/cn";
import { openDirectThreadAction } from "@/lib/local/actions";
import { draftForMatch, rowCards, type MatchPerson } from "@/lib/nearby/matches-rank";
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
  if (people.length === 0) {
    return <p className="py-12 text-center text-sm text-text-muted">{MATCHES_EMPTY}</p>;
  }
  const fresh = people.filter((person) => person.isNew);
  const earlier = people.filter((person) => !person.isNew);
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
  const { cards, more } = rowCards(person);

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
        {more > 0 && (
          <span className="text-xs font-semibold text-text-muted">+{more}</span>
        )}
      </span>
    </li>
  );
}
