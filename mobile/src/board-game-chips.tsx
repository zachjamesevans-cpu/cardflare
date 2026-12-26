import { ScrollView } from "react-native";

import { gameShortName } from "./games";
import { ALL_GAMES, ALL_GAMES_LABEL } from "./room-games";
import { FilterChip } from "./filter-chip";
import { spacing } from "./theme";

/**
 * The room board's game chips: each game with Flares here and how many,
 * then All. The board opens on your games (room-games.ts); this is the
 * row that says what else is in the room. The website draws the same
 * row (src/components/events/board-game-chips.tsx).
 */
export function BoardGameChips({
  games,
  total,
  selected,
  onPick,
}: {
  games: readonly { game: string; count: number }[];
  total: number;
  selected: string;
  onPick: (game: string) => void;
}) {
  /* One game in the room: nothing to choose between. */
  if (games.length < 2) return null;
  const chips = [
    ...games.map((entry) => ({
      key: entry.game,
      label: gameShortName(entry.game),
    })),
    /* No counts (2026-12-24): the founder, on the room's top, "so much
       info up top! how can we simplify?" */
    { key: ALL_GAMES, label: ALL_GAMES_LABEL },
  ];
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={{ gap: spacing(2), paddingBottom: spacing(1) }}
    >
      {chips.map((chip) => (
        <FilterChip
          key={chip.key}
          label={chip.label}
          selected={chip.key === selected}
          onPress={() => onPick(chip.key)}
        />
      ))}
    </ScrollView>
  );
}
