import { ScrollView, Text } from "react-native";

import { gameShortName } from "./games";
import { ALL_GAMES, ALL_GAMES_LABEL } from "./room-games";
import { Tap } from "./ui";
import { colors, spacing } from "./theme";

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
      {chips.map((chip) => {
        const on = chip.key === selected;
        return (
          <Tap
            key={chip.key}
            onPress={() => onPick(chip.key)}
            accessibilityState={{ selected: on }}
            accessibilityLabel={chip.label}
            style={{
              borderRadius: 999,
              borderWidth: 1,
              borderColor: on ? colors.accent : colors.border,
              backgroundColor: on ? colors.accent : colors.elevated,
              paddingHorizontal: spacing(3),
              paddingVertical: spacing(1.5),
            }}
          >
            <Text
              style={{
                color: on ? colors.accentContrast : colors.textPrimary,
                fontSize: 13,
                fontWeight: "700",
                fontVariant: ["tabular-nums"],
              }}
            >
              {chip.label}
            </Text>
          </Tap>
        );
      })}
    </ScrollView>
  );
}
