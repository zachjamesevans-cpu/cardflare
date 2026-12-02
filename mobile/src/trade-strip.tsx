import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { useState } from "react";
import { ActivityIndicator, Text, View } from "react-native";

import { colors, spacing } from "./theme";
import { Tap } from "./ui";

/**
 * "We traded", one line above the message box (2026-12-02). The founder:
 * "that bottom panel needs a full redesign where it says scan their code,
 * so much dead space ... simple and contextual", then "delete that hint".
 *
 * Only while there is something to do. Waiting on you: who said it and
 * what, then ✓, ✕, and the QR to scan their code. Waiting on them: who,
 * and the QR to show yours. Settled: gone, and the chat says so.
 */
export function TradeStrip({
  text,
  awaitingYou,
  onYes,
  onNo,
  onScan,
  onShowCode,
}: {
  text: string;
  awaitingYou: boolean;
  onYes: () => Promise<void>;
  onNo: () => Promise<void>;
  onScan: () => void;
  onShowCode: () => void;
}) {
  const [busy, setBusy] = useState<"yes" | "no" | null>(null);
  const run = async (which: "yes" | "no") => {
    if (busy) return;
    setBusy(which);
    void Haptics.impactAsync(
      which === "yes" ? Haptics.ImpactFeedbackStyle.Medium : Haptics.ImpactFeedbackStyle.Light,
    ).catch(() => {});
    try {
      await (which === "yes" ? onYes() : onNo());
      if (which === "yes") {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      }
    } finally {
      setBusy(null);
    }
  };
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: spacing(2),
        minHeight: 48,
        borderRadius: 999,
        borderWidth: 1,
        borderColor: awaitingYou ? colors.accent : colors.border,
        backgroundColor: colors.elevated,
        paddingLeft: spacing(3.5),
        paddingRight: spacing(1.5),
        paddingVertical: spacing(1),
      }}
    >
      <Ionicons
        name="swap-horizontal"
        size={16}
        color={awaitingYou ? colors.accent : colors.textMuted}
      />
      <Text
        numberOfLines={2}
        style={{
          flex: 1,
          color: awaitingYou ? colors.textPrimary : colors.textSecondary,
          fontSize: 13,
          fontWeight: awaitingYou ? "700" : "500",
        }}
      >
        {text}
      </Text>
      {awaitingYou ? (
        <>
          <Round
            label="Yes, we traded"
            primary
            onPress={() => void run("yes")}
            busy={busy === "yes"}
            icon="checkmark"
          />
          <Round
            label="No, we didn't"
            onPress={() => void run("no")}
            busy={busy === "no"}
            icon="close"
          />
          <Round label="Scan their code" onPress={onScan} icon="scan-outline" />
        </>
      ) : (
        <Round label="Show your code" onPress={onShowCode} icon="qr-code-outline" />
      )}
    </View>
  );
}

function Round({
  label,
  icon,
  onPress,
  primary = false,
  busy = false,
}: {
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  onPress: () => void;
  primary?: boolean;
  busy?: boolean;
}) {
  return (
    <Tap
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={4}
      style={{
        width: 36,
        height: 36,
        borderRadius: 18,
        alignItems: "center",
        justifyContent: "center",
        borderWidth: primary ? 0 : 1,
        borderColor: colors.border,
        backgroundColor: primary ? colors.accent : "transparent",
      }}
    >
      {busy ? (
        <ActivityIndicator size="small" color={primary ? colors.accentContrast : colors.textPrimary} />
      ) : (
        <Ionicons name={icon} size={18} color={primary ? colors.accentContrast : colors.textPrimary} />
      )}
    </Tap>
  );
}
