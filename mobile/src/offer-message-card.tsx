import { Ionicons } from "@expo/vector-icons";
import { Text, useWindowDimensions, View } from "react-native";

import { CardRail } from "./flare-deck-pager";
import {
  haveItAlso,
  OFFER_SIDE_EMPTY,
  OFFER_SIDES_DIVIDER,
  offerCardCount,
  offerSender,
  offerSides,
  tradedWith,
  type OfferMessageView,
} from "./offer-message";
import { colors, radius, spacing } from "./theme";
import {
  CONFIRM_TRADE,
  CONFIRM_TRADE_HINT,
  TRADE_AGREED,
  TRADE_CONFIRMED,
} from "./trade-offer-copy";
import { WE_TRADED } from "./thread-trade-copy";
import { AsyncButton, CardImage, type ZoomCard } from "./ui";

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
  trade,
  have,
  onOpenCard,
}: {
  view: OfferMessageView;
  cards: OfferMessageCardItem[];
  yours: boolean;
  theirName: string | null;
  /** The trade's state, on the newest trade offer: "Your move." */
  status?: { text: string; live: boolean } | null;
  /**
   * The agreed trade's one step (founder, 2026-12-03: "a confirm trade
   * button on the trade block. that way, if u exit out of this screen,
   * itll still be there"): Confirm trade until either side taps it,
   * then Traded. Drawn in place of the status pill.
   */
  trade?: { confirm: () => Promise<void>; meet?: string | null } | { done: true } | null;
  /**
   * A plain "I have it" once you have met: "We traded" hands its cards
   * over, then Traded. The title stays "I have it", nothing under it.
   */
  have?: { confirm: () => Promise<void> } | { done: true } | null;
  onOpenCard: (cardId: string) => void;
}) {
  const window = useWindowDimensions();
  const width = Math.min(300, Math.round(window.width * 0.74));
  /* "I have it" (2026-12-03): who has what, and the extras from the "+". */
  const haveCount = view.haveCount ?? cards.length;
  /*
   * "I have it" stands alone (founder, 2026-12-16): "it should just say
   * 'I have it' then delete the text below it". The old line, "Maya has
   * your Zoro", read as if the card were already yours. The pictures
   * and the count say which card.
   */
  const subtitle =
    view.kind === "have"
      ? null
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
  /* An agreed trade's card says so in its title (2026-12-03). */
  const title = trade ? TRADE_AGREED : view.title;
  const icon =
    trade || view.kind === "traded" || view.kind === "accepted"
      ? "checkmark-circle"
      : view.kind === "declined"
        ? "close-circle"
        : view.kind === "cards"
          ? "albums-outline"
          : "swap-horizontal";

  return (
    <View
      accessibilityLabel={[title, subtitle, offerCardCount(cards.length)].filter(Boolean).join(", ")}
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
            {title}
          </Text>
          {subtitle ? (
            <Text numberOfLines={2} style={{ color: colors.textMuted, fontSize: 12 }}>
              {subtitle}
            </Text>
          ) : null}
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
        {trade && "confirm" in trade ? (
          /* The agreed trade's button, the card's last word: a line
             saying what it does, then the one accent button. */
          <View
            style={{
              gap: spacing(2),
              marginTop: spacing(0.5),
              paddingTop: spacing(2.5),
              borderTopWidth: 1,
              borderTopColor: colors.border,
            }}
          >
            <View style={{ flexDirection: "row", alignItems: "center", gap: spacing(1.5) }}>
              <Ionicons name="people-outline" size={16} color={colors.accent} />
              <Text style={{ flex: 1, color: colors.textSecondary, fontSize: 13, lineHeight: 18 }}>
                {CONFIRM_TRADE_HINT}
              </Text>
            </View>
            {trade.meet ? (
              <View style={{ flexDirection: "row", alignItems: "center", gap: spacing(1.5) }}>
                <Ionicons name="location-outline" size={16} color={colors.accent} />
                <Text style={{ flex: 1, color: colors.textSecondary, fontSize: 13, lineHeight: 18 }}>
                  {trade.meet}
                </Text>
              </View>
            ) : null}
            <AsyncButton label={CONFIRM_TRADE} pendingLabel="Confirming…" onPress={trade.confirm} />
          </View>
        ) : have && "confirm" in have ? (
          <AsyncButton label={WE_TRADED} pendingLabel="Confirming…" onPress={have.confirm} />
        ) : (trade && "done" in trade) || have ? (
          <View
            accessibilityLabel={TRADE_CONFIRMED}
            style={{
              alignSelf: "flex-start",
              flexDirection: "row",
              alignItems: "center",
              gap: spacing(1),
              borderRadius: 999,
              backgroundColor: colors.accentTint,
              paddingHorizontal: spacing(2.5),
              paddingVertical: 4,
            }}
          >
            <Ionicons name="checkmark-circle" size={14} color={colors.accent} />
            <Text style={{ color: colors.accent, fontSize: 12, fontWeight: "800" }}>
              {TRADE_CONFIRMED}
            </Text>
          </View>
        ) : status ? (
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
