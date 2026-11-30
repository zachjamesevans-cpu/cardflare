import Link from "next/link";

import { gameShortName } from "@/lib/players/games-catalog";
import { ALL_GAMES, ALL_GAMES_LABEL } from "@/lib/events/room-games";
import { cn } from "@/lib/cn";

/**
 * The room board's game chips: each game with Flares here and how many,
 * then All. The board opens on your games (lib/events/room-games.ts);
 * this row says what else is in the room. Links, so the board stays a
 * Server Component: `?game=` is the choice. The app draws the same row
 * (mobile/src/board-game-chips.tsx).
 */
export function BoardGameChips({
  code,
  games,
  total,
  selected,
}: {
  code: string;
  games: readonly { game: string; count: number }[];
  total: number;
  selected: string;
}) {
  /* One game in the room: nothing to choose between. */
  if (games.length < 2) return null;
  const chips = [
    ...games.map((entry) => ({
      key: entry.game,
      label: `${gameShortName(entry.game)} · ${entry.count}`,
    })),
    { key: ALL_GAMES, label: `${ALL_GAMES_LABEL} · ${total}` },
  ];
  return (
    <nav
      aria-label="Games on the board"
      className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1"
    >
      {chips.map((chip) => {
        const on = chip.key === selected;
        return (
          <Link
            key={chip.key}
            href={`/e/${code}?game=${encodeURIComponent(chip.key)}`}
            scroll={false}
            aria-current={on ? "true" : undefined}
            className={cn(
              "shrink-0 rounded-full border px-3 py-1.5 text-[13px] font-bold whitespace-nowrap tabular-nums",
              on
                ? "border-accent bg-accent text-accent-contrast"
                : "border-border bg-elevated text-text-primary hover:border-border-strong",
            )}
          >
            {chip.label}
          </Link>
        );
      })}
    </nav>
  );
}
