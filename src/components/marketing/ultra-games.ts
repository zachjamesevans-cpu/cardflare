import { GAME_IDS, GAME_PROFILES } from "@/lib/event-hub/game-profiles";

/**
 * FlareCast's games, as one line of plain English.
 *
 * The /ultra page used to type the list out by hand and it went stale
 * when FlareCast grew from six games to ten. Read from `GAME_IDS`, the
 * line grows with the timers, in the same order the console offers them.
 */

/** "a", "a and b", "a, b and c". */
export function plainList(items: readonly string[]): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

/** Every game FlareCast keeps time for, by its short name. */
export const FLARECAST_GAMES_LINE = plainList(
  GAME_IDS.map((id) => GAME_PROFILES[id].shortName),
);
