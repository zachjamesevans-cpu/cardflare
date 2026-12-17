import { Ionicons } from "@expo/vector-icons";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useEffect, useState } from "react";
import { Text, View } from "react-native";

import type { StackParams } from "../../App";
import type { BinderCard, MatchCard, ProfileFlare } from "../api";
import { useLabFlag } from "../lab-flags";
import { ThumbRow } from "../mutual-match";
import { PlayerAvatar } from "../player-avatar";
import { colors, radius, spacing } from "../theme";
import { Tap } from "../ui";
import { type MutualAnswer, type MutualMatch, loadMutualMatches } from "./match-data";

/**
 * MUTUAL MATCHING (experiment "mutual", src/lab-flags.ts).
 *
 * One compact card per trader who has cards you want AND wants cards
 * you have: who, how far (already rounded to a ZIP centroid by the
 * server), how many cards they trade, both sides as thumbnails, and
 * the way into the comparison (screens/lab-compare.tsx). The thumbnail
 * rows are the night matches' own (mutual-match.tsx), not a copy.
 */

export const asMatchCard = (card: BinderCard): MatchCard => ({
  cardId: card.cardId,
  name: card.name,
  number: card.number,
  imageUrl: card.imageUrl,
  printingLabel: card.printingLabel,
  match: "exact",
});

export const flareAsMatchCard = (flare: ProfileFlare): MatchCard => ({
  cardId: flare.cardId,
  name: flare.cardName,
  number: flare.cardNumber,
  imageUrl: flare.imageUrl,
  printingLabel: flare.printingLabel,
  match: flare.match === "other-printing" ? "other-printing" : "exact",
});

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

export function LabMutualCard({ row }: { row: MutualMatch }) {
  const navigation = useNavigation<NativeStackNavigationProp<StackParams>>();
  const { trader, theyHave, theyWant } = row;
  const haveCount = theyHave.length || trader.matchCount;
  const first = trader.displayName.split(" ")[0];
  return (
    <View
      style={{
        borderRadius: radius.card,
        borderWidth: 1,
        borderColor: colors.border,
        backgroundColor: colors.surface,
        padding: spacing(3.5),
        gap: spacing(3),
      }}
    >
      <Tap
        onPress={() => navigation.navigate("PlayerProfile", { playerId: trader.playerId })}
        accessibilityLabel={`${trader.displayName}, ${trader.milesLabel}`}
        style={{ flexDirection: "row", alignItems: "center", gap: spacing(2.5) }}
      >
        <PlayerAvatar
          displayName={trader.displayName}
          seed={trader.playerId}
          avatarUrl={trader.avatarUrl}
          frame={trader.frame}
          size={40}
        />
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={{ color: colors.textPrimary, fontSize: 16, fontWeight: "800" }} numberOfLines={1}>
            {trader.displayName}
          </Text>
          <Text style={{ color: colors.textSecondary, fontSize: 12 }} numberOfLines={1}>
            {`${trader.milesLabel} · ${trader.tradeCount} for trade`}
          </Text>
        </View>
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 4,
            paddingHorizontal: spacing(2),
            paddingVertical: 3,
            borderRadius: 999,
            backgroundColor: colors.accentTint,
          }}
        >
          <Ionicons name="swap-horizontal" size={12} color={colors.accent} />
          <Text style={{ color: colors.accent, fontSize: 11, fontWeight: "800" }}>Mutual</Text>
        </View>
      </Tap>

      {theyHave.length > 0 ? (
        <ThumbRow label={`${first} has ${plural(haveCount, "card", "cards")} you want`} cards={theyHave.map(asMatchCard)} />
      ) : (
        <Text style={{ color: colors.textMuted, fontSize: 12, fontWeight: "600" }}>
          {`${first} has ${plural(haveCount, "card", "cards")} you want`}
        </Text>
      )}
      <ThumbRow
        label={`You have ${plural(theyWant.length, "card", "cards")} ${first} wants`}
        cards={theyWant.map(flareAsMatchCard)}
        held
      />

      <Tap
        onPress={() =>
          navigation.navigate("LabCompare", {
            playerId: trader.playerId,
            name: trader.displayName,
          })
        }
        accessibilityRole="button"
        style={{
          height: 44,
          borderRadius: 999,
          alignItems: "center",
          justifyContent: "center",
          flexDirection: "row",
          gap: spacing(1.5),
          backgroundColor: colors.accent,
        }}
      >
        <Text style={{ color: colors.accentContrast, fontSize: 14, fontWeight: "800" }}>
          View trade possibilities
        </Text>
        <Ionicons name="chevron-forward" size={15} color={colors.accentContrast} />
      </Tap>
    </View>
  );
}

/**
 * Nearby's mutual matches: a heading and up to three cards, or nothing
 * at all when there are none (no empty box, no spinner left behind).
 */
export function LabNearbyMutual({ radius: miles, refreshKey }: { radius?: number | null; refreshKey?: number }) {
  const on = useLabFlag("mutual");
  const [answer, setAnswer] = useState<MutualAnswer | null>(null);
  useEffect(() => {
    if (!on) return;
    let live = true;
    void loadMutualMatches(miles)
      .then((next) => {
        if (live) setAnswer(next);
      })
      .catch(() => {
        if (live) setAnswer({ state: "unavailable" });
      });
    return () => {
      live = false;
    };
  }, [on, miles, refreshKey]);
  if (!on || !answer || answer.state !== "ok" || answer.mutual.length === 0) return null;
  return (
    <View style={{ gap: spacing(2.5) }}>
      <LabSectionHeading icon="swap-horizontal" label="Mutual matches" count={answer.mutual.length} />
      {answer.mutual.slice(0, 3).map((row) => (
        <LabMutualCard key={row.trader.playerId} row={row} />
      ))}
    </View>
  );
}

/** A section's quiet heading, the Feed's size: icon, words, count. */
export function LabSectionHeading({
  icon,
  label,
  count,
}: {
  icon: React.ComponentProps<typeof Ionicons>["name"];
  label: string;
  count?: number;
}) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: spacing(1.5) }}>
      <Ionicons name={icon} size={14} color={colors.textSecondary} />
      <Text style={{ color: colors.textPrimary, fontSize: 15, fontWeight: "800" }}>{label}</Text>
      {count !== undefined ? (
        <Text style={{ color: colors.textMuted, fontSize: 13, fontWeight: "600" }}>{count}</Text>
      ) : null}
    </View>
  );
}
