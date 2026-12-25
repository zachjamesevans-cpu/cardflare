import { Ionicons } from "@expo/vector-icons";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import {
  Pressable,
  Text,
  View,
  useWindowDimensions,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from "react-native";
import { useTourTarget } from "./tour";
import Animated, {
  runOnJS,
  type SharedValue,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";

import { HUNTS_ENABLED } from "./hunts-enabled";
import { colors, spacing } from "./theme";

/**
 * The strip of icon tabs under a profile's highlights, and the panes
 * that slide under it: the app's half of
 * src/components/players/profile-tabs.tsx, same tabs, same order,
 * same default.
 *
 * The founder, with a recording of Instagram's profile: "The goal is
 * to just have a sliding animation between them that's click and
 * doesn't go into a full screen animation / loading screen so you can
 * still access these buttons." So nothing here navigates and nothing
 * loads: the header and the highlight circles stay put, the strip
 * stays on screen, and the section under it is one page of a
 * horizontal pager that slides sideways when a tab is tapped or the
 * pane is swiped. Every pane's data is already on the profile.
 *
 * Icon only, like Instagram's strip: the label exists for screen
 * readers and nobody else. The underline is one bar that follows the
 * pager's scroll offset live, so a swipe drags it and a tap slides
 * it; the active icon is the bright one.
 *
 * The pager sits inside the profile's vertical scroll. The two own
 * different axes, so a vertical drag over a pane still scrolls the
 * page and a horizontal one turns it.
 */

export type ProfileTab =
  "flares" | "hunts" | "binders" | "showcase" | "trades" | "embers";

export const TABS: Record<
  ProfileTab,
  { label: string; icon: keyof typeof Ionicons.glyphMap }
> = {
  /* Flares wear the flame, the dock's Flare glyph, and Embers the
     shop, since the tab is the store: the website's profile-tabs.tsx
     draws the same pair. */
  showcase: { label: "Showcase", icon: "sparkles-outline" },
  flares: { label: "Flares", icon: "flame-outline" },
  hunts: { label: "Hunts", icon: "locate-outline" },
  binders: { label: "Binders", icon: "book-outline" },
  trades: { label: "Trades", icon: "swap-horizontal-outline" },
  embers: { label: "Embers", icon: "storefront-outline" },
};

/*
 * Showcase, Flares, Trades - the website's three, same order. The
 * founder (2026-12-02): "making 'showcase' the first tab, and flares
 * the second tab ... people being able to post the cards they're most
 * proud of will create a lot of flare to their profiles." So Showcase
 * is where every profile opens, yours and theirs; Trades is yours.
 *
 * Hunts are off for now ("remove hunts for now. we can bring it back
 * in the future"): the tab comes back after Flares with HUNTS_ENABLED.
 * The other keys stay in ProfileTab so an old link lands somewhere.
 */
/** Your own profile. Trades is nobody else's. */
export const OWN_TABS: ProfileTab[] = HUNTS_ENABLED
  ? ["showcase", "flares", "hunts", "trades"]
  : ["showcase", "flares", "trades"];
/** Somebody else's: what anybody may see. */
export const THEIR_TABS: ProfileTab[] = HUNTS_ENABLED
  ? ["showcase", "flares", "hunts"]
  : ["showcase", "flares"];

/** The first tab, on both profiles. */
export const DEFAULT_TAB: ProfileTab = "showcase";

export interface ProfilePane<K extends string = ProfileTab> {
  key: K;
  content: ReactNode;
  /* A store's page reuses the strip with its own tabs (2026-12-01):
     their words and glyphs ride on the pane. A profile's come from TABS. */
  label?: string;
  icon?: keyof typeof Ionicons.glyphMap;
  edgeToEdge?: boolean;
}

/**
 * How far the profile's words sit from the screen's edge. The block
 * runs edge to edge now (the founder: "I'd like the profile to extend
 * all the way over to the edges of the screen"), so the inset that the
 * card's padding used to give lives here, on the rows that hold text.
 */
export const PROFILE_INSET = spacing(4);

/**
 * The panes that run to the screen's edges with no inset: a grid of
 * cards, the way Instagram's grid meets the sides. Its own count line
 * keeps the inset. Every other pane holds rows of words and sits in.
 */
export const EDGE_TO_EDGE: readonly ProfileTab[] = ["flares"];

/**
 * A page whose strip pins under the nav bar as it scrolls (a store's
 * page, 2026-12-24, Instagram's profile): the page's vertical scroll
 * offset, a way to move it, and how tall its window is. Each tab keeps
 * its own place: turning back to one returns to where it was left,
 * once the strip is pinned.
 */
export interface StickyScroll {
  y: SharedValue<number>;
  scrollTo: (y: number) => void;
  viewport: number;
}

/** The strip's height, and the icon in it. */
export const STRIP_HEIGHT = 44;
const ICON = 20;
/** How long the underline and the pane's height take to settle. */
const SLIDE_MS = 200;

export function ProfileTabs<K extends string = ProfileTab>({
  panes,
  onChange,
  initial,
  tour = true,
  sticky,
}: {
  panes: ProfilePane<K>[];
  /** A different tab is in front: the owner may fetch for it. */
  onChange?: (tab: K) => void;
  /** The tab in front at the start; a profile's is DEFAULT_TAB. */
  initial?: K;
  /** The profile tour points at this strip; a store's page does not. */
  tour?: boolean;
  /** Pin the strip under the bar as the page scrolls. The tabs must be
      a direct child of the page's scroll content. */
  sticky?: StickyScroll;
}) {
  const labelOf = (pane: ProfilePane<K>) =>
    pane.label ?? TABS[pane.key as unknown as ProfileTab]?.label ?? pane.key;
  const iconOf = (pane: ProfilePane<K>) =>
    pane.icon ?? TABS[pane.key as unknown as ProfileTab]?.icon ?? "ellipse-outline";
  const edgeOf = (pane: ProfilePane<K>) =>
    pane.edgeToEdge ?? EDGE_TO_EDGE.includes(pane.key as unknown as ProfileTab);
  const count = panes.length;
  /* The screen's width, edge to edge: one page of the pager, measured. */
  const [width, setWidth] = useState(0);
  /*
   * Where the panes start on screen, for the least height they take: down
   * to the bottom of the screen. A pane is as tall as what is in it, and a
   * profile with no Flares was one line tall - the founder: "the only way
   * for me to swipe between them is to swipe where there is text. make it
   * so the full page below the words is swipable."
   */
  const window = useWindowDimensions();
  const root = useRef<View>(null);
  /* The profile tour's last stop points at the strip (tour.tsx). */
  const tourStrip = useTourTarget("profile", "tabs");
  const plainStrip = useRef<View>(null);
  const strip = tour ? tourStrip : plainStrip;
  const [top, setTop] = useState(0);
  /* Pinned, a pane fills the window under the strip, so even a short
     one can carry the strip up to the bar. */
  const fill = sticky
    ? Math.max(0, Math.round(sticky.viewport - STRIP_HEIGHT))
    : top > 0
      ? Math.max(0, Math.round(window.height - top))
      : 0;
  /* Where the strip sits in the page's scroll content, and where each
     tab was left. */
  const stripAt = useSharedValue(0);
  const leftAt = useRef<Partial<Record<string, number>>>({});
  const stickyRef = useRef(sticky);
  stickyRef.current = sticky;
  const [active, setActive] = useState(() =>
    Math.max(
      0,
      panes.findIndex((pane) => pane.key === (initial ?? DEFAULT_TAB)),
    ),
  );
  /* Each pane's own height, so the track can be exactly as tall as
     the one in front and no taller. */
  const [heights, setHeights] = useState<Record<number, number>>({});
  /*
   * WHICH PANES HAVE BEEN DRAWN. Every pane was mounted with the
   * profile, so opening it drew the hunts and the trades of somebody
   * who had come to look at Flares. Now a pane is drawn the first time
   * it is turned to, and kept from then on, so coming back to it is
   * instant and nothing in it is thrown away.
   *
   * "Turned to" is told as early as it can be known, so the pane is
   * there before it has slid into view: a tap draws its pane (and any
   * it passes on the way) as the slide starts, and a swipe draws the
   * pane coming in on its first frame. The pane in front at the start
   * is always drawn. Kept by the tab's key, not its place, so a list
   * that changes under it keeps what was drawn.
   */
  const [drawn, setDrawn] = useState<ReadonlySet<K>>(() => {
    const first = panes[active];
    return new Set(first ? [first.key] : []);
  });

  const pager = useRef<Animated.ScrollView>(null);
  /* The pager's scroll offset, which the underline divides by the
     number of tabs. Written by every scroll frame, and by a tap. */
  const offset = useSharedValue(0);
  /* Which page the scroll last settled on, so a swipe past the
     midpoint changes the tab once rather than every frame. */
  const settled = useSharedValue(active);
  /* A tap is scrolling the pager: ignore the pages it passes. */
  const driving = useSharedValue(false);
  const target = useSharedValue(0);
  /* The two panes the scroll last sat between, so the pane coming in
     is asked for once, not on every frame of the swipe. */
  const between = useSharedValue(active * 10000 + active);
  /* The track's height, animated to the active pane's. */
  const height = useSharedValue(0);

  /* Read through refs from the scroll worklet's callback, so the
     handler never holds a stale list or a stale listener. */
  const panesRef = useRef(panes);
  panesRef.current = panes;
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  /** Draw every pane from `low` to `high`, if any of them is not yet. */
  const reveal = useCallback((low: number, high: number) => {
    setDrawn((current) => {
      let next: Set<K> | null = null;
      for (let index = Math.max(0, low); index <= high; index += 1) {
        const pane = panesRef.current[index];
        if (!pane || current.has(pane.key)) continue;
        next = next ?? new Set(current);
        next.add(pane.key);
      }
      return next ?? current;
    });
  }, []);

  /* The pane in front is in the set as soon as there is one, however
     late the list arrived. */
  useEffect(() => {
    reveal(active, active);
  }, [active, count, reveal]);

  const activeRef = useRef(active);
  /* The page it opened on, and only that: following the tab in front
     here fought a tap's own slide and carried it a page too far. */
  const openedOn = useRef(active);
  const land = useCallback(
    (index: number) => {
      const pin = stickyRef.current;
      const before = panesRef.current[activeRef.current];
      const after = panesRef.current[index];
      activeRef.current = index;
      if (pin && before && after && before.key !== after.key) {
        const y = pin.y.value;
        const at = stripAt.value;
        leftAt.current[before.key] = y;
        /* Pinned: the tab comes back where it was left, or at its top
           under the strip. Not pinned: the page stays put. */
        if (y >= at - 1) {
          const back = Math.max(at, leftAt.current[after.key] ?? at);
          requestAnimationFrame(() => pin.scrollTo(back));
        }
      }
      setActive(index);
      reveal(index, index);
      const pane = panesRef.current[index];
      if (pane) onChangeRef.current?.(pane.key);
    },
    [reveal, stripAt],
  );

  const go = (index: number) => {
    if (index === active && !driving.value) return;
    driving.value = true;
    target.value = index * width;
    settled.value = index;
    /* The pane tapped and the ones the slide passes, drawn as it starts. */
    reveal(Math.min(active, index), Math.max(active, index));
    land(index);
    /* The underline slides on its own clock; the scroll frames that
       follow write the same places over it. */
    offset.value = withTiming(index * width, { duration: SLIDE_MS });
    pager.current?.scrollTo({ x: index * width, animated: true });
  };

  const onScroll = useAnimatedScrollHandler(
    {
      onScroll: (event) => {
        const x = event.contentOffset.x;
        offset.value = x;
        if (width > 0) {
          /* The panes on either side of where the scroll is: both are
             on screen, so both are drawn. */
          const low = Math.min(count - 1, Math.max(0, Math.floor(x / width)));
          const high = Math.min(count - 1, Math.max(0, Math.ceil(x / width)));
          const span = low * 10000 + high;
          if (span !== between.value) {
            between.value = span;
            runOnJS(reveal)(low, high);
          }
        }
        if (driving.value) {
          if (Math.abs(x - target.value) < 1) driving.value = false;
          return;
        }
        if (width <= 0) return;
        const index = Math.min(count - 1, Math.max(0, Math.round(x / width)));
        if (index !== settled.value) {
          settled.value = index;
          runOnJS(land)(index);
        }
      },
    },
    [width, count, land, reveal],
  );

  /* The settled truth, after a swipe's momentum or a tap's scroll. */
  const onMomentumScrollEnd = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    driving.value = false;
    if (width <= 0) return;
    const index = Math.min(
      count - 1,
      Math.max(0, Math.round(event.nativeEvent.contentOffset.x / width)),
    );
    settled.value = index;
    offset.value = index * width;
    if (index !== active) land(index);
  };

  useEffect(() => {
    const next = heights[active];
    if (!next) return;
    /* The first measurement lands without a slide; after that the
       track grows or shrinks to the pane in front. */
    /* Pinned, the height changes at once, so a tab's saved place is
       there to scroll back to. */
    height.value =
      height.value === 0 || sticky ? next : withTiming(next, { duration: SLIDE_MS });
  }, [heights, active, height, sticky]);

  const underline = useAnimatedStyle(() => ({
    transform: [{ translateX: count > 0 ? offset.value / count : 0 }],
  }));
  const pinned = useAnimatedStyle(() =>
    sticky
      ? { transform: [{ translateY: Math.max(0, sticky.y.value - stripAt.value) }] }
      : {},
  );
  const track = useAnimatedStyle(() =>
    height.value > 0 ? { height: height.value } : {},
  );

  return (
    <View
      ref={root}
      style={{ gap: 0, zIndex: sticky ? 1 : undefined }}
      onLayout={(event) => {
        stripAt.value = event.nativeEvent.layout.y;
        const measured = Math.round(event.nativeEvent.layout.width);
        if (width === 0) offset.value = active * measured;
        setWidth(measured);
        /* Once, at rest: the strip's foot is where the panes begin. */
        if (top === 0) {
          root.current?.measureInWindow((_x, y) => {
            if (y > 0) setTop(y + STRIP_HEIGHT);
          });
        }
      }}
    >
      {/* The strip: evenly spaced icon tabs, a hairline under the row,
          and the one underline that slides to the tab in front. */}
      <Animated.View
        ref={strip}
        collapsable={false}
        accessibilityRole="tablist"
        style={[
          {
            flexDirection: "row",
            height: STRIP_HEIGHT,
            borderBottomWidth: 1,
            borderBottomColor: colors.border,
          },
          sticky ? { zIndex: 2, backgroundColor: colors.canvas } : null,
          pinned,
        ]}
      >
        {panes.map((pane, index) => {
          const selected = index === active;
          return (
            <Pressable
              key={pane.key}
              onPress={() => go(index)}
              accessibilityRole="tab"
              accessibilityLabel={labelOf(pane)}
              accessibilityState={{ selected }}
              style={{
                flex: 1,
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "center",
                gap: spacing(1.5),
              }}
            >
              <Ionicons
                name={iconOf(pane)}
                size={ICON}
                color={selected ? colors.textPrimary : colors.textMuted}
              />
              {/* Words beside the glyphs: with three tabs there is room,
                  and a storefront that meant "Embers" was a guess. */}
              <Text
                maxFontSizeMultiplier={1.3}
                style={{
                  color: selected ? colors.textPrimary : colors.textMuted,
                  fontSize: 14,
                  fontWeight: selected ? "700" : "500",
                }}
              >
                {labelOf(pane)}
              </Text>
            </Pressable>
          );
        })}
        {width > 0 ? (
          <Animated.View
            pointerEvents="none"
            style={[
              {
                position: "absolute",
                left: 0,
                bottom: 0,
                width: width / count,
                height: 2,
                backgroundColor: colors.accent,
              },
              underline,
            ]}
          />
        ) : null}
      </Animated.View>

      {/* The track: one page per pane, side by side, as tall as the
          pane in front. Swiping turns the page; a tab tap scrolls to
          it. */}
      {width > 0 ? (
        <Animated.View style={[{ overflow: "hidden" }, track]}>
          <Animated.ScrollView
            ref={pager}
            horizontal
            pagingEnabled
            nestedScrollEnabled
            showsHorizontalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            scrollEventThrottle={16}
            onScroll={onScroll}
            onMomentumScrollEnd={onMomentumScrollEnd}
            /* Opens on the tab it was told to (2026-12-24): a store with
               no posts starts on Events, and the pager used to sit on
               the first page under a strip that said otherwise. */
            contentOffset={{ x: openedOn.current * width, y: 0 }}
            style={{ width }}
            contentContainerStyle={{ alignItems: "flex-start" }}
          >
            {panes.map((pane, index) => (
              <View
                key={pane.key}
                style={{
                  width,
                  /* At least down to the screen's foot, so an empty pane
                     still turns on a swipe anywhere below the strip. */
                  minHeight: fill,
                  paddingHorizontal: edgeOf(pane)
                    ? 0
                    : PROFILE_INSET,
                  /* Room under the strip for the panes that are rows, not
                     a grid: Hunts' first row sat on the underline - the
                     founder: "look how close the top of that text box is
                     to the actual hunts tab. it's wild." */
                  paddingTop: edgeOf(pane) ? 0 : spacing(4),
                }}
                accessibilityElementsHidden={index !== active}
                importantForAccessibility={
                  index !== active ? "no-hide-descendants" : "auto"
                }
                onLayout={(event) => {
                  const measured = Math.ceil(event.nativeEvent.layout.height);
                  setHeights((current) =>
                    current[index] === measured
                      ? current
                      : { ...current, [index]: measured },
                  );
                }}
              >
                {/* The pane in front is drawn whatever the set says, so
                    a list that arrives late can never open on nothing. */}
                {index === active || drawn.has(pane.key) ? pane.content : null}
              </View>
            ))}
          </Animated.ScrollView>
        </Animated.View>
      ) : null}
    </View>
  );
}
