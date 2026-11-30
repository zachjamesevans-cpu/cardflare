import { Text, View, useWindowDimensions } from "react-native";

import { lookingForLine, PICKUP_SHOWN } from "./pickup-copy";
import { PostSocialRow } from "./post-social";
import { colors, gutter, radius, spacing } from "./theme";
import { CardImage } from "./ui";

/**
 * A pickup's cards and its hearts and thread: the app's half of the
 * website's pickup card (src/components/feed/feed-items.tsx). The
 * founder (2026-11-29): friends' pickups you can comment on, "omg he
 * finally got it". One card is drawn large; more go in rows of three,
 * the rest counted on a "+N" tile. The person and the binder line are
 * the Feed's own FeedPerson above this.
 */
export function PickupCards({
  cards,
  total,
  onYourListCount,
  social,
}: {
  cards: {
    cardId: string;
    cardName: string;
    cardNumber: string;
    imageUrl: string | null;
    onYourList: boolean;
  }[];
  total: number;
  onYourListCount: number;
  /** Absent before the server keeps pickups: no thread to open. */
  social: {
    likes: number;
    liked: boolean;
    comments: number;
    onLike: (liked: boolean) => Promise<unknown>;
    onOpenThread: () => void;
  } | null;
}) {
  const { width: screen } = useWindowDimensions();
  const shown = cards.slice(0, PICKUP_SHOWN);
  const more = total - shown.length;
  const single = total === 1 && shown.length === 1;
  /* The card's inner width, three across with two gaps. */
  const inner = screen - gutter * 2 - spacing(4) * 2;
  const tile = Math.floor((inner - spacing(2) * 2) / 3);

  return (
    <View style={{ gap: spacing(3) }}>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing(2) }}>
        {shown.map((card) => (
          <CardImage
            key={card.cardId}
            imageUrl={card.imageUrl}
            width={single ? Math.min(180, inner) : tile}
            name={card.cardName}
            cardNumber={card.cardNumber}
            /* Ringed only when it is on YOUR list, same as the web. */
            youHave={card.onYourList ? { kind: "exact", count: 0 } : null}
          />
        ))}
        {more > 0 ? (
          <View
            style={{
              width: tile,
              aspectRatio: 63 / 88,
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
          </View>
        ) : null}
      </View>

      {onYourListCount > 0 ? (
        <Text style={{ color: colors.accent, fontWeight: "700" }}>
          {lookingForLine(onYourListCount)}
        </Text>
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
