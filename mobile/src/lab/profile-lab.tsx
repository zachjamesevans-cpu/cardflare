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
 * On somebody else's profile, beside Follow and Message: how many cards
 * the two of you could trade, counted from their binders up for trade and their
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
  const total = counts.have + counts.want;
  const said = [
    counts.have ? `${counts.have} of their cards you want` : null,
    counts.want ? `${counts.want} of yours they want` : null,
  ].filter(Boolean);
  /* Compact (2026-12-17 review): an icon and a count beside Message,
     the profile's own button height, instead of a bar of its own. */
  return (
    <Tap
      onPress={() => navigation.navigate("LabCompare", { playerId, name })}
      accessibilityRole="button"
      accessibilityLabel={`${said.join(", ")}. View matches with ${first}`}
      style={{
        minHeight: 48,
        minWidth: 64,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: spacing(1),
        paddingHorizontal: spacing(3),
        borderRadius: radius.control,
        borderWidth: 1,
        borderColor: colors.accent,
        backgroundColor: colors.accentTint,
      }}
    >
      <Ionicons name={counts.have && counts.want ? "swap-horizontal" : "flame"} size={16} color={colors.accent} />
      <Text style={{ color: colors.accent, fontSize: 14, fontWeight: "800" }}>{total}</Text>
    </Tap>
  );
}
