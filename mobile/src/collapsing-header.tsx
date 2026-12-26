import { BlurView } from "expo-blur";
import type { ReactNode } from "react";
import { Image, View, type ViewStyle } from "react-native";
import Animated, {
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { GLASS_AVAILABLE, GlassSurface } from "./glass";
import { HeaderButton } from "./header";
import { dockCompact } from "./dock";
import { HEADER } from "./header-metrics";
import { useSpotlightTarget } from "./spotlight";
import { BRAND, colors, FEED_LOOK } from "./theme";

/**
 * The name is the founder's ARTWORK, not text in a font. He supplied
 * the drawn wordmark after three rounds of font-matching and said
 * "Just put this everywhere" (2026-08-25); the file is the same
 * cut-out derivative the website draws, generated from the master by
 * `npm run brand:assets`. The image carries its own glow padding -
 * roughly a sixth of its height above and below the lettering - so it
 * renders taller than the letters look; 24 points puts the lettering
 * where the old 20-point text sat.
 */
/* "soft": the founder's flat "cardflare" wordmark (2026-10-11, "make
   this a png and make it the new header on the feed"), cut off its
   ground in the accent, no glow; it took the place of the CF mark the
   header wore before. "lime": the glowing wordmark. See BRAND in
   theme.ts. The cut-out is cropped close, so its height is the
   letters' own; 20 sits it level with the + and the bell. */
const wordmark =
  BRAND === "soft"
    ? require("../assets/wordmark-soft.png")
    : require("../assets/wordmark.png");
const WORDMARK_HEIGHT = BRAND === "soft" ? 20 : 24;
const WORDMARK_SOURCE = Image.resolveAssetSource(wordmark);
const WORDMARK_ASPECT = WORDMARK_SOURCE.width / WORDMARK_SOURCE.height;

/**
 * A header that gets out of the way, the way Instagram's does.
 *
 * The founder: "the 'card flare' text at top doesn't need to be glued
 * to the top ... the goal is to have maximized viewing space, when
 * there's no need to have the header always showing."
 *
 * Four behaviours, and the third is the one people actually notice:
 *
 * 1. IT OVERLAYS, it does not sit above. The list runs underneath a
 *    translucent blur, so the pixels behind the bar are content rather
 *    than a strip of empty chrome. That is where the space comes from.
 * 2. Scrolling DOWN pushes it off the top, a pixel of header per pixel
 *    of scroll, so it leaves at the speed the thumb asks for.
 * 3. Scrolling UP brings it straight back — from anywhere in the list,
 *    not only from the top. This is the part that makes it feel like a
 *    surface rather than a rule: the header belongs to the gesture, not
 *    to the scroll position.
 * 4. At the top of the list it is always fully there.
 *
 * All of it runs on the UI thread through Reanimated. A header driven
 * from JavaScript stutters against the very scroll it is following,
 * which reads as cheaper than no animation at all.
 */
/**
 * The material the bar is made of.
 *
 * Liquid Glass on iOS 26, and the frosted blur this bar has always used
 * everywhere else. Written as a fork rather than as a fallback colour
 * because the two are not interchangeable: `GlassSurface` falls back to
 * a FLAT colour, and a flat bar over a scrolling feed would be a
 * regression on every phone that cannot do glass.
 */
function HeaderSurface({
  style,
  children,
}: {
  style: ViewStyle;
  children: React.ReactNode;
}) {
  if (GLASS_AVAILABLE) {
    return (
      <GlassSurface style={style} fallback="transparent">
        {children}
      </GlassSurface>
    );
  }

  return (
    <BlurView intensity={40} tint="dark" style={style}>
      {children}
    </BlurView>
  );
}

/** What the bar sits on: the Feed's page colour (FEED_LOOK "open" is the
    surface green, "blocks" the black canvas), read live so the black
    backdrop setting reaches it too. */
function headerGround(): string {
  return FEED_LOOK === "open" ? colors.surface : colors.canvas;
}

/** The bar under the status bar: every header's height, src/header-metrics.ts. */
export const HEADER_CONTENT_HEIGHT = HEADER.height;

export interface HeaderScroll {
  /** How far the bar is currently pushed up, 0…HEADER_CONTENT_HEIGHT. */
  hidden: SharedValue<number>;
  /** The last scroll offset, kept so a delta can be worked out. */
  lastY: SharedValue<number>;
}

/** The two values the screen owns and hands to both halves. */
export function useHeaderScroll(): HeaderScroll {
  return {
    hidden: useSharedValue(0),
    lastY: useSharedValue(0),
  };
}

/**
 * What the ScrollView does on every frame of scroll.
 *
 * Deliberately a plain worklet body rather than a hook so the screen
 * can compose it with whatever else it needs to do on scroll.
 */
export function onHeaderScroll(state: HeaderScroll, y: number): void {
  "worklet";

  /* At the top, and past it on a rubber-band bounce, the header is
     always whole. Anything else means a pull-to-refresh reveals a
     half-eaten bar. */
  if (y <= 0) {
    state.hidden.value = 0;
    state.lastY.value = y;
    dockCompact.value = 0;
    return;
  }

  const delta = y - state.lastY.value;
  const next = state.hidden.value + delta;

  state.hidden.value = Math.min(Math.max(next, 0), HEADER_CONTENT_HEIGHT);
  state.lastY.value = y;
  /* The tab bar shrinks in step with the header leaving (src/dock.tsx). */
  dockCompact.value = state.hidden.value / HEADER_CONTENT_HEIGHT;
}

/**
 * Snap on release, so the bar is never left half-eaten.
 *
 * A header stopped at forty percent is the one state that looks like a
 * bug rather than a behaviour. Whichever way it is leaning when the
 * thumb lifts, it finishes the journey.
 */
export function settleHeader(state: HeaderScroll): void {
  "worklet";

  const half = HEADER_CONTENT_HEIGHT / 2;
  if (state.hidden.value <= 0 || state.hidden.value >= HEADER_CONTENT_HEIGHT) return;

  const gone = state.hidden.value > half;
  state.hidden.value = withTiming(gone ? HEADER_CONTENT_HEIGHT : 0, { duration: 160 });
  dockCompact.value = withTiming(gone ? 1 : 0, { duration: 160 });
}

export function CollapsingHeader({
  state,
  onPost,
  left,
  onInbox,
  unread,
}: {
  state: HeaderScroll;
  /**
   * The + at the top left: Post a Flare, the way Instagram posts.
   * Absent for a guest, who has no account to post with.
   */
  onPost?: () => void;
  /** Something else for the top left, in place of the +: Nearby's QR. */
  left?: ReactNode;
  /** The bell: the notices, which used to be the Inbox tab. */
  onInbox: () => void;
  /** Unread notices; above zero, the bell wears the accent dot. */
  unread: number;
}) {
  const insets = useSafeAreaInsets();
  const postTarget = useSpotlightTarget();

  /*
   * The bar is the status-bar strip AND the row, so it travels both to
   * leave. It used to travel the row's height alone and an empty pane of
   * glass the height of the status bar stayed up top - the founder: "it
   * leaves still the liquid glass element at top, showing no info. it
   * should disappear completely". `hidden` still counts 0…row height, and
   * the bar moves in proportion, so the snap and the fade keep their
   * thresholds.
   */
  const full = insets.top + HEADER_CONTENT_HEIGHT;
  const bar = useAnimatedStyle(() => ({
    transform: [
      { translateY: -(state.hidden.value / HEADER_CONTENT_HEIGHT) * full },
    ],
  }));

  /*
   * The fade is on the CONTENTS, not on the bar.
   *
   * It still exists for the reason it always did: sliding alone leaves
   * the wordmark legible while it is halfway under the status bar,
   * which reads as the text escaping rather than the bar retiring.
   *
   * But it cannot live on the wrapper any more. The wrapper is now the
   * parent of a Liquid Glass surface, and Expo is explicit that an
   * opacity below 1 anywhere above a GlassView renders the material
   * incorrectly - so the old style would have broken the glass on every
   * scroll, in the one state nobody screenshots. The bar itself needs
   * no fade regardless: it travels its own full height and ends
   * completely off-screen.
   */
  const contents = useAnimatedStyle(() => ({
    opacity: interpolate(state.hidden.value, [0, HEADER_CONTENT_HEIGHT], [1, 0]),
  }));

  return (
    <Animated.View
      style={[
        {
          position: "absolute",
          top: 0,
          left: 0,
          right: 0,
          zIndex: 10,
        },
        bar,
      ]}
      /* The bar moves, but only its controls should take a touch — a
         full-width overlay would eat taps meant for the card beneath
         the moment it starts to slide away. */
      pointerEvents="box-none"
    >
      {/*
       * THE BAR'S GROUND: the Feed page's own surface, solid, under the
       * glass. Feed and Nearby are the same screen and the same bar, yet
       * the founder saw the Feed's top bar charcoal and Nearby's black
       * (2026-12-25): the material is see-through and takes its colour
       * from whatever is under it, so it read lighter over the Feed's
       * posts and pictures and near black over Nearby's plain rows, and
       * changed again as the list scrolled. With the page's surface
       * behind it the glass always has the same thing to sample, so
       * both tabs wear one bar wherever the list is.
       */}
      <View
        pointerEvents="none"
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          right: 0,
          height: insets.top + HEADER_CONTENT_HEIGHT,
          backgroundColor: headerGround(),
        }}
      />
      <HeaderSurface
        style={{
          /*
           * The blur covers the status bar too, and the inset is padding
           * INSIDE it rather than margin above it.
           *
           * With the inset on the wrapper the bar started below the
           * notch and left the status-bar strip untreated, so card text
           * scrolled raw behind the clock while the header was showing —
           * legible enough to read and messy enough to notice. Now the
           * frosted surface runs to the very top, and when the header
           * leaves it all leaves together.
           */
          paddingTop: insets.top,
          height: insets.top + HEADER_CONTENT_HEIGHT,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "center",
          /* A hairline, because a blur over a dark feed can be almost
             invisible where the content behind it happens to be black. */
          borderBottomWidth: 1,
          borderBottomColor: colors.border,
        }}
      >
        <Animated.Image
          source={wordmark}
          accessibilityLabel="cardflare"
          style={[
            {
              height: WORDMARK_HEIGHT,
              width: WORDMARK_HEIGHT * WORDMARK_ASPECT,
              resizeMode: "contain",
            },
            contents,
          ]}
        />

        {/*
         * THE +, top left: Post a Flare. The founder: "Let's just make a +
         * icon in top left of feed so it's like instagram and you're making
         * a post there." The middle of the tab bar is Messages, which gets
         * opened far more often than a Flare gets posted.
         *
         * Both corners are HeaderButtons at HEADER.edge, the same box
         * every pushed screen's back and ellipsis sit in, so the + lands
         * where Back does and the bell where a conversation's ellipsis
         * does. The positioning lives on the wrapper, NOT on the button:
         * Tap puts its style on an inner view, so `position: absolute`
         * there would collapse the Pressable and strand the glyph.
         */}
        <Animated.View
          style={[
            {
              position: "absolute",
              left: HEADER.edge,
              /* Below the inset, so the glyph lines up with the wordmark
                 rather than centring against the notch as well. */
              top: insets.top,
              bottom: 0,
              justifyContent: "center",
            },
            contents,
          ]}
        >
          {left ??
            (onPost ? (
              /* What a new player's spotlight rings (spotlight.tsx). */
              <View ref={postTarget} collapsable={false}>
                <HeaderButton icon="add" label="Post a Flare" onPress={onPost} />
              </View>
            ) : null)}
        </Animated.View>

        {/*
         * THE BELL. The notices were a tab; the founder gave the slot to
         * Messages and put them here, top right of the Feed, the way
         * Instagram keeps its heart. The accent dot at the bell's bottom
         * right says something is unread, and the label says it for
         * VoiceOver.
         */}
        <Animated.View
          style={[
            {
              position: "absolute",
              right: HEADER.edge,
              top: insets.top,
              bottom: 0,
              justifyContent: "center",
            },
            contents,
          ]}
        >
          <HeaderButton
            icon="notifications-outline"
            label={unread > 0 ? "Notifications, unread" : "Notifications"}
            onPress={onInbox}
            dot={unread > 0}
          />
        </Animated.View>
      </HeaderSurface>
    </Animated.View>
  );
}
