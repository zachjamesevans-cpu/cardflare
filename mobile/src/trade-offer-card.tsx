import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import * as Haptics from "expo-haptics";
import { useState } from "react";
import { Ionicons } from "@expo/vector-icons";
import { ScrollView, Text, View } from "react-native";

import type { StackParams } from "../App";
import { answerTradeOffer, type TradeOfferCard as Card, type TradeOfferView } from "./api";
import { RemoteImage } from "./remote-image";
import { agreedLine } from "./offer-message";
import { colors, radius, spacing } from "./theme";
import {
  ACCEPT,
  CHANGE,
  DECLINE,
  OFFER_TITLE,
  offerStatusLine,
  PICK_BACK,
  YOU_GET,
  YOU_GIVE,
  WE_SWAPPED,
} from "./trade-offer-copy";
import { Tap } from "./ui";

/**
 * A trade offer in the chat, above the box you type in (2026-12-02):
 * what you get and what you give, whose move it is, and the move. The
 * website's trade-offer-card.tsx is the same card.
 */
export function TradeOfferCard({
  offer,
  onChanged,
  swapStarted = false,
  onSwapped,
}: {
  offer: TradeOfferView;
  onChanged: (next: TradeOfferView) => void;
  /** "We swapped" has been said since it was agreed: the line below
      the card carries it from there (trade-strip.tsx). */
  swapStarted?: boolean;
  /** "We swapped" on an agreed offer: the one claim for the swap. */
  onSwapped?: () => Promise<void>;
}) {
  const navigation = useNavigation<NativeStackNavigationProp<StackParams>>();
  const [busy, setBusy] = useState(false);
  const live = offer.status === "open" || offer.status === "countered";
  const firstPick = offer.youGet.length === 0 && offer.yourTurn;

  const [swapping, setSwapping] = useState(false);

  /* Declined, or agreed and the swap already said: the chat's lines and
     the line under it say the rest (2026-12-02). */
  if (offer.status === "declined" || (offer.status === "agreed" && swapStarted)) return null;

  /* Agreed: one row, the whole swap, and We swapped. */
  if (offer.status === "agreed") {
    return (
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: spacing(2),
          minHeight: 48,
          borderRadius: 999,
          borderWidth: 1,
          borderColor: colors.accent,
          backgroundColor: colors.elevated,
          paddingLeft: spacing(3.5),
          paddingRight: spacing(1.5),
          paddingVertical: spacing(1),
        }}
      >
        <Ionicons name="checkmark-circle" size={16} color={colors.success} />
        <Text numberOfLines={2} style={{ flex: 1, color: colors.textPrimary, fontSize: 13, fontWeight: "700" }}>
          {agreedLine(
            offer.youGet.map((card) => card.name),
            offer.youGive.map((card) => card.name),
          )}
        </Text>
        {onSwapped ? (
          <Tap
            disabled={swapping}
            onPress={async () => {
              setSwapping(true);
              void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
              try {
                await onSwapped();
              } finally {
                setSwapping(false);
              }
            }}
            accessibilityRole="button"
            style={{
              borderRadius: 999,
              backgroundColor: colors.accent,
              paddingHorizontal: spacing(3),
              paddingVertical: spacing(2),
            }}
          >
            <Text style={{ color: colors.accentContrast, fontSize: 13, fontWeight: "800" }}>
              {swapping ? "…" : WE_SWAPPED}
            </Text>
          </Tap>
        ) : null}
      </View>
    );
  }

  const answer = async (action: "accept" | "decline") => {
    if (busy) return;
    setBusy(true);
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    try {
      const result = await answerTradeOffer(offer.id, { action });
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      onChanged(result.offer);
    } finally {
      setBusy(false);
    }
  };

  return (
    <View
      style={{
        gap: spacing(2.5),
        borderRadius: radius.card,
        borderWidth: 1,
        borderColor: live && offer.yourTurn ? colors.accent : colors.border,
        /* The accent edge every offer in the chat wears (build 122), so
           this card and the offer cards above it read as one family. */
        borderLeftWidth: 3,
        borderLeftColor: colors.accent,
        backgroundColor: colors.surface,
        padding: spacing(3),
      }}
    >
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
        <Text style={{ color: colors.textPrimary, fontSize: 15, fontWeight: "800" }}>{OFFER_TITLE}</Text>
        <Text
          style={{
            color: live && offer.yourTurn ? colors.accent : colors.textMuted,
            fontSize: 13,
            fontWeight: "700",
          }}
        >
          {offerStatusLine(offer.status, offer.yourTurn, offer.them.displayName)}
        </Text>
      </View>

      <Side title={YOU_GET} cards={offer.youGet} />
      <Side title={YOU_GIVE} cards={offer.youGive} />

      {live && offer.yourTurn ? (
        <View style={{ flexDirection: "row", gap: spacing(2) }}>
          <Tap
            onPress={() => navigation.navigate("TradeOffer", { offerId: offer.id })}
            accessibilityRole="button"
            style={pill(true)}
          >
            <Text style={pillText(true)}>{firstPick ? PICK_BACK : CHANGE}</Text>
          </Tap>
          {!firstPick ? (
            <Tap onPress={() => void answer("accept")} disabled={busy} accessibilityRole="button" style={pill(false)}>
              <Text style={pillText(false)}>{ACCEPT}</Text>
            </Tap>
          ) : null}
          <Tap onPress={() => void answer("decline")} disabled={busy} accessibilityRole="button" style={pill(false)}>
            <Text style={pillText(false)}>{DECLINE}</Text>
          </Tap>
        </View>
      ) : live ? (
        <Tap onPress={() => navigation.navigate("TradeOffer", { offerId: offer.id })} accessibilityRole="button">
          <Text style={{ color: colors.textSecondary, fontSize: 13, fontWeight: "700" }}>See the binders ›</Text>
        </Tap>
      ) : null}
    </View>
  );
}

function Side({ title, cards }: { title: string; cards: Card[] }) {
  return (
    <View style={{ gap: spacing(1.5) }}>
      <Text style={{ color: colors.textMuted, fontSize: 12, fontWeight: "700" }}>
        {`${title}${cards.length ? ` · ${cards.length}` : ""}`}
      </Text>
      {cards.length === 0 ? (
        <Text style={{ color: colors.textMuted, fontSize: 13 }}>Nothing yet.</Text>
      ) : (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing(1.5) }}>
          {cards.map((card) => (
            <View key={card.entryId}>
              <RemoteImage
                uri={card.imageUrl}
                style={{ width: 44, height: 61, borderRadius: 3, backgroundColor: colors.surface }}
              />
              {card.quantity > 1 ? (
                <Text style={{ position: "absolute", right: 2, bottom: 2, color: colors.textPrimary, fontSize: 10, fontWeight: "800" }}>
                  {`×${card.quantity}`}
                </Text>
              ) : null}
            </View>
          ))}
        </ScrollView>
      )}
    </View>
  );
}

const pill = (primary: boolean) => ({
  flex: 1,
  alignItems: "center" as const,
  borderRadius: 999,
  borderWidth: 1,
  borderColor: primary ? colors.accent : colors.border,
  backgroundColor: primary ? colors.accent : "transparent",
  paddingVertical: spacing(2),
});

const pillText = (primary: boolean) => ({
  color: primary ? colors.accentContrast : colors.textPrimary,
  fontSize: 14,
  fontWeight: "800" as const,
});
