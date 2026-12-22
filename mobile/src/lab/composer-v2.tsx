import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Text, View } from "react-native";
import Animated, {
  FadeIn,
  FadeOut,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
} from "react-native-reanimated";

import { getRoom } from "../api";
import { colors, radius, spacing } from "../theme";
import { Tap } from "../ui";

/**
 * SEND A FLARE, v2 (experiment "composer", src/lab-flags.ts).
 *
 * The composer's own pieces, redrawn: the room under the title, Looking
 * for | Offering, an Add cards area that fills its width, Trade / Cash /
 * Either with a line that says what it means for this intent, the one
 * lime button, and "open to trades" as a quiet alternative beneath it.
 * Every piece calls the composer's existing handlers; nothing here
 * talks to the server except reading the room's name.
 *
 * Offering is back here on purpose: the founder removed it on
 * 2026-10-15 ("delete the offering thing altogether ... having a binder
 * is more than enough for trades") and asked for it again in this
 * brief (2026-12-22). `publishFlare` and the Feed still take and draw
 * "showcase", so it is the old value, not a new one.
 */

export type Intent = "want" | "showcase";

/** The room under the title: its store and room name, once read. */
export function useRoomName(code: string | null): string | null {
  const [name, setName] = useState<string | null>(null);
  useEffect(() => {
    if (!code) return;
    let live = true;
    getRoom(code)
      .then((state) => {
        const room = (state as { room?: { name?: string; storeName?: string } }).room;
        const label = room?.storeName || room?.name || null;
        if (live) setName(label);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [code]);
  return name;
}

export function RoomLine({ code }: { code: string }) {
  const name = useRoomName(code);
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: spacing(1.5) }}>
      <Ionicons name="storefront" size={13} color={colors.accent} />
      <Text numberOfLines={1} style={{ color: colors.textPrimary, fontSize: 13, fontWeight: "700" }}>
        {name ?? `Room ${code}`}
      </Text>
    </View>
  );
}

/** Looking for | Offering: one answer for the whole Flare. */
export function IntentSwitch({ value, onChange }: { value: Intent; onChange: (next: Intent) => void }) {
  const options: { key: Intent; label: string; icon: React.ComponentProps<typeof Ionicons>["name"] }[] = [
    { key: "want", label: "Looking for", icon: "search" },
    { key: "showcase", label: "Offering", icon: "pricetag" },
  ];
  return (
    <View
      accessibilityRole="tablist"
      style={{
        flexDirection: "row",
        padding: 3,
        borderRadius: 14,
        backgroundColor: "rgba(255,255,255,0.06)",
      }}
    >
      {options.map((option) => {
        const on = value === option.key;
        return (
          <Tap
            key={option.key}
            onPress={() => {
              if (on) return;
              Haptics.selectionAsync().catch(() => {});
              onChange(option.key);
            }}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            accessibilityLabel={option.label}
            style={{
              flex: 1,
              minHeight: 44,
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "center",
              gap: spacing(1.5),
              borderRadius: 11,
              backgroundColor: on ? colors.elevated : "transparent",
              borderWidth: on ? 1 : 0,
              borderColor: colors.borderStrong,
            }}
          >
            <Ionicons name={option.icon} size={15} color={on ? colors.accent : colors.textMuted} />
            <Text
              style={{
                color: on ? colors.textPrimary : colors.textSecondary,
                fontSize: 15,
                fontWeight: on ? "800" : "600",
              }}
            >
              {option.label}
            </Text>
          </Tap>
        );
      })}
    </View>
  );
}

/**
 * The empty Add cards area: the whole width, three card outlines
 * fanned with a lime plus on the front one, and what a tap does. The
 * picker is the Search screen (screens/add-cards.tsx), which searches;
 * it does not pick from a binder, so this does not say it does.
 */
export function AddCardsArea({ intent, onPress }: { intent: Intent; onPress: () => void }) {
  return (
    <Tap
      onPress={() => {
        Haptics.selectionAsync().catch(() => {});
        onPress();
      }}
      accessibilityRole="button"
      accessibilityLabel="Add cards"
      style={{
        alignItems: "center",
        gap: spacing(2.5),
        paddingVertical: spacing(5),
        borderRadius: radius.card,
        borderWidth: 1,
        borderStyle: "dashed",
        borderColor: colors.borderStrong,
        backgroundColor: "rgba(255,255,255,0.03)",
      }}
    >
      <View style={{ width: 96, height: 66, alignItems: "center", justifyContent: "center" }}>
        {[-16, 16, 0].map((tilt, index) => (
          <View
            key={tilt}
            style={{
              position: "absolute",
              width: 40,
              height: 56,
              borderRadius: 5,
              borderWidth: 1.5,
              borderColor: index === 2 ? colors.accent : colors.borderStrong,
              backgroundColor: index === 2 ? colors.elevated : colors.surface,
              transform: [{ translateX: tilt * 1.4 }, { rotate: `${tilt * 0.75}deg` }],
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            {index === 2 ? <Ionicons name="add" size={22} color={colors.accent} /> : null}
          </View>
        ))}
      </View>
      <View style={{ alignItems: "center", gap: 2 }}>
        <Text style={{ color: colors.textPrimary, fontSize: 16, fontWeight: "800" }}>Add cards</Text>
        <Text style={{ color: colors.textSecondary, fontSize: 13 }}>
          {intent === "want" ? "Search for the cards you want" : "Search for the cards you have"}
        </Text>
      </View>
    </Tap>
  );
}

/** The line over Trade / Cash / Either, for this intent. */
export function termsLabel(intent: Intent): string {
  return intent === "want" ? "How would you like to pay?" : "What will you accept?";
}

/**
 * Trade / Cash / Either as one quiet segmented control: the composer's
 * own three choices and values, without the lime fill, so the lime is
 * the Send button's alone.
 */
export function TermsSegment({
  intent,
  trade,
  cash,
  onChange,
}: {
  intent: Intent;
  trade: boolean;
  cash: boolean;
  onChange: (trade: boolean, cash: boolean) => void;
}) {
  const options = [
    { label: "Trade", trade: true, cash: false },
    { label: "Cash", trade: false, cash: true },
    { label: "Either", trade: true, cash: true },
  ];
  return (
    <View style={{ gap: spacing(1.5) }}>
      <Text style={{ color: colors.textSecondary, fontSize: 12, fontWeight: "600" }}>
        {termsLabel(intent)}
      </Text>
      <View
        style={{
          flexDirection: "row",
          padding: 3,
          borderRadius: 12,
          backgroundColor: "rgba(255,255,255,0.06)",
        }}
      >
        {options.map((option) => {
          const on = option.trade === trade && option.cash === cash;
          return (
            <Tap
              key={option.label}
              onPress={() => {
                if (on) return;
                Haptics.selectionAsync().catch(() => {});
                onChange(option.trade, option.cash);
              }}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              style={{
                flex: 1,
                minHeight: 36,
                alignItems: "center",
                justifyContent: "center",
                borderRadius: 9,
                backgroundColor: on ? colors.elevated : "transparent",
              }}
            >
              <Text
                style={{
                  color: on ? colors.textPrimary : colors.textMuted,
                  fontSize: 14,
                  fontWeight: on ? "800" : "600",
                }}
              >
                {option.label}
              </Text>
            </Tap>
          );
        })}
      </View>
    </View>
  );
}

/**
 * Send Flare: full width, lime, a flame before the words. Disabled
 * until there is a card; while sending, a spinner and "Sending…"; on
 * success a check and "Sent" for a moment, with a success haptic. The
 * composer's own `post` already refuses a second run while one is in
 * the air; this also ignores taps while busy.
 */
export function SendButton({
  disabled,
  onPress,
}: {
  disabled: boolean;
  /** The composer's post; resolves true when the Flare went up. */
  onPress: () => Promise<boolean>;
}) {
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const busy = useRef(false);
  const pop = useSharedValue(1);
  const popStyle = useAnimatedStyle(() => ({ transform: [{ scale: pop.value }] }));
  const off = disabled || state !== "idle";

  const press = async () => {
    if (busy.current || off) return;
    busy.current = true;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    setState("sending");
    try {
      const ok = await onPress();
      if (ok) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        pop.value = withSequence(withTiming(1.03, { duration: 120 }), withTiming(1, { duration: 160 }));
        setState("sent");
        setTimeout(() => setState("idle"), 1400);
      } else {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
        setState("idle");
      }
    } finally {
      busy.current = false;
    }
  };

  return (
    <Animated.View style={popStyle}>
      <Tap
        onPress={() => void press()}
        disabled={off}
        accessibilityRole="button"
        accessibilityState={{ disabled: off, busy: state === "sending" }}
        accessibilityLabel={state === "sending" ? "Sending" : state === "sent" ? "Sent" : "Send Flare"}
        style={{
          minHeight: 54,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "center",
          gap: spacing(2),
          borderRadius: 16,
          backgroundColor: colors.accent,
          opacity: disabled && state === "idle" ? 0.4 : 1,
        }}
      >
        {state === "sending" ? (
          <ActivityIndicator color={colors.accentContrast} />
        ) : (
          <Ionicons
            name={state === "sent" ? "checkmark-circle" : "flame"}
            size={19}
            color={colors.accentContrast}
          />
        )}
        <Text style={{ color: colors.accentContrast, fontSize: 17, fontWeight: "800" }}>
          {state === "sending" ? "Sending…" : state === "sent" ? "Sent" : "Send Flare"}
        </Text>
      </Tap>
    </Animated.View>
  );
}

/**
 * Open to trades, beneath the button behind a hairline: a fact about
 * you in this room (POST /rooms/:code/open), not a Flare, so it reads
 * as another way to take part rather than a second button.
 */
export function OpenToTradesLink({
  open,
  onToggle,
}: {
  open: boolean;
  onToggle: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <View style={{ gap: spacing(3) }}>
      <View style={{ height: 1, backgroundColor: colors.border }} />
      <Tap
        onPress={async () => {
          if (busy) return;
          setBusy(true);
          Haptics.selectionAsync().catch(() => {});
          try {
            await onToggle();
          } catch {
            /* The room's next poll says the truth; nothing to undo here. */
          } finally {
            setBusy(false);
          }
        }}
        accessibilityRole="switch"
        accessibilityState={{ checked: open, busy }}
        accessibilityLabel={open ? "Open to trades. Tap to stop" : "Let others know you're open to trades"}
        style={{ flexDirection: "row", alignItems: "center", gap: spacing(2.5), minHeight: 44 }}
      >
        <Ionicons
          name={open ? "checkmark-circle" : "swap-horizontal"}
          size={18}
          color={open ? colors.accent : colors.textSecondary}
        />
        <Animated.View key={open ? "on" : "off"} entering={FadeIn.duration(160)} exiting={FadeOut.duration(100)} style={{ flex: 1 }}>
          {open ? (
            <>
              <Text style={{ color: colors.textPrimary, fontSize: 14, fontWeight: "700" }}>
                You're open to trades
              </Text>
              <Text style={{ color: colors.textSecondary, fontSize: 12 }}>Tap to stop</Text>
            </>
          ) : (
            <>
              <Text style={{ color: colors.textSecondary, fontSize: 12 }}>Just browsing?</Text>
              <Text style={{ color: colors.accent, fontSize: 14, fontWeight: "700" }}>
                Let others know you're open to trades →
              </Text>
            </>
          )}
        </Animated.View>
        {busy ? <ActivityIndicator size="small" color={colors.textSecondary} /> : null}
      </Tap>
    </View>
  );
}
