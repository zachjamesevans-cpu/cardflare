import { Ionicons } from "@expo/vector-icons";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useState } from "react";
import { ScrollView, Text, View } from "react-native";

import type { StackParams } from "../../App";
import { type FeedEntry, openDirectThread, storedAccessToken } from "../api";
import { cardFlared, useMyFlares } from "../my-flares";
import { colors, spacing } from "../theme";
import { Tap } from "../ui";

/**
 * ENHANCED FEED (experiment "feed", src/lab-flags.ts).
 *
 * - A filter row over the Feed: All, Matches, Events, Stores. Client
 *   side, over the posts already loaded, so it is instant.
 * - Under a Flare post whose cards you can answer, one line and one
 *   action: "You have 2 cards Kaito wants · Let Kaito know". The lime
 *   ring on the cards stays; this says what it means and what to do.
 * - A small kind label over posts that are not Flares (a binder
 *   pickup, a store post, an event update), so the Feed's kinds read
 *   apart without colour coding. Flare posts already say which way
 *   they point in their own header.
 *
 * Not here, and why: a game filter needs each Feed post to say its game,
 * which the server does not send yet (FeedCard has no `game`).
 */

export type LabFeedFilter = "all" | "matches" | "events" | "stores";

const FILTERS: { key: LabFeedFilter; label: string }[] = [
  { key: "all", label: "All" },
  { key: "matches", label: "Matches" },
  { key: "events", label: "Events" },
  { key: "stores", label: "Stores" },
];

type Hunt = Extract<FeedEntry, { kind: "hunt" }>;

/** Cards on somebody's want post that you hold. */
export function heldOnPost(item: Hunt): number {
  if (item.yours || item.direction === "showcase") return 0;
  return item.cards.filter((card) => card.match && card.state !== "found").length;
}

/** Cards on somebody's offering post that are on your Flares. */
export function flaredOnPost(item: Hunt): number {
  if (item.yours || item.direction !== "showcase") return 0;
  return item.cards.filter((card) => cardFlared(card.cardId)).length;
}

export function labFeedKeeps(item: FeedEntry, filter: LabFeedFilter): boolean {
  switch (filter) {
    case "all":
      return true;
    case "matches":
      if (item.kind === "hunt") return heldOnPost(item) > 0 || flaredOnPost(item) > 0;
      if (item.kind === "added") return (item.onYourListCount ?? 0) > 0;
      return item.kind === "nearbyMatch" || item.kind === "suggest";
    case "events":
      return item.kind === "upcoming" || item.kind === "eventUpdate" || (item.kind === "storePost" && Boolean(item.event));
    case "stores":
      return item.kind === "storePost" || item.kind === "nearbyStores" || item.kind === "board";
  }
}

export function LabFeedFilterRow({
  value,
  onChange,
}: {
  value: LabFeedFilter;
  onChange: (next: LabFeedFilter) => void;
}) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={{ gap: spacing(2) }}
    >
      {FILTERS.map((filter) => {
        const on = value === filter.key;
        return (
          <Tap
            key={filter.key}
            onPress={() => onChange(filter.key)}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            style={{
              height: 34,
              justifyContent: "center",
              paddingHorizontal: spacing(3.5),
              borderRadius: 999,
              borderWidth: 1,
              borderColor: on ? colors.textPrimary : colors.border,
              backgroundColor: on ? colors.textPrimary : "transparent",
            }}
          >
            <Text
              style={{
                color: on ? colors.canvas : colors.textSecondary,
                fontSize: 13,
                fontWeight: "700",
              }}
            >
              {filter.label}
            </Text>
          </Tap>
        );
      })}
    </ScrollView>
  );
}

/** The kind label over a post that is not a Flare; null for the rest. */
export function LabKindLabel({ item }: { item: FeedEntry }) {
  const kind =
    item.kind === "added"
      ? { icon: "albums-outline" as const, label: "Collection" }
      : item.kind === "storePost"
        ? { icon: "storefront-outline" as const, label: item.event ? "Store event" : "Store" }
        : item.kind === "eventUpdate"
          ? { icon: "calendar-outline" as const, label: "Event update" }
          : item.kind === "upcoming"
            ? { icon: "calendar-outline" as const, label: "Event" }
            : null;
  if (!kind) return null;
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: spacing(1) }}>
      <Ionicons name={kind.icon} size={12} color={colors.textMuted} />
      <Text style={{ color: colors.textMuted, fontSize: 11, fontWeight: "700", letterSpacing: 0.6 }}>
        {kind.label}
      </Text>
    </View>
  );
}

/**
 * The line under a Flare post you can answer. "Let Kaito know" opens
 * your conversation with them, a draft naming the cards (sent only when
 * you press Send there); "View matches" opens the post.
 */
export function LabPostMatch({ item }: { item: Hunt }) {
  useMyFlares();
  const navigation = useNavigation<NativeStackNavigationProp<StackParams>>();
  const [busy, setBusy] = useState(false);
  const held = heldOnPost(item);
  const flared = flaredOnPost(item);
  if (held === 0 && flared === 0) return null;
  const first = item.displayName.split(" ")[0];
  const line =
    held > 0
      ? `You have ${held} ${held === 1 ? "card" : "cards"} ${first} wants`
      : `${flared} ${flared === 1 ? "card matches" : "cards match"} your Flares`;

  const letKnow = async () => {
    if (busy) return;
    if (!(await storedAccessToken())) {
      navigation.navigate("SignIn");
      return;
    }
    setBusy(true);
    try {
      const result = await openDirectThread(item.playerId);
      if (result.threadId) {
        const names = item.cards
          .filter((card) => card.match && card.state !== "found")
          .map((card) => card.cardName)
          .join(", ");
        navigation.navigate("LocalThread", {
          threadId: result.threadId,
          draft: `Hi ${first}, I have your ${names}. Want to trade?`,
        });
      }
    } catch {
      /* The conversation did not open; the button stays for another tap. */
    } finally {
      setBusy(false);
    }
  };

  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: spacing(2),
        paddingHorizontal: spacing(1),
      }}
    >
      <Ionicons name="flame" size={14} color={colors.accent} />
      <Text numberOfLines={1} style={{ flex: 1, color: colors.textPrimary, fontSize: 13, fontWeight: "600" }}>
        {line}
      </Text>
      <Tap
        onPress={
          held > 0
            ? () => void letKnow()
            : () => navigation.navigate("FlarePost", { postId: item.postId })
        }
        accessibilityRole="button"
        hitSlop={8}
        style={{
          height: 32,
          justifyContent: "center",
          paddingHorizontal: spacing(3),
          borderRadius: 999,
          backgroundColor: colors.accentTint,
          opacity: busy ? 0.5 : 1,
        }}
      >
        <Text style={{ color: colors.accent, fontSize: 13, fontWeight: "800" }}>
          {held > 0 ? `Let ${first} know` : "View matches"}
        </Text>
      </Tap>
    </View>
  );
}
