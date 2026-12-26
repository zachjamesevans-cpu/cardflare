import { MaterialCommunityIcons } from "@expo/vector-icons";
import { View } from "react-native";

import { colors } from "./theme";

/**
 * The one mark for "you match on this card": a small lime circle with
 * dark trade arrows (swap-horizontal), in the card's top right corner,
 * inset a little. It means a potential trade: you have a card they want,
 * or they have one you want.
 *
 * Arrows, not a check: a check reads as "done" or "got it" and clashed
 * with the white check on a FOUND card (found-veil.tsx). The two
 * opposed arrows mean only this; a binder up for trade says so with a
 * muted dot instead (binder-highlights.tsx), so the arrows stay "match".
 *
 * It replaced the thick lime outline (HeldRing) on every surface outside
 * the trade room: lime is kept for primary actions, the selected tab and
 * new activity counts, and an outline on every matched card in a rail
 * was the loudest thing on the screen. The website draws the same mark
 * (src/components/cards/match-mark.tsx).
 *
 * The caller wraps the card in a View the card's size and puts this
 * after it. Touches pass through to the card. Draws nothing without a
 * match, so a caller can pass the match straight through.
 */
export const MATCH_MARK_SIZE = 16;

export function MatchMark({
  match = "exact",
  size = MATCH_MARK_SIZE,
  inset = 4,
}: {
  /** Null or undefined draws nothing. */
  match?: "exact" | "other-printing" | boolean | null;
  size?: number;
  /** How far in from the card's top and right edges. */
  inset?: number;
}) {
  if (!match) return null;
  return (
    <View
      pointerEvents="none"
      accessible
      accessibilityLabel="Trade match"
      style={{
        position: "absolute",
        top: inset,
        right: inset,
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: colors.accent,
        alignItems: "center",
        justifyContent: "center",
        zIndex: 5,
      }}
    >
      <MaterialCommunityIcons
        name="swap-horizontal"
        size={Math.round(size * 0.78)}
        color={colors.accentContrast}
      />
    </View>
  );
}
