import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Text } from "react-native";

import { colors, radius, spacing } from "./theme";
import { Tap } from "./ui";

/**
 * Send, in every message composer (2026-12-25): muted and inert while
 * the box is empty or only spaces, lime the moment there is something to
 * send. The founder's sleek pass: a lime button that does nothing is a
 * button that lies. The website's twin is src/components/ui/send-button.tsx.
 *
 * Works out its own pending state from the work it starts, the way
 * AsyncButton does: the label turns to `pendingLabel`, a second tap is
 * refused while the first is in flight, and the screen's own error line
 * reports a failure.
 */
export function SendButton({
  label,
  pendingLabel,
  onPress,
  empty,
  accessibilityLabel,
}: {
  label: string;
  pendingLabel: string;
  onPress: () => Promise<unknown> | void;
  /** Nothing to send yet: the draft is empty or whitespace. */
  empty: boolean;
  accessibilityLabel?: string;
}) {
  const [busy, setBusy] = useState(false);
  const alive = useRef(true);
  const running = useRef(false);
  useEffect(
    () => () => {
      alive.current = false;
    },
    [],
  );
  const live = !empty;
  return (
    <Tap
      onPress={() => {
        if (empty || running.current) return;
        running.current = true;
        setBusy(true);
        void Promise.resolve(onPress())
          .catch(() => {
            /* The screen's error line is the report. */
          })
          .finally(() => {
            running.current = false;
            if (alive.current) setBusy(false);
          });
      }}
      disabled={empty || busy}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: empty || busy }}
      style={{
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: spacing(2),
        minHeight: 48,
        paddingVertical: spacing(3),
        paddingHorizontal: spacing(5),
        borderRadius: radius.control,
        backgroundColor: live ? colors.accent : colors.elevated,
        opacity: busy ? 0.7 : 1,
      }}
    >
      {busy ? <ActivityIndicator size="small" color={colors.accentContrast} /> : null}
      <Text
        style={{
          color: live ? colors.accentContrast : colors.textMuted,
          fontSize: 15,
          fontWeight: "700",
        }}
      >
        {busy ? pendingLabel : label}
      </Text>
    </Tap>
  );
}
