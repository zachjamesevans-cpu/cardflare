import { Text, View } from "react-native";

import { slabTag, type Slab } from "./slab";
import { colors } from "./theme";

/**
 * "PSA 10" in a graded card's top right corner, the corner the copies
 * tag leaves free, drawn like that tag (quantity-badge.tsx). A fact
 * about the card, not a feature (slab.ts). The website's is in
 * FeedTile (src/components/feed/feed-tile.tsx).
 */
export function SlabTag({ slab }: { slab: Slab | null | undefined }) {
  const tag = slabTag(slab);
  if (!tag) return null;
  return (
    <View
      pointerEvents="none"
      style={{
        position: "absolute",
        top: 4,
        right: 4,
        borderRadius: 999,
        backgroundColor: colors.scrim,
        borderWidth: 1,
        borderColor: colors.borderStrong,
        paddingHorizontal: 5,
        paddingVertical: 1,
      }}
    >
      <Text
        maxFontSizeMultiplier={1.3}
        style={{ color: colors.textPrimary, fontSize: 10, fontWeight: "700" }}
      >
        {tag}
      </Text>
    </View>
  );
}
