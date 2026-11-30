/**
 * Which games a room's board opens on, for one player. The founder
 * (2026-11-29): "as a one piece player, i dont really care to see
 * gundam cards in a room ... if 99% of my flares have only ever been
 * one piece, it should default to only one piece flares. maybe a
 * separate tab for 'all flares'." Then: "20% is good."
 *
 * Passive: a game is yours once it is at least a fifth of the Flares
 * you have posted. Free of imports so the app carries a word-for-word
 * twin (mobile/src/room-games.ts).
 */

/** A game is yours at this share of your Flares. */
export const YOUR_GAME_SHARE = 0.2;

/** "All" on the chip row: every game in the room. */
export const ALL_GAMES = "all";

export const ALL_GAMES_LABEL = "All";

/** Your games, most-posted first, from how many Flares each game has. */
export function yourGamesFrom(counts: Record<string, number>): string[] {
  const total = Object.values(counts).reduce((sum, n) => sum + Math.max(0, n), 0);
  if (total === 0) return [];
  return Object.entries(counts)
    .filter(([, n]) => n / total >= YOUR_GAME_SHARE)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([game]) => game);
}

/** The games on this board, most Flares first, with their counts. */
export function gamesOnBoard(
  flares: readonly { game?: string | null }[],
): { game: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const flare of flares) {
    if (!flare.game) continue;
    counts.set(flare.game, (counts.get(flare.game) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([game, count]) => ({ game, count }))
    .sort((a, b) => b.count - a.count || a.game.localeCompare(b.game));
}

/**
 * What the board shows before you touch it: your games that are here,
 * or everything when none of them are (or you have no history yet). A
 * choice you made wins while its game is still on the board.
 */
export function defaultBoardGame(
  yours: readonly string[],
  onBoard: readonly string[],
  chosen: string | null,
): string {
  if (chosen === ALL_GAMES) return ALL_GAMES;
  if (chosen && onBoard.includes(chosen)) return chosen;
  const mine = yours.filter((game) => onBoard.includes(game));
  /* One of yours here: that one. Several: the most-posted, with the
     others a tap away on the row. */
  return mine[0] ?? ALL_GAMES;
}

/** Whether a Flare shows under the selected chip. */
export function showsOnBoard(game: string | null, selected: string): boolean {
  return selected === ALL_GAMES || game === selected;
}
