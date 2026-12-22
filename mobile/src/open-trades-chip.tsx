import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { useState } from "react";
import { Text } from "react-native";

import { colors, spacing } from "./theme";
import { Tap } from "./ui";

/**
 * "Open to trades" in the room itself (2026-12-22), at the top of the
 * board: being open is a fact about you in this room, shown on your
 * name on the board, not a Flare, so it no longer sits under Send
 * Flare where it read as a second way to post. A small toggle chip:
 * quiet when off, lime-tinted with a check when on. The same POST
 * /rooms/:code/open as before (setOpenToTrades), passed in as `onToggle`.
 */
export function OpenTradesChip({
  open,
  onToggle,
}: {
  open: boolean;
  onToggle: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <Tap
      onPress={async () => {
        if (busy) return;
        setBusy(true);
        Haptics.selectionAsync().catch(() => {});
        try {
          await onToggle();
        } finally {
          setBusy(false);
        }
      }}
      accessibilityRole="switch"
      accessibilityState={{ checked: open, busy }}
      accessibilityLabel="Open to trades"
      hitSlop={6}
      style={{
        alignSelf: "flex-start",
        minHeight: 36,
        flexDirection: "row",
        alignItems: "center",
        gap: spacing(1.5),
        paddingHorizontal: spacing(3),
        borderRadius: 999,
        borderWidth: 1,
        borderColor: open ? `${colors.accent}59` : colors.border,
        backgroundColor: open ? `${colors.accent}1F` : "transparent",
        opacity: busy ? 0.5 : 1,
      }}
    >
      <Ionicons
        name={open ? "checkmark-circle" : "swap-horizontal"}
        size={15}
        color={colors.accent}
      />
      <Text
        style={{
          color: open ? colors.accent : colors.textSecondary,
          fontSize: 13,
          fontWeight: "600",
        }}
      >
        Open to trades
      </Text>
    </Tap>
  );
}
