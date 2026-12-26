import { Ionicons } from "@expo/vector-icons";
import type { ReactNode } from "react";
import { Text, type AccessibilityRole, type StyleProp, type ViewStyle } from "react-native";

import { colors, spacing } from "./theme";
import { Tap } from "./ui";

/**
 * THE filter chip: one look for every row of chips in the app, the
 * Shop's kinds, the room's games, Customize's categories, a binder's
 * All / On your hunts, the traders' filters, a distance, a printing.
 * The website draws the same chip (src/components/ui/filter-chip.tsx).
 *
 * The founder (2026-12-25): the chips "differ" from screen to screen,
 * an outlined lime pill here and a solid lime pill there. Now one:
 * the chip that is on is a faint wash of the accent with the accent's
 * own text, the others sit on the raised charcoal step in primary
 * text. No border on either, the same height, radius, padding and
 * type on both clients.
 *
 * Navigation tabs with an underline (a profile's Showcase / Flares /
 * Trades, a store's Posts / Events / About) are not filter chips and
 * do not use this.
 */
export const FILTER_CHIP_HEIGHT = 36;

export function FilterChip({
  label,
  selected,
  onPress,
  icon,
  trailing,
  disabled = false,
  accessibilityLabel,
  accessibilityRole = "button",
  style,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
  /** A glyph before the words, in the chip's own colour. */
  icon?: keyof typeof Ionicons.glyphMap;
  /** Anything after the words: a count, a "SOON". */
  trailing?: ReactNode;
  disabled?: boolean;
  accessibilityLabel?: string;
  accessibilityRole?: AccessibilityRole;
  /** Layout only (flex: 1 in an equal-width row); never the look. */
  style?: StyleProp<ViewStyle>;
}) {
  const ink = selected ? colors.accent : colors.textPrimary;
  return (
    <Tap
      onPress={onPress}
      disabled={disabled}
      accessibilityRole={accessibilityRole}
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ selected, disabled }}
      style={[
        {
          height: FILTER_CHIP_HEIGHT,
          maxWidth: "100%",
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "center",
          gap: spacing(1.5),
          borderRadius: 999,
          paddingHorizontal: spacing(3.5),
          backgroundColor: selected ? colors.accentTint : colors.elevated,
          opacity: disabled ? 0.5 : 1,
        },
        style,
      ]}
    >
      {icon ? <Ionicons name={icon} size={15} color={ink} /> : null}
      <Text
        numberOfLines={1}
        maxFontSizeMultiplier={1.3}
        style={{ flexShrink: 1, color: ink, fontSize: 14, fontWeight: "600" }}
      >
        {label}
      </Text>
      {trailing}
    </Tap>
  );
}
