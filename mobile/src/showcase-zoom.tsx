import { useEffect, useRef, useState } from "react";
import {
  Animated,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type ScrollViewProps,
} from "react-native";

import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";

import { CosmeticCard } from "./cosmetic-card";
import { EDGE_RADIUS } from "./cosmetic-border";
import { RemoteImage } from "./remote-image";
import { SHOWCASE_WORDS } from "./showcase-dress";
import { TiltCard, useTiltSource } from "./tilt";

import { colors, radius, spacing } from "./theme";

/** What the zoom shows: a showcase entry and the dressing it wears. */
export type ZoomedCard = {
  /** The entry, so a shelf can say which of its cards was tapped. */
  id?: string;
  /** The catalogue border worn on the owner's cards, when one is. */
  border?: string | null;
  /** The catalogue holo pattern worn across the owner's cards. */
  pattern?: string | null;
  /** The catalogue card animation worn across the owner's cards. */
  animation?: string | null;
  name: string;
  number?: string;
  imageUrl: string | null;
  frame: string | null;
  holo: string | null;
  effect: string | null;
  /** The owner's caption, under the card. */
  note?: string | null;
};

/* The same pager geometry the Feed's card zoom uses (ui.tsx), so the
   showcase swipes exactly the way a Flare rail does: the neighbours
   peek at both edges and momentum lands on a card. */
const PEEK_WIDTH = 26;
const PEEK_GAP = 8;
const IMMEDIATE_TOUCHES = {
  delaysContentTouches: false,
} as unknown as ScrollViewProps;

/**
 * A showcase card, full screen — the same tap-to-open, tap-anywhere-
 * to-close contract as every other card viewer in the product. The
 * card keeps its dressing at size: foil, frame and effect all render
 * through the same CosmeticCard the thumbnail used, so what zooms is
 * exactly what was tapped.
 *
 * With the whole shelf handed over it is a pager: the founder's ask,
 * "swipe horizontally through showcase cards the same way Flare cards
 * can be swiped in the main feed". The name and the note follow the
 * card that landed.
 */
export function ShowcaseZoom({
  card,
  cards,
  onClose,
  onEdit,
}: {
  /** Null when closed. */
  card: ZoomedCard | null;
  /** The rest of the shelf, for paging. One card is no shelf. */
  cards?: ZoomedCard[];
  onClose: () => void;
  /**
   * Your own showcase: a small Edit under the card opens its Dress
   * view. The founder (2026-12-11): a tap should show the card "in a
   * normal view, with a small edit button so you can get a better view
   * of what ppl see on ur profile and how they see it."
   */
  onEdit?: (card: ZoomedCard) => void;
}) {
  return (
    <Modal
      visible={card !== null}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      {card ? (
        <ZoomBody card={card} cards={cards} onClose={onClose} onEdit={onEdit} />
      ) : (
        <View style={{ flex: 1, backgroundColor: colors.scrim }} />
      )}
    </Modal>
  );
}

/** Room above and below the rail, so a tilted card's corners show. */
const TILT_ROOM = 14;

/**
 * The open viewer. Its own component so the gyro (useTiltSource) only
 * runs while a card is open, never behind a profile.
 */
function ZoomBody({
  card,
  cards,
  onClose,
  onEdit,
}: {
  card: ZoomedCard;
  cards?: ZoomedCard[];
  onClose: () => void;
  onEdit?: (card: ZoomedCard) => void;
}) {
  const window = useWindowDimensions();
  const tilt = useTiltSource();
  const large = Math.min(window.width - spacing(12), 340);

  const shelf = cards && cards.length > 1 ? cards : null;
  const opened = shelf
    ? Math.max(
          0,
        shelf.findIndex((c) => c.id === card.id),
      )
    : 0;
  const [at, setAt] = useState(opened);
  useEffect(() => {
    setAt(opened);
  }, [card, opened]);

  /* Did this gesture scroll the rail? A press that arrives with this
     still false was a tap, and a tap on the card closes. */
  const scrolled = useRef(false);

  const shown = shelf ? (shelf[at] ?? shelf[0]) : card;
  const hero = shelf ? large - 2 * (PEEK_WIDTH + PEEK_GAP) : large;
  const page = hero + PEEK_GAP;
  const sidePad = (large - hero) / 2;
  const cardHeight = Math.round((hero * 84) / 60);

  /* The card with the light on it leans; its neighbours lie flat. */
  const dressed = (entry: ZoomedCard, lit: boolean) => (
    <TiltCard
      source={lit ? tilt : null}
      width={hero}
      height={cardHeight}
      radius={entry.border ? EDGE_RADIUS : 6}
      holo={Boolean(entry.pattern ?? entry.holo)}
    >
      <CosmeticCard
        imageUrl={entry.imageUrl}
        width={hero}
        frame={entry.frame}
        holo={entry.holo}
        effect={entry.effect}
        border={entry.border ?? null}
        pattern={entry.pattern ?? null}
        animation={entry.animation ?? null}
      />
    </TiltCard>
  );

  /* A finger that tilted the card is not a tap on it. */
  const tapped = () => {
    if (scrolled.current || tilt.dragged()) return;
    onClose();
  };

  return (
    <>
      <View style={{ flex: 1, backgroundColor: colors.scrim }}>
        {/* The closer sits behind rather than wrapping: a Pressable
            around the rail would claim the pan and the cards would not
            move. */}
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        <View
          pointerEvents="box-none"
          style={{
            flex: 1,
            alignItems: "center",
            justifyContent: "center",
            gap: spacing(3),
            padding: spacing(4),
          }}
        >
          {shown && (
            <>
              {shelf ? (
                <View style={{ width: large, height: cardHeight + TILT_ROOM * 2 }}>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    {...IMMEDIATE_TOUCHES}
                    onScrollBeginDrag={() => {
                      scrolled.current = true;
                    }}
                    onScrollEndDrag={() => {
                      setTimeout(() => {
                        scrolled.current = false;
                      }, 80);
                    }}
                    snapToInterval={page}
                    snapToAlignment="start"
                    decelerationRate="fast"
                    disableIntervalMomentum
                    contentOffset={{ x: opened * page, y: 0 }}
                    style={{ flex: 1 }}
                    contentContainerStyle={{
                      paddingHorizontal: sidePad,
                      paddingVertical: TILT_ROOM,
                      gap: PEEK_GAP,
                      alignItems: "center",
                    }}
                    onMomentumScrollEnd={(event) => {
                      const landed = Math.round(
                        event.nativeEvent.contentOffset.x / page,
                      );
                      if (landed >= 0 && landed < shelf.length) setAt(landed);
                      scrolled.current = false;
                    }}
                  >
                    {shelf.map((entry, index) => (
                      <Pressable
                        key={entry.id ?? index}
                        accessibilityRole="button"
                        accessibilityLabel={`${entry.name}. Close`}
                        onPress={tapped}
                      >
                        {dressed(entry, index === at)}
                      </Pressable>
                    ))}
                  </ScrollView>
                </View>
              ) : (
                <Pressable
                  onPress={tapped}
                  accessibilityRole="button"
                  accessibilityLabel={`${shown.name}. Close`}
                  style={{ paddingVertical: TILT_ROOM }}
                >
                  {dressed(shown, true)}
                </Pressable>
              )}
              <Pressable
                onPress={onClose}
                style={{ alignItems: "center", gap: spacing(1) }}
              >
                <Text
                  style={{ color: colors.textPrimary, fontSize: 15, fontWeight: "600" }}
                >
                  {shown.name}
                </Text>
                {shown.number ? (
                  <Text style={{ color: colors.textMuted, fontSize: 12 }}>
                    {shown.number}
                  </Text>
                ) : null}
                {/* The note travels with the card: the tile has no room
                    for it, so under the big card is where it gets read. */}
                {shown.note ? (
                  <Text
                    style={{
                      color: colors.textSecondary,
                      fontSize: 14,
                      fontStyle: "italic",
                      textAlign: "center",
                      maxWidth: large,
                      paddingHorizontal: spacing(2),
                      paddingTop: spacing(1),
                      borderRadius: radius.control,
                    }}
                  >
                    {shown.note}
                  </Text>
                ) : null}
                <Text
                  style={{
                    color: colors.textMuted,
                    fontSize: 12,
                    paddingTop: spacing(1),
                  }}
                >
                  Tap anywhere to close
                </Text>
              </Pressable>
              {onEdit ? (
                <Pressable
                  onPress={() => onEdit(shown)}
                  accessibilityRole="button"
                  accessibilityLabel={`${SHOWCASE_WORDS.edit} ${shown.name}`}
                  hitSlop={8}
                  style={({ pressed }) => ({
                    flexDirection: "row",
                    alignItems: "center",
                    gap: spacing(1),
                    paddingHorizontal: spacing(3),
                    paddingVertical: spacing(1.5),
                    borderRadius: 999,
                    backgroundColor: pressed ? colors.elevated : colors.surface,
                    borderWidth: 1,
                    borderColor: colors.borderStrong,
                  })}
                >
                  <Ionicons name="color-palette-outline" size={15} color={colors.textPrimary} />
                  <Text
                    style={{ color: colors.textPrimary, fontSize: 13, fontWeight: "700" }}
                  >
                    {SHOWCASE_WORDS.edit}
                  </Text>
                </Pressable>
              ) : null}
            </>
          )}
        </View>
      </View>
    </>
  );
}

/**
 * The cover banner a profile block wears, or the quiet default. Shared
 * by the full profile and the popup so "has no cover yet" looks the
 * same everywhere: the plain elevated block, never a broken image.
 */
export function CoverBanner({
  coverUrl,
  height,
  blur = 0,
  fade = false,
  corner = 16,
  pull,
}: {
  coverUrl: string | null;
  height: number;
  blur?: number;
  /**
   * The top corners' rounding. A card's cover follows the card's
   * corners; the profile's runs edge to edge and has none.
   */
  corner?: number;
  /**
   * Dissolve into the card instead of stopping at an edge.
   *
   * The founder's redesign, with a mockup: the art carries down past
   * the name and the badge and fades out, rather than ending at a hard
   * seam across the picture's middle. The web does this with a
   * gradient over the lower two thirds; this is the same shape in
   * Skia-free React Native, so the two platforms match.
   */
  fade?: boolean;
  /**
   * The scroll view's vertical offset, for a cover that stretches when
   * the page is pulled down past its top.
   *
   * The founder, on the profile: "when you scroll all the way up (like
   * you're pulling down from top of screen) you still see behind the
   * profile". iOS bounces every scroll view, so the pull opened a blank
   * strip above the cover. With this the cover grows into that strip
   * instead, Twitter- and Spotify-style: its bottom edge stays put and
   * its top stays pinned to the top of the scroll view, the photo
   * zooming to fill. Scaling about the centre grows it half up and
   * half down, so moving it up by half the pull lands the top exactly
   * where the scroll view's top is. Nothing happens scrolling the
   * other way. The holder must not clip, or the stretch is cut off.
   */
  pull?: Animated.Value;
}) {
  const stretch = pull
    ? [
        {
          translateY: pull.interpolate({
            inputRange: [-height, 0],
            outputRange: [-height / 2, 0],
            extrapolateLeft: "extend",
            extrapolateRight: "clamp",
          }),
        },
        {
          scale: pull.interpolate({
            inputRange: [-height, 0],
            outputRange: [2, 1],
            extrapolateLeft: "extend",
            extrapolateRight: "clamp",
          }),
        },
      ]
    : [];
  return (
    <Animated.View
      style={{
        position: "absolute",
        top: 0,
        left: 0,
        right: 0,
        height,
        borderTopLeftRadius: corner,
        borderTopRightRadius: corner,
        overflow: "hidden",
        backgroundColor: colors.elevated,
        transform: stretch,
      }}
      pointerEvents="none"
    >
      {coverUrl ? (
        <RemoteImage
          uri={coverUrl}
          blurRadius={blur}
          style={{ width: "100%", height: "100%" }}
          /* Top-anchored, so a face or a logo in the upper half of
             somebody's banner survives the crop. */
          contentPosition="top"
        />
      ) : null}
      {/* A quiet darkening so light covers never wash out the text. */}
      <View
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          backgroundColor: "rgba(0,0,0,0.25)",
        }}
      />
      {fade ? (
        /*
         * Ends on the card's own colour, not on transparent: a fade
         * that finishes anywhere else stops in a visible band instead
         * of dissolving.
         */
        <LinearGradient
          colors={["transparent", `${colors.surface}CC`, colors.surface]}
          locations={[0, 0.55, 1]}
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            bottom: 0,
            height: Math.round(height * 0.66),
          }}
        />
      ) : null}
    </Animated.View>
  );
}
