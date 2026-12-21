import { Ionicons } from "@expo/vector-icons";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useEffect, useState } from "react";
import { Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import type { StackParams } from "../App";
import { tradeBarCounts } from "./trade-bar-copy";
import { readTradeMatch } from "./lab/match-data";
import { colors, gutter, radius, spacing } from "./theme";
import { firstNameOf } from "./trade-compare-copy";
import { Tap } from "./ui";

/**
 * THE TRADE BAR (2026-12-18), pinned at the foot of somebody's profile:
 * "Trade with Maya" and, when there is something, "3 you want · 2 want
 * yours". The founder, after a competitor's "Trade now · 0 you want":
 * one button that says whether there is a trade and starts it.
 *
 * With a match it opens both sides (screens/trade-compare.tsx); with
 * none it opens their first binder up for trade, where cards are picked
 * into an offer. With neither there is nothing to start, and no bar. The
 * counts are the compare screen's own, each card once, and the website's
 * bar reads the same answer (src/lib/trades/trade-match.ts).
 */
export function TradeBar({
  playerId,
  name,
  tradeBinderId,
}: {
  playerId: string;
  name: string;
  /** Their first binder up for trade; null hides the bar when nothing matches. */
  tradeBinderId: string | null;
}) {
  const navigation = useNavigation<NativeStackNavigationProp<StackParams>>();
  const insets = useSafeAreaInsets();
  const [counts, setCounts] = useState<{ have: number; want: number } | null>(null);

  useEffect(() => {
    let live = true;
    readTradeMatch(playerId).then(
      (match) => {
        if (live) setCounts({ have: match.get.length, want: match.give.length });
      },
      /* Not read: the bar still opens their binder, and counts nothing. */
      () => {},
    );
    return () => {
      live = false;
    };
  }, [playerId]);

  const matched = counts !== null && counts.have + counts.want > 0;
  if (!matched && !tradeBinderId) return null;
  const first = firstNameOf(name);
  const line = counts ? tradeBarCounts(counts.have, counts.want) : null;

  return (
    <Tap
      onPress={() =>
        matched
          ? navigation.navigate("TradeCompare", { playerId, name })
          : navigation.navigate("Binder", { playerId, binderId: tradeBinderId as string })
      }
      accessibilityRole="button"
      accessibilityLabel={`Trade with ${first}${line ? `. ${line}` : ""}`}
      style={{
        position: "absolute",
        left: gutter,
        right: gutter,
        bottom: insets.bottom + spacing(3),
        minHeight: 54,
        flexDirection: "row",
        alignItems: "center",
        gap: spacing(2),
        paddingHorizontal: spacing(4),
        borderRadius: radius.panel,
        backgroundColor: colors.accent,
        shadowColor: "#000",
        shadowOpacity: 0.4,
        shadowRadius: 12,
        shadowOffset: { width: 0, height: 4 },
      }}
    >
      <Text style={{ color: colors.accentContrast, fontSize: 16, fontWeight: "800" }}>
        {`Trade with ${first}`}
      </Text>
      <View style={{ flex: 1 }} />
      {line ? (
        <Text
          numberOfLines={1}
          style={{ flexShrink: 1, color: colors.accentContrast, fontSize: 13, fontWeight: "600", opacity: 0.8 }}
        >
          {line}
        </Text>
      ) : null}
      <Ionicons name="chevron-forward" size={16} color={colors.accentContrast} />
    </Tap>
  );
}
