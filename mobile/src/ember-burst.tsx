import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { useEffect, useState } from "react";
import { Modal, Pressable, Text, View } from "react-native";
import Animated, {
  Easing,
  FadeIn,
  FadeInDown,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
} from "react-native-reanimated";

import { FloatBackdrop } from "./float-backdrop";
import { colors, spacing } from "./theme";

/**
 * The moment a trade is confirmed, or a check-in pays: the founder
 * (2026-11-29), "a cool quick animation once trade has been confirmed
 * and how much." The flame pops, a ring of heat rolls out, twelve
 * sparks fly, the Embers count up, and the line under them says what
 * it was for, with a success buzz. A tap, or three seconds, closes it.
 * The website plays the same burst (src/components/trades/ember-burst.tsx).
 */

export const SPARKS = 12;
const COUNT_MS = 700;
const EASE = Easing.bezier(0.22, 1, 0.36, 1);

export interface Burst {
  /** Embers this paid; 0 shows the check without a number. */
  earned: number;
  title: string;
  detail: string | null;
  chip?: string | null;
}

export function EmberBurst({ burst, onDone }: { burst: Burst | null; onDone: () => void }) {
  /* The burst plays once the overlay has finished fading in: started on
     mount, the pop and the sparks were spent behind the fade (seen in a
     simulator recording, 2026-11-29). */
  const [shown, setShown] = useState(false);
  return (
    <Modal
      visible={burst !== null}
      transparent
      animationType="fade"
      onShow={() => setShown(true)}
      onDismiss={() => setShown(false)}
      onRequestClose={onDone}
    >
      {/* The blur every overlay in the app floats on (float-backdrop.tsx). */}
      {burst ? <FloatBackdrop /> : null}
      {burst && shown ? (
        <BurstBody
          burst={burst}
          onDone={() => {
            setShown(false);
            onDone();
          }}
        />
      ) : null}
    </Modal>
  );
}

function BurstBody({ burst, onDone }: { burst: Burst; onDone: () => void }) {
  const shown = useCountUp(burst.earned);
  const pop = useSharedValue(0.3);
  const ring = useSharedValue(0);
  const fly = useSharedValue(0);

  useEffect(() => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    pop.value = withSequence(
      withTiming(1.18, { duration: 290, easing: EASE }),
      withTiming(1, { duration: 230, easing: EASE }),
    );
    ring.value = withDelay(120, withTiming(1, { duration: 900, easing: EASE }));
    fly.value = withDelay(140, withTiming(1, { duration: 800, easing: EASE }));
    const timer = setTimeout(onDone, 3200);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const popStyle = useAnimatedStyle(() => ({
    opacity: Math.min(1, pop.value * 2),
    transform: [{ scale: pop.value }],
  }));
  const ringStyle = useAnimatedStyle(() => ({
    opacity: 0.9 * (1 - ring.value),
    transform: [{ scale: 0.2 + ring.value * 2.4 }],
  }));

  return (
    <Pressable
      onPress={onDone}
      accessibilityRole="button"
      accessibilityLabel={`${burst.title}. ${burst.earned > 0 ? `${burst.earned} Embers.` : ""} Close`}
      style={{
        flex: 1,
        alignItems: "center",
        justifyContent: "center",
        paddingHorizontal: spacing(6),
        gap: spacing(3),
      }}
    >
      <View style={{ width: 112, height: 112, alignItems: "center", justifyContent: "center" }}>
        <Animated.View
          style={[
            {
              position: "absolute",
              width: 112,
              height: 112,
              borderRadius: 56,
              borderWidth: 2,
              borderColor: colors.ember,
            },
            ringStyle,
          ]}
        />
        {Array.from({ length: SPARKS }, (_, index) => (
          <Spark key={index} index={index} fly={fly} />
        ))}
        <Animated.View
          style={[
            {
              width: 96,
              height: 96,
              borderRadius: 48,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: "rgba(255,138,61,0.16)",
              borderWidth: 1,
              borderColor: "rgba(255,138,61,0.5)",
              shadowColor: colors.ember,
              shadowOpacity: 0.8,
              shadowRadius: 24,
              shadowOffset: { width: 0, height: 0 },
            },
            popStyle,
          ]}
        >
          {burst.earned > 0 ? (
            <Ionicons name="flame" size={52} color={colors.ember} />
          ) : (
            <Ionicons name="checkmark" size={52} color={colors.accent} />
          )}
        </Animated.View>
      </View>

      {burst.earned > 0 ? (
        <Animated.View
          entering={FadeInDown.delay(220).duration(420)}
          style={{ flexDirection: "row", alignItems: "baseline", gap: spacing(2) }}
        >
          <Text
            style={{
              color: colors.textPrimary,
              fontSize: 48,
              fontWeight: "800",
              fontVariant: ["tabular-nums"],
            }}
          >
            {`+${shown}`}
          </Text>
          <Text style={{ color: colors.ember, fontSize: 24, fontWeight: "700" }}>
            {burst.earned === 1 ? "Ember" : "Embers"}
          </Text>
        </Animated.View>
      ) : null}
      <Animated.Text
        entering={FadeInDown.delay(320).duration(420)}
        style={{ color: colors.textPrimary, fontSize: 19, fontWeight: "800", textAlign: "center" }}
      >
        {burst.title}
      </Animated.Text>
      {burst.detail ? (
        <Animated.Text
          entering={FadeInDown.delay(380).duration(420)}
          style={{ color: colors.textSecondary, fontSize: 15, textAlign: "center" }}
        >
          {burst.detail}
        </Animated.Text>
      ) : null}
      {burst.chip ? (
        <Animated.View
          entering={FadeIn.delay(440).duration(420)}
          style={{
            borderRadius: 999,
            borderWidth: 1,
            borderColor: colors.accent,
            paddingHorizontal: spacing(3),
            paddingVertical: spacing(1),
          }}
        >
          <Text style={{ color: colors.accent, fontSize: 12, fontWeight: "800" }}>
            {burst.chip}
          </Text>
        </Animated.View>
      ) : null}
    </Pressable>
  );
}

export function Spark({
  index,
  fly,
}: {
  index: number;
  fly: ReturnType<typeof useSharedValue<number>>;
}) {
  const angle = (Math.PI * 2 * index) / SPARKS;
  const reach = 58 + (index % 3) * 14;
  const style = useAnimatedStyle(() => ({
    /* Full bright for the first half of the flight, then out. */
    opacity: fly.value === 0 ? 0 : fly.value < 0.5 ? 1 : 2 - fly.value * 2,
    transform: [
      { translateX: Math.sin(angle) * reach * fly.value },
      { translateY: -Math.cos(angle) * reach * fly.value },
      { rotate: `${angle}rad` },
      { scale: 1 - 0.5 * fly.value },
    ],
  }));
  return (
    <Animated.View
      style={[
        {
          position: "absolute",
          width: 6,
          height: 14,
          borderRadius: 3,
          backgroundColor: colors.ember,
        },
        style,
      ]}
    />
  );
}

/** 0 up to the amount, eased, once. */
export function useCountUp(target: number): number {
  const [value, setValue] = useState(0);
  useEffect(() => {
    if (target <= 0) return;
    const start = Date.now();
    const timer = setInterval(() => {
      const t = Math.min(1, (Date.now() - start - 220) / COUNT_MS);
      const eased = t <= 0 ? 0 : 1 - Math.pow(1 - t, 3);
      setValue(Math.round(eased * target));
      if (t >= 1) clearInterval(timer);
    }, 16);
    return () => clearInterval(timer);
  }, [target]);
  return value;
}

/** What a confirmed trade says in the burst. The website's words. */
export function tradeBurst(trade: {
  earned: number;
  cardName: string;
  quantity: number;
  withName: string | null;
  inPerson: boolean;
}): Burst {
  const card = trade.quantity > 1 ? `${trade.quantity}× ${trade.cardName}` : trade.cardName;
  return {
    earned: trade.earned,
    title: "Trade confirmed",
    detail: trade.withName ? `${card} with ${trade.withName}` : card,
    chip: trade.inPerson ? "In person" : null,
  };
}

/** What a check-in says in the burst. The website's words. */
export function checkInBurst(checkIn: {
  storeName: string;
  earned: number;
  alreadyToday: boolean;
  ultra: boolean;
}): Burst {
  return {
    earned: checkIn.earned,
    title: checkIn.alreadyToday ? "Already checked in today" : "Checked in",
    detail: checkIn.alreadyToday
      ? `${checkIn.storeName}. One check-in pays each day.`
      : checkIn.storeName,
    chip: checkIn.ultra && !checkIn.alreadyToday ? "CardFlare Ultra store · 5×" : null,
  };
}

/**
 * The small one: a check-in paying on the store banner. Being there is
 * the check-in (2026-11-29), so this plays every day the app opens in a
 * store, and the full-screen burst would wear out by Tuesday. The chip
 * pops, eight sparks fly off it, the number counts up, one buzz. Only
 * when `fresh`: a banner coming back later that day just shows the chip.
 */
const CHIP_SPARKS = 8;

export function EmberChip({
  earned,
  fresh,
  label,
}: {
  earned: number;
  fresh: boolean;
  label: string;
}) {
  const pop = useSharedValue(fresh ? 0.4 : 1);
  const fly = useSharedValue(0);
  const counted = useCountUp(fresh ? earned : 0);
  const paid = earned > 0;

  useEffect(() => {
    if (!fresh) return;
    if (paid) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    }
    pop.value = withSequence(
      withTiming(1.25, { duration: 260, easing: EASE }),
      withTiming(1, { duration: 220, easing: EASE }),
    );
    if (paid) fly.value = withDelay(120, withTiming(1, { duration: 700, easing: EASE }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fresh]);

  const popStyle = useAnimatedStyle(() => ({ transform: [{ scale: pop.value }] }));
  const text = fresh && paid ? `+${counted} Ember${earned === 1 ? "" : "s"}` : label;

  return (
    <View style={{ alignItems: "center", justifyContent: "center" }}>
      {paid
        ? Array.from({ length: CHIP_SPARKS }, (_, index) => (
            <ChipSpark key={index} index={index} fly={fly} />
          ))
        : null}
      <Animated.View
        accessibilityLabel={label}
        style={[
          {
            flexDirection: "row",
            alignItems: "center",
            gap: spacing(1),
            borderRadius: 999,
            borderWidth: 1,
            borderColor: paid ? colors.ember : colors.border,
            backgroundColor: paid ? "rgba(255,138,61,0.14)" : "transparent",
            paddingHorizontal: spacing(2.5),
            paddingVertical: spacing(1),
          },
          popStyle,
        ]}
      >
        <Ionicons
          name={paid ? "flame" : "checkmark"}
          size={13}
          color={paid ? colors.ember : colors.textSecondary}
        />
        <Text
          style={{
            color: paid ? colors.ember : colors.textSecondary,
            fontSize: 12,
            fontWeight: "800",
            fontVariant: ["tabular-nums"],
          }}
        >
          {text}
        </Text>
      </Animated.View>
    </View>
  );
}

function ChipSpark({
  index,
  fly,
}: {
  index: number;
  fly: ReturnType<typeof useSharedValue<number>>;
}) {
  const angle = (Math.PI * 2 * index) / CHIP_SPARKS + 0.3;
  const reach = 34 + (index % 2) * 12;
  const style = useAnimatedStyle(() => ({
    opacity: fly.value === 0 ? 0 : fly.value < 0.5 ? 1 : 2 - fly.value * 2,
    transform: [
      { translateX: Math.sin(angle) * reach * fly.value },
      { translateY: -Math.cos(angle) * reach * 0.7 * fly.value },
      { rotate: `${angle}rad` },
      { scale: 1 - 0.5 * fly.value },
    ],
  }));
  return (
    <Animated.View
      style={[
        {
          position: "absolute",
          width: 4,
          height: 10,
          borderRadius: 2,
          backgroundColor: colors.ember,
        },
        style,
      ]}
    />
  );
}

/**
 * The moment a Flare goes up (2026-12-01): the check pops and eight
 * sparks fly off it, once. No number - posting earns no Embers
 * (ember-rules.ts) - just the feeling that it landed.
 */
export function PostedSpark() {
  const pop = useSharedValue(0.3);
  const fly = useSharedValue(0);
  useEffect(() => {
    pop.value = withSequence(
      withTiming(1.35, { duration: 240, easing: EASE }),
      withTiming(1, { duration: 220, easing: EASE }),
    );
    fly.value = withDelay(80, withTiming(1, { duration: 650, easing: EASE }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const popStyle = useAnimatedStyle(() => ({ transform: [{ scale: pop.value }] }));
  return (
    <View style={{ width: 20, height: 20, alignItems: "center", justifyContent: "center" }}>
      {Array.from({ length: CHIP_SPARKS }, (_, index) => (
        <PostedSparkDot key={index} index={index} fly={fly} />
      ))}
      <Animated.View style={popStyle}>
        <Ionicons name="checkmark-circle" size={20} color={colors.accent} />
      </Animated.View>
    </View>
  );
}

function PostedSparkDot({
  index,
  fly,
}: {
  index: number;
  fly: ReturnType<typeof useSharedValue<number>>;
}) {
  const angle = (index / CHIP_SPARKS) * Math.PI * 2;
  const style = useAnimatedStyle(() => ({
    opacity: fly.value > 0 && fly.value < 1 ? 1 - fly.value : 0,
    transform: [
      { translateX: Math.cos(angle) * 22 * fly.value },
      { translateY: Math.sin(angle) * 22 * fly.value },
    ],
  }));
  return (
    <Animated.View
      style={[
        { position: "absolute", width: 4, height: 4, borderRadius: 2, backgroundColor: colors.accent },
        style,
      ]}
    />
  );
}
