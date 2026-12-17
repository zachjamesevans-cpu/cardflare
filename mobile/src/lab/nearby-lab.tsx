import { Ionicons } from "@expo/vector-icons";
import { Text } from "react-native";

import type { FeedEntry } from "../api";
import { colors, spacing } from "../theme";
import { Tap } from "../ui";

/**
 * ENHANCED NEARBY (experiment "nearby", src/lab-flags.ts).
 *
 * Nearby, in the order of who you should trade with: the store you are
 * in (the banner above the tab, unchanged), mutual matches (experiment
 * "mutual"), traders holding your Flares (the traders strip), wanted
 * near you, events, then everyone else's Flares. Sections with nothing
 * in them draw nothing. Your own Flares and binders leave the middle
 * of discovery for one quiet row.
 */

/** Lower comes first. Kinds this build has never heard of go last. */
export function labNearbyRank(item: FeedEntry): number {
  switch (item.kind) {
    case "nearbyMatch":
      return 0;
    case "wanted":
      return 1;
    case "upcoming":
    case "storePost":
    case "eventUpdate":
      return 2;
    case "hunt":
      return 3;
    default:
      return 4;
  }
}

export function LabYoursLink({
  flares,
  binders,
  onPress,
}: {
  flares: number;
  binders: number;
  onPress: () => void;
}) {
  const bits = [
    flares ? `${flares} open ${flares === 1 ? "Flare" : "Flares"}` : null,
    binders ? `${binders} trade ${binders === 1 ? "binder" : "binders"}` : null,
  ].filter(Boolean);
  return (
    <Tap
      onPress={onPress}
      accessibilityRole="link"
      accessibilityLabel={`Yours: ${bits.join(", ")}`}
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: spacing(2),
        minHeight: 44,
        paddingHorizontal: spacing(1),
      }}
    >
      <Ionicons name="albums-outline" size={16} color={colors.textSecondary} />
      <Text style={{ flex: 1, color: colors.textSecondary, fontSize: 13 }}>
        {`Yours · ${bits.join(" · ")}`}
      </Text>
      <Ionicons name="chevron-forward" size={15} color={colors.textMuted} />
    </Tap>
  );
}
