import Link from "next/link";
import { MapPin } from "lucide-react";

import { MessageButton } from "@/components/players/message-button";
import { PlayerAvatar } from "@/components/players/player-avatar";
import type { HavePerson } from "@/lib/nearby/have-near-you";
import {
  HAVE_HEADING,
  HAVE_LINE,
  haveCardsLine,
  shortMiles,
} from "@/lib/nearby/shared";

/**
 * HAVE CARDS YOU WANT, on "Wanted near you": people near you whose
 * public trade binders or open Flares hold cards on your want list,
 * each with Message. Where the daily digest's push about them lands
 * (HAVE_PATH puts this section first). Drawn only when somebody is
 * there. The app's screen is the same (mobile/src/screens/wanted.tsx).
 */
export function HaveList({ people }: { people: HavePerson[] }) {
  if (people.length === 0) return null;
  return (
    <section id="have" className="flex flex-col gap-3">
      <div className="flex flex-col gap-0.5">
        <h2 className="font-bold text-text-primary">{HAVE_HEADING}</h2>
        <p className="text-sm text-text-muted">{HAVE_LINE}</p>
      </div>
      <ul className="flex flex-col gap-3">
        {people.map((person) => {
          return (
            <li key={person.player.playerId} className="flex items-center gap-3">
              <Link href={`/p/${person.player.playerId}`} className="shrink-0">
                <PlayerAvatar
                  displayName={person.player.displayName}
                  seed={person.player.playerId}
                  avatarUrl={person.player.avatarUrl}
                  frame={person.player.frame}
                  size="sm"
                />
              </Link>
              <div className="min-w-0 flex-1">
                <Link
                  href={`/p/${person.player.playerId}`}
                  className="block truncate text-sm font-semibold text-text-primary"
                >
                  {person.player.displayName}
                </Link>
                <p className="truncate text-sm text-text-secondary">
                  {person.cards.map((card) => card.cardName).join(", ")}
                </p>
                <p className="flex items-center gap-1 text-xs text-text-muted">
                  <MapPin className="size-3.5" aria-hidden="true" />
                  {haveCardsLine(person.cards.length)} · {shortMiles(person.miles)}
                </p>
              </div>
              <MessageButton playerId={person.player.playerId} className="shrink-0" />
            </li>
          );
        })}
      </ul>
    </section>
  );
}
