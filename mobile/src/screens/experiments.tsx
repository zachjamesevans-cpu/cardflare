import { ScrollView, Switch, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import {
  INTENSITY_STEPS,
  LAB_FLAGS,
  setLabIntensity,
  useLabIntensitySetting,
  resetLabFlags,
  setAllLabFlags,
  setLabFlag,
  useLabFlags,
} from "../lab-flags";
import { colors, gutter, radius, spacing } from "../theme";
import { Button } from "../ui";

/**
 * EXPERIMENTS: the UX v2 sandbox's switches (src/lab-flags.ts).
 *
 * Development builds only: App.tsx registers this route under __DEV__
 * and Settings shows its button only there. Each switch takes effect at
 * once, so the same screen can be looked at both ways in a few seconds.
 */
export function ExperimentsScreen() {
  const flags = useLabFlags();
  const insets = useSafeAreaInsets();
  const onCount = LAB_FLAGS.filter((f) => flags[f.key]).length;
  const intensity = useLabIntensitySetting();
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.canvas }}
      contentContainerStyle={{
        padding: gutter,
        paddingBottom: insets.bottom + spacing(8),
        gap: spacing(4),
      }}
    >
      <Text style={{ color: colors.textSecondary, fontSize: 13, lineHeight: 18 }}>
        {`${onCount} of ${LAB_FLAGS.length} on. Development builds only. Message buttons open real conversations unless Demo mode is on.`}
      </Text>
      <View style={{ flexDirection: "row", gap: spacing(2) }}>
        <View style={{ flex: 1 }}>
          <Button label="All on" variant="secondary" onPress={() => setAllLabFlags(true)} />
        </View>
        <View style={{ flex: 1 }}>
          <Button label="All off" variant="secondary" onPress={() => setAllLabFlags(false)} />
        </View>
      </View>
      <View
        style={{
          borderRadius: radius.card,
          borderWidth: 1,
          borderColor: colors.border,
          backgroundColor: colors.surface,
          overflow: "hidden",
        }}
      >
        {LAB_FLAGS.map((flag, index) => {
          const on = flags[flag.key] === true;
          return (
            <View
              key={flag.key}
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: spacing(3),
                minHeight: 56,
                paddingHorizontal: spacing(4),
                paddingVertical: spacing(3),
                borderTopWidth: index === 0 ? 0 : 1,
                borderTopColor: colors.border,
              }}
            >
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={{ color: colors.textPrimary, fontSize: 15, fontWeight: "600" }}>
                  {flag.label}
                </Text>
                <Text style={{ color: colors.textSecondary, fontSize: 12, lineHeight: 16 }}>
                  {flag.line}
                </Text>
              </View>
              <Switch
                value={on}
                onValueChange={(next) => setLabFlag(flag.key, next)}
                trackColor={{ true: colors.accent, false: colors.borderStrong }}
                accessibilityLabel={flag.label}
              />
            </View>
          );
        })}
      </View>
      {flags.cosmetics ? (
        <View style={{ gap: spacing(2) }}>
          <Text style={{ color: colors.textPrimary, fontSize: 15, fontWeight: "600" }}>
            Cosmetic intensity
          </Text>
          <View style={{ flexDirection: "row", gap: spacing(2) }}>
            {INTENSITY_STEPS.map((step) => {
              const on = Math.abs(intensity - step) < 0.01;
              return (
                <Text
                  key={step}
                  onPress={() => setLabIntensity(step)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  style={{
                    flex: 1,
                    textAlign: "center",
                    paddingVertical: spacing(2.5),
                    borderRadius: 999,
                    overflow: "hidden",
                    borderWidth: 1,
                    borderColor: on ? colors.accent : colors.border,
                    backgroundColor: on ? colors.accentTint : colors.surface,
                    color: on ? colors.accent : colors.textSecondary,
                    fontSize: 13,
                    fontWeight: "700",
                  }}
                >
                  {`${Math.round(step * 100)}%`}
                </Text>
              );
            })}
          </View>
          <Text style={{ color: colors.textSecondary, fontSize: 12, lineHeight: 16 }}>
            Hold any showcase card to see its art without effects.
          </Text>
        </View>
      ) : null}
      <Button label="Reset to original experience" variant="secondary" onPress={resetLabFlags} />
    </ScrollView>
  );
}
