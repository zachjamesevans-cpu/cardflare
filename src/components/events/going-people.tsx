import Link from "next/link";

import { BinderCover } from "@/components/binder/binder-cover";
import { PlayerAvatar } from "@/components/players/player-avatar";
import { Card } from "@/components/ui/card";
import type { GoingPerson } from "@/lib/events/going-list";
import {
  hasLine,
  moreBindersLine,
  NO_TRADE_BINDER,
  NOBODY_GOING_YET,
} from "@/lib/events/going-copy";

/**
 * Who's going, one row a person (2026-12-01): their picture and name,
 * "Has 3 you're looking for" when they do, and the binder they're
 * bringing with its first few cards. The app's going-people.tsx draws
 * the same rows.
 */
export function GoingPeople({ people }: { people: GoingPerson[] }) {
  if (people.length === 0) {
    return <p className="text-sm text-text-secondary">{NOBODY_GOING_YET}</p>;
  }
  return (
    <ul className="flex flex-col gap-3">
      {people.map((person) => {
        const has = hasLine(person.has);
        const more = moreBindersLine(person.moreBinders);
        return (
          <li key={person.playerId}>
            <Card className="flex flex-col gap-3 p-3">
              <Link
                href={`/p/${person.playerId}`}
                className="flex items-center gap-3 rounded-[var(--radius-control)] focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
              >
                <PlayerAvatar
                  displayName={person.displayName}
                  seed={person.playerId}
                  avatarUrl={person.avatarUrl}
                  size="md"
                />
                <span className="flex min-w-0 flex-col">
                  <span className="truncate font-semibold text-text-primary">
                    {person.you ? `${person.displayName} (you)` : person.displayName}
                  </span>
                  {has ? (
                    <span className="text-xs font-semibold text-accent">{has}</span>
                  ) : null}
                </span>
              </Link>
              {person.binder ? (
                <Link
                  href={`/b/${person.binder.id}`}
                  className="flex items-center gap-3 rounded-[var(--radius-control)] border border-border bg-elevated p-2 transition-colors hover:bg-elevated/60 focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
                >
                  <BinderCover cover={person.binder.cover} size="xs" plain />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate text-sm font-semibold text-text-primary">
                      {person.binder.name}
                    </span>
                    <span className="text-xs text-text-muted tabular-nums">
                      {person.binder.count === 1
                        ? "1 card"
                        : `${person.binder.count} cards`}
                      {more ? ` · ${more}` : ""}
                    </span>
                  </span>
                  <span className="flex shrink-0 gap-1">
                    {person.binder.cards.map((card) =>
                      card.imageUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          key={card.cardId}
                          src={card.imageUrl}
                          alt={card.cardName}
                          className="h-12 w-[34px] rounded-[3px] object-cover"
                          loading="lazy"
                        />
                      ) : null,
                    )}
                  </span>
                </Link>
              ) : (
                <p className="text-xs text-text-muted">{NO_TRADE_BINDER}</p>
              )}
            </Card>
          </li>
        );
      })}
    </ul>
  );
}
