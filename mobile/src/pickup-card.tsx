import { Ionicons } from "@expo/vector-icons";
import { ScrollView, Text, View } from "react-native";

import { BinderCover } from "./binder-cover";
import { isBinderCover } from "./binder-covers";
import { tileWidth } from "./card-rail";
import { binderPhrase, lookingForLine, OPEN_BINDER, pickupLead } from "./pickup-copy";
import { PostSocialRow } from "./post-social";
import { colors, radius, spacing } from "./theme";
import { CardImage, Tap, type ZoomCard } from "./ui";

/**
 * A pickup: a friend's new cards in one binder, the app's half of the
 * website's pickup card (src/components/feed/feed-items.tsx). The
 * founder (2026-11-29): "the binder they're adding to should be something
 * clickable, and it should be obvious that it's clickable. maybe, the
 * first thing in the carousel is the binder itself, same size as cards
 * are in the normal feed." So the row is the Feed's own card row, led by
 * the binder's cover, and the binder's name in the line above is a link.
 */

type PickupCard = {
  cardId: string;
  cardName: string;
  cardNumber: string;
  imageUrl: string | null;
  onYourList: boolean;
};

/** "added 4 cards to their PC binder ›", the binder's name a link. */
export function PickupLine({
  total,
  binderName,
  onOpenBinder,
}: {
  total: number;
  binderName: string | null | undefined;
  onOpenBinder: (() => void) | null;
}) {
  return (
    <Text style={{ color: colors.textSecondary, fontSize: 13 }}>
      {`${pickupLead(total)} `}
      <Text
        onPress={onOpenBinder ?? undefined}
        accessibilityRole={onOpenBinder ? "link" : undefined}
        style={{ color: onOpenBinder ? colors.accent : colors.textSecondary, fontWeight: "700" }}
      >
        {onOpenBinder ? `${binderPhrase(binderName)} ›` : binderPhrase(binderName)}
      </Text>
    </Text>
  );
}

export function PickupCards({
  cards,
  total,
  onYourListCount,
  binderName,
  binderCover,
  onOpenBinder,
  social,
}: {
  cards: PickupCard[];
  total: number;
  onYourListCount: number;
  binderName?: string | null;
  binderCover?: string | null;
  /** Null when there is no binder to open (an older server). */
  onOpenBinder?: (() => void) | null;
  /** Absent before the server keeps pickups: no thread to open. */
  social: {
    likes: number;
    liked: boolean;
    comments: number;
    onLike: (liked: boolean) => Promise<unknown>;
    onOpenThread: () => void;
  } | null;
}) {
  /* The Feed's own sizes: one card large, a row of them smaller. The
     binder stands as tall as the cards beside it. */
  const width = tileWidth(cards.length);
  const height = Math.round((width * 88) / 63);
  const more = total - cards.length;
  const shelf: ZoomCard[] = cards.map((card) => ({
    imageUrl: card.imageUrl,
    name: card.cardName,
    cardNumber: card.cardNumber,
    youHave: card.onYourList ? { kind: "exact", count: 0 } : null,
  }));

  return (
    <View style={{ gap: spacing(3) }}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: spacing(2), paddingVertical: 4 }}
      >
        {onOpenBinder ? (
          <Tap
            onPress={onOpenBinder}
            accessibilityLabel={`Open ${binderPhrase(binderName)}`}
            style={{ width, height }}
          >
            <BinderCover
              cover={isBinderCover(binderCover) ? binderCover : "charcoal"}
              label={binderName ?? null}
              box={{ width, height }}
            />
            {/* The door, so the cover reads as a thing to tap. */}
            <View
              pointerEvents="none"
              style={{
                /* Mid-cover: the binder's name is embossed at its foot. */
                position: "absolute",
                left: 0,
                right: 0,
                top: 0,
                bottom: 0,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 2,
                  borderRadius: 999,
                  backgroundColor: colors.accent,
                  paddingHorizontal: spacing(2.5),
                  paddingVertical: spacing(1),
                }}
              >
                <Text style={{ color: colors.accentContrast, fontSize: 12, fontWeight: "800" }}>
                  {OPEN_BINDER}
                </Text>
                <Ionicons name="chevron-forward" size={12} color={colors.accentContrast} />
              </View>
            </View>
          </Tap>
        ) : null}
        {cards.map((card, index) => (
          <CardImage
            key={card.cardId}
            imageUrl={card.imageUrl}
            width={width}
            name={card.cardName}
            cardNumber={card.cardNumber}
            /* Ringed only when it is on YOUR list, same as the web. */
            youHave={card.onYourList ? { kind: "exact", count: 0 } : null}
            siblings={shelf}
            position={index}
          />
        ))}
        {more > 0 ? (
          <Tap
            onPress={onOpenBinder ?? undefined}
            disabled={!onOpenBinder}
            accessibilityLabel={`${more} more in ${binderPhrase(binderName)}`}
            style={{
              width,
              height,
              borderRadius: radius.control,
              borderWidth: 1,
              borderColor: colors.border,
              backgroundColor: colors.elevated,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Text style={{ color: colors.textPrimary, fontSize: 18, fontWeight: "800" }}>
              {`+${more}`}
            </Text>
          </Tap>
        ) : null}
      </ScrollView>

      {/* Only ever on a binder up for trade (the server's rule), and a
          door: the binder, where the card wears ON YOUR HUNT. */}
      {onYourListCount > 0 ? (
        <Tap
          onPress={onOpenBinder ?? undefined}
          disabled={!onOpenBinder}
          accessibilityRole={onOpenBinder ? "link" : "text"}
          style={{ alignSelf: "flex-start" }}
        >
          <Text style={{ color: colors.accent, fontWeight: "700" }}>
            {onOpenBinder
              ? `${lookingForLine(onYourListCount)} ›`
              : lookingForLine(onYourListCount)}
          </Text>
        </Tap>
      ) : null}

      {social ? (
        <PostSocialRow
          likes={social.likes}
          liked={social.liked}
          comments={social.comments}
          onLike={social.onLike}
          onOpenThread={social.onOpenThread}
        />
      ) : null}
    </View>
  );
}
