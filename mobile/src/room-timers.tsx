import { useEffect, useState } from "react";
import { Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";

import { readRoomTimer, type RoomTimerWire } from "./room-timer-wire";
import { Card, Tap } from "./ui";
import { colors, spacing } from "./theme";

/**
 * The wall's tournament clocks, in a pocket — the app's twin of the
 * website's RoomTimers. The wire carries instants, so this ticks on
 * the phone's own clock: right between refreshes, and it rolls into
 * extra time (red) by itself the moment the television does.
 */
export function RoomTimersCard({ timers }: { timers: RoomTimerWire[] | undefined }) {
  const count = timers?.length ?? 0;
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (count === 0) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [count]);

  if (!timers || timers.length === 0) return null;

  return (
    <Card>
      {timers.map((wire) => {
        const reading = readRoomTimer(wire, now);

        return (
          <View
            key={wire.id}
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              gap: spacing(3),
            }}
          >
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text
                numberOfLines={1}
                style={{ color: colors.textPrimary, fontSize: 15, fontWeight: "700" }}
              >
                {wire.gameName}
                {wire.round !== null ? (
                  <Text style={{ color: colors.textMuted, fontWeight: "400" }}>
                    {` · Round ${wire.round}`}
                  </Text>
                ) : null}
              </Text>
              <Text
                numberOfLines={1}
                style={{
                  color: reading.atTime ? colors.danger : colors.textMuted,
                  fontSize: 12,
                  fontWeight: reading.atTime ? "700" : "400",
                }}
              >
                {reading.label}
              </Text>
            </View>

            <Text
              style={{
                color: reading.atTime ? colors.danger : colors.textPrimary,
                fontSize: 22,
                fontWeight: "800",
                fontVariant: ["tabular-nums"],
              }}
            >
              {reading.clock}
            </Text>
          </View>
        );
      })}
    </Card>
  );
}

/**
 * The room's clock in one line (2026-12-24), beside the players count:
 * your game's, or the first, as "One Piece R3 31:45". Red at time, as
 * the card. With more than one clock, tapping it opens them all.
 */
export function RoomClockLine({
  timers,
  prefer,
  open,
  onToggle,
}: {
  timers: RoomTimerWire[] | undefined;
  prefer: string | null;
  open: boolean;
  onToggle: () => void;
}) {
  const count = timers?.length ?? 0;
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (count === 0) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [count]);
  if (!timers || timers.length === 0) return null;
  const wire = timers.find((timer) => timer.game === prefer) ?? timers[0];
  const reading = readRoomTimer(wire, now);
  const many = timers.length > 1;
  const line = (
    <Text style={{ color: colors.textSecondary, fontSize: 14 }}>
      {wire.gameName}
      {wire.round !== null ? ` R${wire.round}` : ""}{" "}
      <Text
        style={{
          color: reading.atTime ? colors.danger : colors.textPrimary,
          fontWeight: "700",
          fontVariant: ["tabular-nums"],
        }}
      >
        {reading.clock}
      </Text>
    </Text>
  );
  if (!many) return line;
  return (
    <Tap
      onPress={onToggle}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityState={{ expanded: open }}
      accessibilityLabel={`${wire.gameName} clock, ${reading.clock}. ${open ? "Hide" : "Show"} all clocks`}
      style={{ flexDirection: "row", alignItems: "center", gap: 2 }}
    >
      {line}
      <Ionicons name={open ? "chevron-up" : "chevron-down"} size={13} color={colors.textMuted} />
    </Tap>
  );
}
