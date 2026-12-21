import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import * as Haptics from "expo-haptics";
import { useState } from "react";
import { ScrollView, Text, View } from "react-native";

import type { StackParams } from "../App";
import {
  answerTradeOffer,
  ApiError,
  type TradeOfferCard as Card,
  type TradeOfferView,
  withdrawTradeOffer,
} from "./api";
import { RemoteImage } from "./remote-image";
import { colors, radius, spacing } from "./theme";
import {
  ACCEPT,
  CHANGE,
  DECLINE,
  OFFER_TITLE,
  offerProblem,
  offerStatusLine,
  PICK_BACK,
  WITHDRAW,
  YOU_GET,
  YOU_GIVE,
} from "./trade-offer-copy";
import { ErrorLine, Tap } from "./ui";

/**
 * A trade offer in the chat, above the box you type in (2026-12-02):
 * what you get and what you give, whose move it is, and the move. The
 * website's trade-offer-card.tsx is the same card.
 */
export function TradeOfferCard({
  offer,
  onChanged,
}: {
  offer: TradeOfferView;
  onChanged: (next: TradeOfferView) => void;
}) {
  const navigation = useNavigation<NativeStackNavigationProp<StackParams>>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const live = offer.status === "open" || offer.status === "countered";
  const firstPick = offer.youGet.length === 0 && offer.yourTurn;

  /* Declined, or agreed: the trade card in the chat carries it from
     there, Confirm trade and all (founder, 2026-12-03), so it stays put
     when you leave and come back. */
  if (offer.status === "declined" || offer.status === "agreed") return null;

  const answer = async (action: "accept" | "decline" | "withdraw") => {
    if (busy) return;
    setBusy(true);
    setError(null);
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    try {
      const result =
        action === "withdraw"
          ? await withdrawTradeOffer(offer.id)
          : await answerTradeOffer(offer.id, { action });
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      if (result.offer) onChanged(result.offer);
    } catch (caught) {
      /* The card stays as it was, and says why under itself. */
      setError(offerProblem(caught instanceof ApiError ? caught.code : null));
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
          {offerStatusLine(offer.status, offer.yourTurn, offer.them.displayName, offer.withdrawnBy)}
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
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing(2) }}>
          <Tap onPress={() => navigation.navigate("TradeOffer", { offerId: offer.id })} accessibilityRole="button">
            <Text style={{ color: colors.textSecondary, fontSize: 13, fontWeight: "700" }}>See the binders ›</Text>
          </Tap>
          <Tap
            onPress={() => void answer("withdraw")}
            disabled={busy}
            accessibilityRole="button"
            style={{ ...pill(false), flex: 0, paddingHorizontal: spacing(4) }}
          >
            <Text style={pillText(false)}>{WITHDRAW}</Text>
          </Tap>
        </View>
      ) : null}
      <ErrorLine message={error} />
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
