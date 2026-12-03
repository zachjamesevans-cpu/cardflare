"use client";

import { useEffect, useState } from "react";

import { PlayerAvatar } from "@/components/players/player-avatar";
import {
  whoHasItAction,
  type WhoHasIt as Answer,
} from "@/lib/flares/who-has-it-action";
import { pingLine, whoHasItLine } from "@/lib/flares/who-has-it-copy";

/**
 * Who answers the Flare being written, by face (2026-12-01): "Maya Chen
 * and 2 others near you have Cheren". The app's composer draws the same.
 *
 * Never waits to say something. Build 120 drew nothing until the server
 * answered, so every card added made the line vanish and pop back in
 * about a second later. Now a want says its promise ("We'll ping you
 * when someone nearby has it.") the moment the card lands, in a row
 * whose height is kept from the start (the faces' height), and the
 * faces fade in over it only if the server names somebody.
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
     cards never wears an older set's names. */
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

  const people = answer?.people ?? [];
  const line =
    people.length > 0
      ? whoHasItLine({
          names: people.map((person) => person.displayName),
          near: answer?.near ?? false,
          cardCount: cardIds.length,
          firstName,
          intent,
        })
      : intent === "want"
        ? pingLine(cardIds.length)
        : null;

  /* min-h-8: the faces' height, held whether or not anything is said,
     so the chips and caption below never move. */
  return (
    <div className="flex min-h-8 items-center" aria-live="polite">
      {line && people.length === 0 ? (
        <p key="ping" className="cf-fade-in text-sm text-text-muted">
          {line}
        </p>
      ) : line ? (
        <div key={`faces:${key}`} className="cf-fade-in flex items-center gap-2">
          <span className="flex -space-x-2">
            {people.slice(0, 3).map((person) => (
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
      ) : null}
    </div>
  );
}
