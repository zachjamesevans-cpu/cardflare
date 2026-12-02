"use client";

import { useEffect, useState } from "react";

import { PlayerAvatar } from "@/components/players/player-avatar";
import {
  whoHasItAction,
  type WhoHasIt as Answer,
} from "@/lib/flares/who-has-it-action";
import { whoHasItLine } from "@/lib/flares/who-has-it-copy";

/**
 * Who answers the Flare being written, by face (2026-12-01): "Maya Chen
 * and 2 others near you have Cheren". The app's composer draws the same.
 */
export function WhoHasIt({
  cardIds,
  firstName,
  intent,
}: {
  cardIds: string[];
  firstName: string;
  intent: "want" | "showcase";
}) {
  /* The answer is kept with the question it answers, so a new set of
     cards shows nothing until its own answer lands. */
  const [answered, setAnswered] = useState<{ key: string; answer: Answer } | null>(
    null,
  );
  const key = `${intent}:${[...new Set(cardIds)].slice(0, 3).join("|")}`;
  const answer = answered?.key === key ? answered.answer : null;
  useEffect(() => {
    let live = true;
    const [kind, ids] = key.split(":");
    whoHasItAction({ cardIds: ids.split("|"), intent: kind })
      .then((next) => {
        if (live) setAnswered({ key, answer: next });
      })
      .catch(() => {
        if (live) setAnswered({ key, answer: { people: [], near: false } });
      });
    return () => {
      live = false;
    };
  }, [key]);
  if (!answer) return null;
  const line = whoHasItLine({
    names: answer.people.map((person) => person.displayName),
    near: answer.near,
    cardCount: cardIds.length,
    firstName,
    intent,
  });
  if (!line) return null;
  if (answer.people.length === 0)
    return <p className="text-sm text-text-muted">{line}</p>;
  return (
    <div className="flex items-center gap-2">
      <span className="flex -space-x-2">
        {answer.people.slice(0, 3).map((person) => (
          <PlayerAvatar
            key={person.playerId}
            displayName={person.displayName}
            seed={person.playerId}
            avatarUrl={person.avatarUrl}
            size="sm"
          />
        ))}
      </span>
      <p className="text-sm font-semibold text-text-primary">{line}</p>
    </div>
  );
}
