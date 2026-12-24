import type { NightMatches } from "./api";

/**
 * How many people in a room match you: each two-way trade once, then
 * everyone else who wants yours or has yours, nobody counted twice.
 * The room's "Matches · 3" and the store profile's "3 matches" are this
 * one number, so the two never disagree.
 */
export function roomMatchCount(matches: NightMatches | null | undefined): number {
  if (!matches) return 0;
  const mutual = new Set(matches.mutual.map((m) => m.player.playerId));
  return (
    matches.mutual.length +
    matches.theyWant.filter((m) => !mutual.has(m.player.playerId)).length +
    matches.theyHave.filter((m) => !mutual.has(m.player.playerId)).length
  );
}
