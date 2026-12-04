import { Ionicons } from "@expo/vector-icons";
import { Text, useWindowDimensions, View } from "react-native";

import { CardRail } from "./flare-deck-pager";
import {
  haveItAlso,
  haveItSubtitle,
  OFFER_SIDE_EMPTY,
  OFFER_SIDES_DIVIDER,
  offerCardCount,
  offerSender,
  offerSides,
  tradedWith,
  type OfferMessageView,
} from "./offer-message";
import { colors, radius, spacing } from "./theme";
import { CardImage, type ZoomCard } from "./ui";

/** A card the message carries, as the thread reads it. */
export interface OfferMessageCardItem {
  cardId: string;
  name: string;
  number: string;
  imageUrl: string | null;
}

/** The thumbnails' width: compact, so four sit across the card. */
const THUMB = 60;

/**
 * AN OFFER IN THE CHAT, AS ONE CARD (founder, build 122).
 *
 * It was every card its own bubble, stacked, then the words in a third:
 * "garbage". Now it is one object that reads as official: a header
 * with the accent edge, what it is ("Offer", "Trade offer", "Traded")
 * and who sent it, the cards as the Feed's row of compact thumbnails,
 * the server's line naming them, and what the sender wrote. The
 * website's offer-message-card.tsx is the same card.
 *
 * A tap on a card still opens the card's page, as the bubble did; a
 * hold opens the full view and swipes along the offer's cards.
 */
export function OfferMessageCard({
  view,
  cards,
  yours,
  theirName,
  status,
  onOpenCard,
}: {
  view: OfferMessageView;
  cards: OfferMessageCardItem[];
  yours: boolean;
  theirName: string | null;
  /** The trade's state, on the newest trade offer: "Your move." */
  status?: { text: string; live: boolean } | null;
  onOpenCard: (cardId: string) => void;
}) {
  const window = useWindowDimensions();
  const width = Math.min(300, Math.round(window.width * 0.74));
  /* "I have it" (2026-12-03): who has what, and the extras from the "+". */
  const haveCount = view.haveCount ?? cards.length;
  const subtitle =
    view.kind === "have"
      ? haveItSubtitle(
          yours,
          theirName,
          cards.slice(0, haveCount).map((card) => card.name),
        )
      : view.kind === "traded"
        ? tradedWith(theirName)
        : offerSender(yours, theirName);
  const also =
    view.kind === "have"
      ? haveItAlso(
          yours,
          cards.slice(haveCount).map((card) => card.name),
        )
      : null;
  const quiet = view.kind === "declined";
  const edge = quiet ? colors.borderStrong : colors.accent;
  const shelf: ZoomCard[] = cards.map((card) => ({
    imageUrl: card.imageUrl,
    name: card.name,
    cardNumber: card.number,
  }));
  const icon =
    view.kind === "traded" || view.kind === "accepted"
      ? "checkmark-circle"
      : view.kind === "declined"
        ? "close-circle"
        : view.kind === "cards"
          ? "albums-outline"
          : "swap-horizontal";

  return (
    <View
      accessibilityLabel={`${view.title}, ${subtitle}, ${offerCardCount(cards.length)}`}
      style={{
        width,
        borderRadius: radius.card,
        borderWidth: 1,
        borderColor: colors.border,
        borderLeftWidth: 3,
        borderLeftColor: edge,
        backgroundColor: colors.surface,
        overflow: "hidden",
      }}
    >
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: spacing(2),
          paddingHorizontal: spacing(3),
          paddingTop: spacing(2.5),
          paddingBottom: spacing(1),
        }}
      >
        <View
          style={{
            width: 28,
            height: 28,
            borderRadius: 14,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: quiet ? colors.elevated : colors.accentTint,
          }}
        >
          <Ionicons name={icon} size={16} color={quiet ? colors.textMuted : colors.accent} />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text
            numberOfLines={1}
            style={{ color: colors.textPrimary, fontSize: 15, fontWeight: "800" }}
          >
            {view.title}
          </Text>
          <Text numberOfLines={2} style={{ color: colors.textMuted, fontSize: 12 }}>
            {subtitle}
          </Text>
        </View>
        <Text style={{ color: colors.textSecondary, fontSize: 12, fontWeight: "700" }}>
          {offerCardCount(cards.length)}
        </Text>
      </View>

      {view.giveCount !== undefined ? (
        /* TWO SIDES (2026-12-03): "Jordan gives" over "You give", each
           its own row of thumbnails, the ⇄ between them. Them on top,
           you below, whoever sent it; a receipt says "gave". */
        <View style={{ gap: spacing(1) }}>
          {offerSides(
            cards,
            view.giveCount,
            yours,
            theirName,
            view.kind === "traded",
          ).map((side, sideIndex) => (
            <View key={side.label} style={{ gap: spacing(1) }}>
              {sideIndex === 1 ? (
                <View
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: spacing(2),
                    paddingHorizontal: spacing(3),
                  }}
                >
                  <View style={{ flex: 1, height: 1, backgroundColor: colors.border }} />
                  <Text style={{ color: colors.accent, fontSize: 14, fontWeight: "800" }}>
                    {OFFER_SIDES_DIVIDER}
                  </Text>
                  <View style={{ flex: 1, height: 1, backgroundColor: colors.border }} />
                </View>
              ) : null}
              <Text
                style={{
                  color: colors.textSecondary,
                  fontSize: 12,
                  fontWeight: "700",
                  paddingHorizontal: spacing(3),
                }}
              >
                {side.label}
              </Text>
              {side.cards.length > 0 ? (
                <CardRail inset={spacing(3)} gap={spacing(1.5)}>
                  {side.cards.map((card, index) => {
                    const position = side.start + index;
                    return (
                      <CardImage
                        key={`${card.cardId}-${position}`}
                        imageUrl={card.imageUrl}
                        width={THUMB}
                        name={card.name}
                        cardNumber={card.number}
                        siblings={shelf}
                        position={position}
                        onTap={() => onOpenCard(card.cardId)}
                      />
                    );
                  })}
                </CardRail>
              ) : (
                <Text
                  style={{
                    color: colors.textMuted,
                    fontSize: 13,
                    paddingHorizontal: spacing(3),
                    paddingBottom: spacing(1),
                  }}
                >
                  {OFFER_SIDE_EMPTY}
                </Text>
              )}
            </View>
          ))}
        </View>
      ) : (
        <CardRail inset={spacing(3)} gap={spacing(1.5)}>
          {cards.map((card, index) => (
            <CardImage
              key={`${card.cardId}-${index}`}
              imageUrl={card.imageUrl}
              width={THUMB}
              name={card.name}
              cardNumber={card.number}
              siblings={shelf}
              position={index}
              onTap={() => onOpenCard(card.cardId)}
            />
          ))}
        </CardRail>
      )}

      <View
        style={{
          paddingHorizontal: spacing(3),
          paddingBottom: spacing(3),
          gap: spacing(1.5),
        }}
      >
        {view.summary ? (
          <Text style={{ color: colors.textSecondary, fontSize: 13, lineHeight: 18 }}>
            {view.summary}
          </Text>
        ) : null}
        {also ? (
          <Text style={{ color: colors.textSecondary, fontSize: 13, lineHeight: 18 }}>
            {also}
          </Text>
        ) : null}
        {view.note ? (
          <View
            style={{
              borderTopWidth: 1,
              borderTopColor: colors.border,
              paddingTop: spacing(2),
            }}
          >
            <Text style={{ color: colors.textPrimary, fontSize: 15, lineHeight: 20 }}>
              {view.note}
            </Text>
          </View>
        ) : null}
        {status ? (
          <View
            style={{
              alignSelf: "flex-start",
              borderRadius: 999,
              borderWidth: 1,
              borderColor: status.live ? colors.accent : colors.border,
              paddingHorizontal: spacing(2.5),
              paddingVertical: 3,
            }}
          >
            <Text
              style={{
                color: status.live ? colors.accent : colors.textSecondary,
                fontSize: 12,
                fontWeight: "700",
              }}
            >
              {status.text}
            </Text>
          </View>
        ) : null}
      </View>
    </View>
  );
}
