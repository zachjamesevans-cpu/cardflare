import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { useState } from "react";
import { ActionSheetIOS, ActivityIndicator, Alert, Platform, Text, View } from "react-native";

import type { TradeBinderAction, TradeBinderState } from "./api";
import { colors, spacing } from "./theme";
import { inLine, NEW_TRADE_BINDER, outLine, UNDO } from "./trade-binder-copy";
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

/**
 * What a confirmed trade did to the binders (2026-12-02), one line each:
 * "Took Luffy out of Trades" with Undo, and "Add Charizard to Trades ▾"
 * with ✓ and ✕. The website's BinderLines in thread-trade-block.tsx.
 */
export function BinderStrip({
  state,
  onAnswer,
}: {
  state: TradeBinderState;
  onAnswer: (answer: TradeBinderAction) => Promise<void>;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const [binderId, setBinderId] = useState<string | null>(state.addTo);
  const binderName =
    state.binders.find((binder) => binder.id === binderId)?.name ?? NEW_TRADE_BINDER;

  const run = async (answer: TradeBinderAction) => {
    if (busy) return;
    setBusy(answer.action);
    void Haptics.impactAsync(
      answer.action === "add" ? Haptics.ImpactFeedbackStyle.Medium : Haptics.ImpactFeedbackStyle.Light,
    ).catch(() => {});
    try {
      await onAnswer(answer);
      if (answer.action === "add" || answer.action === "undo") {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      }
    } finally {
      setBusy(null);
    }
  };

  const pickBinder = () => {
    if (state.binders.length < 2) return;
    void Haptics.selectionAsync().catch(() => {});
    const names = state.binders.map((binder) => binder.name);
    if (Platform.OS === "ios") {
      ActionSheetIOS.showActionSheetWithOptions(
        { options: [...names, "Cancel"], cancelButtonIndex: names.length },
        (index) => {
          if (index < names.length) setBinderId(state.binders[index].id);
        },
      );
    } else {
      Alert.alert(
        "Add to",
        undefined,
        state.binders.slice(0, 3).map((binder) => ({
          text: binder.name,
          onPress: () => setBinderId(binder.id),
        })),
      );
    }
  };

  return (
    <>
      {state.out.length > 0 ? (
        <View style={line(false)}>
          <Ionicons name="book-outline" size={16} color={colors.textMuted} />
          <Text numberOfLines={2} style={{ flex: 1, color: colors.textSecondary, fontSize: 13, fontWeight: "500" }}>
            {outLine(state.out)}
          </Text>
          <Tap
            onPress={() => void run({ action: "undo" })}
            accessibilityRole="button"
            hitSlop={4}
            style={{
              height: 36,
              flexDirection: "row",
              alignItems: "center",
              gap: 4,
              paddingHorizontal: spacing(3),
              borderRadius: 18,
              borderWidth: 1,
              borderColor: colors.border,
            }}
          >
            {busy === "undo" ? (
              <ActivityIndicator size="small" color={colors.textPrimary} />
            ) : (
              <>
                <Ionicons name="arrow-undo" size={15} color={colors.textPrimary} />
                <Text style={{ color: colors.textPrimary, fontSize: 13, fontWeight: "700" }}>{UNDO}</Text>
              </>
            )}
          </Tap>
          <Round label="Done" icon="close" onPress={() => void run({ action: "ok" })} busy={busy === "ok"} />
        </View>
      ) : null}
      {state.in.length > 0 ? (
        <View style={line(true)}>
          <Ionicons name="book-outline" size={16} color={colors.accent} />
          <Text numberOfLines={2} style={{ flex: 1, color: colors.textPrimary, fontSize: 13, fontWeight: "700" }}>
            {`${inLine(state.in)} `}
            <Text
              onPress={pickBinder}
              accessibilityRole="button"
              style={{ color: colors.accent, fontWeight: "800" }}
            >
              {state.binders.length > 1 ? `${binderName} ▾` : binderName}
            </Text>
          </Text>
          <Round
            label="Add"
            primary
            icon="checkmark"
            onPress={() => void run({ action: "add", binderId })}
            busy={busy === "add"}
          />
          <Round label="Don't add" icon="close" onPress={() => void run({ action: "skip" })} busy={busy === "skip"} />
        </View>
      ) : null}
    </>
  );
}

const line = (accent: boolean) => ({
  flexDirection: "row" as const,
  alignItems: "center" as const,
  gap: spacing(2),
  minHeight: 48,
  borderRadius: 999,
  borderWidth: 1,
  borderColor: accent ? colors.accent : colors.border,
  backgroundColor: colors.elevated,
  paddingLeft: spacing(3.5),
  paddingRight: spacing(1.5),
  paddingVertical: spacing(1),
});
