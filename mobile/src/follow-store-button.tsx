import { useState } from "react";
import { ActivityIndicator, Text } from "react-native";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";

import { followStore, removeLocal } from "./api";
import { markFeedStale } from "./feed-refresh";
import { Tap } from "./ui";
import { colors, radius, spacing } from "./theme";

/**
 * Follow, or Following: the website's follow-store-button in the app's
 * shape, the same two words.
 *
 * Flips the moment it is tapped and settles on what the server says,
 * so a tap at a counter on bad wifi reads as done rather than stuck;
 * a failed write puts the old word back. A follow is a Feed item from
 * then on, so the Feed is told it is stale the way a posted Flare
 * tells it.
 *
 * Rendered only for a signed-in account. The screen decides what a
 * guest sees instead ("Sign in to follow"), because a button that
 * cannot work is a lie.
 */
export function FollowStoreButton({
  storeId,
  initial,
  size = "full",
}: {
  storeId: string;
  /** Whether the player already follows this store. */
  initial: boolean;
  /** `chip` sits beside a store's name in a room; `full` is a button;
      `wide` spans its row, the store page's own (2026-12-01). */
  size?: "chip" | "full" | "wide" | "action";
}) {
  const [following, setFollowing] = useState(initial);
  const [busy, setBusy] = useState(false);

  const toggle = () => {
    if (busy) return;
    const next = !following;
    setFollowing(next);
    setBusy(true);
    const write: Promise<boolean> = next
      ? followStore(storeId).then((result) => result.following)
      : removeLocal(storeId).then(() => false);
    write
      .then((settled) => {
        setFollowing(settled);
        markFeedStale();
      })
      .catch(() => setFollowing(!next))
      .finally(() => setBusy(false));
  };

  const chip = size === "chip";
  const wide = size === "wide";

  /* The store page's action row (2026-12-24): Follow is the one filled
     button until it is done, then Following goes quiet beside
     Directions and Share. */
  if (size === "action") {
    return (
      <Tap
        disabled={busy}
        onPress={() => {
          Haptics.selectionAsync().catch(() => {});
          toggle();
        }}
        accessibilityRole="button"
        accessibilityLabel={following ? "Following" : "Follow"}
        style={{
          flex: 1,
          minHeight: 40,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "center",
          gap: spacing(1.5),
          borderRadius: radius.control,
          backgroundColor: following ? colors.elevated : colors.accent,
        }}
      >
        {busy ? (
          <ActivityIndicator size="small" color={following ? colors.textPrimary : colors.accentContrast} />
        ) : following ? (
          <MaterialCommunityIcons name="check" size={16} color={colors.textPrimary} />
        ) : null}
        <Text
          style={{
            color: following ? colors.textPrimary : colors.accentContrast,
            fontWeight: following ? "600" : "800",
            fontSize: 15,
          }}
        >
          {following ? "Following" : "Follow"}
        </Text>
      </Tap>
    );
  }

  return (
    <Tap
      disabled={busy}
      onPress={toggle}
      hitSlop={chip ? 8 : 2}
      accessibilityLabel={following ? "Following" : "Follow"}
      style={{
        alignSelf: wide ? "stretch" : "flex-start",
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        minHeight: wide ? 48 : undefined,
        gap: spacing(1),
        borderRadius: chip ? 999 : radius.control,
        borderWidth: 1,
        borderColor: following ? colors.border : `${colors.accent}66`,
        backgroundColor: following ? colors.elevated : colors.accentTint,
        paddingHorizontal: chip ? spacing(2) : spacing(3),
        paddingVertical: chip ? spacing(0.75) : spacing(1.5),
      }}
    >
      {busy ? (
        <ActivityIndicator size="small" color={colors.accent} />
      ) : (
        <MaterialCommunityIcons
          name={following ? "check" : "plus"}
          size={chip ? 14 : 16}
          color={following ? colors.textSecondary : colors.accent}
        />
      )}
      <Text
        style={{
          color: following ? colors.textSecondary : colors.accent,
          fontWeight: "600",
          fontSize: chip ? 12 : wide ? 15 : 13,
        }}
      >
        {following ? "Following" : "Follow"}
      </Text>
    </Tap>
  );
}
