import { Ionicons } from "@expo/vector-icons";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useEffect, useState } from "react";
import { Text } from "react-native";

import type { StackParams } from "../App";
import { setGoing, storedAccessToken } from "./api";
import { markFeedStale } from "./feed-refresh";
import { colors, radius, spacing } from "./theme";
import { Tap } from "./ui";

/**
 * Going to a night, the one control everywhere (2026-12-01): "I'll be
 * there", then "✓ Going", tap again to stop going, and "12 going ›"
 * beside it into Who's going. The founder, on the store page's old
 * button: "all of these events say 'going' but when i click them they
 * either say undefined going or 'you're going'". No room opens and no
 * Flares go up: those wait for the walk-in. The website's
 * night-going.tsx is the same.
 */
export function NightGoing({
  eventId,
  code,
  youGoing,
  goingCount,
}: {
  eventId: string;
  /** The night's room code, for Who's going. */
  code: string | null;
  youGoing: boolean;
  goingCount: number;
}) {
  const navigation = useNavigation<NativeStackNavigationProp<StackParams>>();
  const [going, setGoingState] = useState(youGoing);
  const [count, setCount] = useState(goingCount);
  const [busy, setBusy] = useState(false);

  /* A newer answer from the server, when no tap is in flight. */
  useEffect(() => {
    if (busy) return;
    setGoingState(youGoing);
    setCount(goingCount);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [youGoing, goingCount]);

  const toggle = async () => {
    if (busy) return;
    if (!(await storedAccessToken())) {
      navigation.navigate("SignIn");
      return;
    }
    const next = !going;
    const before = { going, count };
    setGoingState(next);
    setCount(Math.max(0, count + (next ? 1 : -1)));
    setBusy(true);
    try {
      const answer = await setGoing(eventId, next);
      setGoingState(answer.youGoing);
      if (typeof answer.goingCount === "number") setCount(answer.goingCount);
      markFeedStale();
    } catch {
      setGoingState(before.going);
      setCount(before.count);
    } finally {
      setBusy(false);
    }
  };

  const label = `${count} going`;
  return (
    <>
      <Tap
        onPress={() => void toggle()}
        disabled={busy}
        accessibilityRole="button"
        accessibilityState={{ selected: going }}
        accessibilityLabel={going ? "Going. Tap to stop going" : "I'll be there"}
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: spacing(1.5),
          borderRadius: radius.control,
          borderWidth: 1,
          borderColor: going ? colors.border : colors.accent,
          backgroundColor: going ? colors.surface : colors.accent,
          paddingHorizontal: spacing(4),
          minHeight: 44,
          opacity: busy ? 0.7 : 1,
        }}
      >
        {going ? <Ionicons name="checkmark" size={17} color={colors.textPrimary} /> : null}
        <Text
          style={{
            color: going ? colors.textPrimary : colors.accentContrast,
            fontSize: 15,
            fontWeight: "700",
          }}
        >
          {going ? "Going" : "I'll be there"}
        </Text>
      </Tap>
      {code ? (
        <Tap
          onPress={() => navigation.navigate("WhosGoing", { code })}
          accessibilityRole="button"
          accessibilityLabel={`${label}, see who's going`}
          style={{ flexDirection: "row", alignItems: "center", gap: 6 }}
        >
          <Ionicons name="people-outline" size={16} color={colors.textMuted} />
          <Text style={{ color: colors.textSecondary, fontSize: 14 }}>{label}</Text>
          <Ionicons name="chevron-forward" size={14} color={colors.textMuted} />
        </Tap>
      ) : (
        <Text style={{ color: colors.textSecondary, fontSize: 14 }}>{label}</Text>
      )}
    </>
  );
}
