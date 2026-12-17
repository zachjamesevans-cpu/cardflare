import { Ionicons } from "@expo/vector-icons";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useEffect, useState } from "react";
import { Text, View } from "react-native";

import type { StackParams } from "../../App";
import { useLabFlag } from "../lab-flags";
import { colors, radius, spacing } from "../theme";
import { Tap } from "../ui";
import { theyHaveForYou, theyWantFromYou } from "./match-data";

/**
 * ENHANCED PROFILES (experiment "profiles", src/lab-flags.ts).
 *
 * On somebody else's profile, under Follow and Message: what the two of
 * you could trade, counted from their binders up for trade and their
 * open Flares (src/lab/match-data.ts), with View matches opening both
 * sides (screens/lab-compare.tsx). Nothing when there is nothing; no
 * invented numbers, ratings or achievements.
 */
export function LabProfileMatches({ playerId, name }: { playerId: string; name: string }) {
  const on = useLabFlag("profiles");
  const navigation = useNavigation<NativeStackNavigationProp<StackParams>>();
  const [counts, setCounts] = useState<{ have: number; want: number } | null>(null);
  useEffect(() => {
    if (!on) return;
    let live = true;
    void Promise.all([theyHaveForYou(playerId), theyWantFromYou(playerId)]).then(([have, want]) => {
      if (live) setCounts({ have: have.length, want: want.length });
    });
    return () => {
      live = false;
    };
  }, [on, playerId]);
  if (!on || !counts || (counts.have === 0 && counts.want === 0)) return null;
  const first = name.split(" ")[0];
  const bits = [
    counts.have ? `${counts.have} you want` : null,
    counts.want ? `${counts.want} of yours wanted` : null,
  ].filter(Boolean);
  return (
    <Tap
      onPress={() => navigation.navigate("LabCompare", { playerId, name })}
      accessibilityRole="button"
      accessibilityLabel={`${bits.join(", ")}. View matches with ${first}`}
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: spacing(2),
        minHeight: 44,
        marginTop: spacing(1),
        paddingHorizontal: spacing(3),
        borderRadius: radius.control,
        borderWidth: 1,
        borderColor: colors.border,
        backgroundColor: colors.surface,
      }}
    >
      <Ionicons name={counts.have && counts.want ? "swap-horizontal" : "flame"} size={15} color={colors.accent} />
      <Text numberOfLines={1} style={{ flex: 1, color: colors.textPrimary, fontSize: 13, fontWeight: "600" }}>
        {bits.join(" · ")}
      </Text>
      <Text style={{ color: colors.accent, fontSize: 13, fontWeight: "800" }}>View matches</Text>
      <Ionicons name="chevron-forward" size={14} color={colors.accent} />
    </Tap>
  );
}

