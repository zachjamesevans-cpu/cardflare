import { useCallback, useState } from "react";
import { useFocusEffect } from "@react-navigation/native";
import { ScrollView, Text, View, useWindowDimensions } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";

import {
  getNightMatches,
  getRoom,
  getStorePeek,
  storedAccessToken,
  type PeekCard,
  type PublicStore,
} from "./api";
import { roomMatchCount } from "./match-count";
import { RemoteImage } from "./remote-image";
import { PlayerAvatar } from "./player-avatar";
import { VerifiedMark } from "./verified-mark";
import { CardImage, Tap, type ZoomCard } from "./ui";
import { colors, radius, spacing } from "./theme";
import {
  CHECK_IN_TO_SEE,
  ENTER_TRADE_ROOM,
  LIVE_TRADE_ROOM,
  MORE,
  PLAYERS_LOOKING_FOR,
  ULTRA_HELP_LABEL,
  flaresCount,
  matchCountLine,
  playersCount,
} from "./store-page-copy";

/**
 * The store page's pieces. The minimal pass (2026-12-24) made it
 * Instagram's profile: the picture beside three numbers, a short bio,
 * one row of actions, the live room, then the tabs. StoreHero, the
 * cover, is not drawn any more; the cover photo and its upload stay. The website draws
 * the same pieces (src/components/stores/store-hero.tsx and friends),
 * with the same words from store-page-copy.ts.
 */

/** Text sits this far from the screen's edges; the cover runs to them. */
export const STORE_INSET = spacing(4);
const LOGO = 88;

/** Two letters for a store with no logo: "Dragon's Lair" is "DL". */
export function monogram(name: string): string {
  const words = name
    .replace(/[^A-Za-z0-9 ]/g, "")
    .split(/\s+/)
    .filter(Boolean);
  return (words.length > 1 ? `${words[0][0]}${words[1][0]}` : (words[0] ?? "?").slice(0, 2)).toUpperCase();
}

/**
 * The cover and the logo. A store with no photo gets the brand's own
 * wash rather than an empty box: no stock picture, nothing invented.
 */
export function StoreHero({ store }: { store: PublicStore }) {
  const { width } = useWindowDimensions();
  const coverHeight = Math.max(150, Math.round(width * 0.42));
  return (
    <View style={{ height: coverHeight + LOGO / 2 }}>
      <View style={{ height: coverHeight, overflow: "hidden", backgroundColor: colors.surface }}>
        {store.coverUrl ? (
          <RemoteImage uri={store.coverUrl} style={{ width: "100%", height: "100%" }} />
        ) : (
          <LinearGradient
            colors={["rgba(206,252,132,0.20)", "rgba(206,252,132,0.06)", colors.canvas]}
            start={{ x: 0, y: 0 }}
            end={{ x: 0.6, y: 1 }}
            style={{ flex: 1 }}
          />
        )}
        {/* The foot of the cover dissolves into the page. */}
        <LinearGradient
          pointerEvents="none"
          colors={["rgba(0,0,0,0)", colors.canvas]}
          style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: coverHeight * 0.45 }}
        />
      </View>
      <View
        style={{
          position: "absolute",
          left: STORE_INSET,
          bottom: 0,
          width: LOGO,
          height: LOGO,
          borderRadius: LOGO / 2,
          borderWidth: 3,
          borderColor: colors.canvas,
          backgroundColor: colors.elevated,
          overflow: "hidden",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        {store.logoUrl ? (
          <RemoteImage uri={store.logoUrl} style={{ width: "100%", height: "100%" }} />
        ) : (
          <Text
            accessibilityElementsHidden
            style={{ color: colors.accent, fontSize: 30, fontWeight: "800", letterSpacing: 1 }}
          >
            {monogram(store.name)}
          </Text>
        )}
      </View>
    </View>
  );
}

/**
 * The store's picture, Instagram's profile circle: the logo, or two
 * letters on charcoal when there is none.
 */
export function StoreAvatar({ store, size = 86 }: { store: PublicStore; size?: number }) {
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: colors.elevated,
        overflow: "hidden",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      {store.logoUrl ? (
        <RemoteImage uri={store.logoUrl} style={{ width: "100%", height: "100%" }} />
      ) : (
        <Text
          accessibilityElementsHidden
          style={{ color: colors.textPrimary, fontSize: size * 0.34, fontWeight: "700", letterSpacing: 0.5 }}
        >
          {monogram(store.name)}
        </Text>
      )}
    </View>
  );
}

/** The bar's title: the name, and the Verified mark beside it. */
export function StoreTitle({ name, verified }: { name: string; verified: boolean }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: spacing(1.5), maxWidth: 240 }}>
      <Text
        numberOfLines={1}
        accessibilityRole="header"
        style={{ color: colors.textPrimary, fontSize: 17, fontWeight: "700", flexShrink: 1 }}
      >
        {name}
      </Text>
      {verified ? <VerifiedMark size={15} /> : null}
    </View>
  );
}

/** "1,204 Followers · 312 Trades · 84 Locals": evenly across, figure over word. */
export function StatRow({ items }: { items: { value: string; label: string }[] }) {
  if (items.length === 0) return null;
  return (
    <View style={{ flex: 1, flexDirection: "row" }}>
      {items.map((item) => (
        <View
          key={item.label}
          accessible
          accessibilityLabel={`${item.value} ${item.label}`}
          style={{ flex: 1, alignItems: "center" }}
        >
          <Text
            style={{
              color: colors.textPrimary,
              fontSize: 18,
              fontWeight: "700",
              fontVariant: ["tabular-nums"],
            }}
          >
            {item.value}
          </Text>
          <Text style={{ color: colors.textSecondary, fontSize: 13 }}>{item.label}</Text>
        </View>
      ))}
    </View>
  );
}

const BIO_LINES = 3;

/**
 * The bio, Instagram's: the name in bold, the store's own words to three
 * lines with "more" at the end of the third, and where it is and whether
 * it is open. Ultra is one small word beside the name; tapping it says
 * what it means.
 */
export function StoreBio({
  name,
  ultra,
  onUltra,
  description,
  place,
  onPlace,
  status,
}: {
  name: string;
  ultra: boolean;
  onUltra: () => void;
  description: string | null;
  place: string | null;
  onPlace: (() => void) | null;
  status: { open: boolean; line: string } | null;
}) {
  const [expanded, setExpanded] = useState(false);
  /* The lines as laid out, measured off an unclamped copy no one sees. */
  const [lines, setLines] = useState<string[] | null>(null);
  const clipped = !expanded && lines !== null && lines.length > BIO_LINES;
  const shown = clipped
    ? `${lines!.slice(0, BIO_LINES - 1).join("")}${lines![BIO_LINES - 1]
        .replace(/\s+$/, "")
        .slice(0, -10)
        .replace(/\s+\S*$/, "")
        .replace(/[\s.,;:!?]+$/, "")}`
    : description;
  return (
    <View style={{ gap: 2 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: spacing(2) }}>
        <Text style={{ color: colors.textPrimary, fontSize: 15, fontWeight: "700", flexShrink: 1 }}>
          {name}
        </Text>
        {ultra ? (
          <Tap onPress={onUltra} hitSlop={10} accessibilityRole="button" accessibilityLabel={ULTRA_HELP_LABEL}>
            <Text style={{ color: colors.accent, fontSize: 11, fontWeight: "700", letterSpacing: 1 }}>
              ULTRA
            </Text>
          </Tap>
        ) : null}
      </View>
      {description ? (
        <View>
          {lines === null ? (
            <Text
              style={{ position: "absolute", opacity: 0, left: 0, right: 0, fontSize: 14, lineHeight: 19 }}
              onTextLayout={(event) => setLines(event.nativeEvent.lines.map((line) => line.text))}
            >
              {description}
            </Text>
          ) : null}
          <Text
            style={{ color: colors.textPrimary, fontSize: 14, lineHeight: 19 }}
            onPress={clipped ? () => setExpanded(true) : undefined}
            suppressHighlighting
          >
            {shown}
            {clipped ? (
              <Text style={{ color: colors.textSecondary }}>
                {"… "}
                {MORE}
              </Text>
            ) : null}
          </Text>
        </View>
      ) : null}
      {place || status ? (
        <Text style={{ color: colors.textSecondary, fontSize: 14, lineHeight: 19 }}>
          {place ? (
            <Text
              onPress={onPlace ?? undefined}
              suppressHighlighting
              accessibilityRole={onPlace ? "link" : undefined}
            >
              {place}
            </Text>
          ) : null}
          {place && status ? " · " : null}
          {status ? (
            <Text style={{ color: status.open ? colors.success : colors.textSecondary }}>{status.line}</Text>
          ) : null}
        </Text>
      ) : null}
    </View>
  );
}

/** "Kaito, Maya Chen and 82 others call this their local", faces first. */
export function LocalsRow({
  faces,
  parts,
}: {
  faces: { id: string; name: string; avatarUrl: string | null }[];
  parts: { text: string; name: boolean }[];
}) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: spacing(2.5) }}>
      <FaceStack faces={faces} size={22} max={3} />
      <Text numberOfLines={2} style={{ flex: 1, color: colors.textSecondary, fontSize: 13, lineHeight: 17 }}>
        {parts.map((part, index) => (
          <Text key={index} style={part.name ? { color: colors.textPrimary, fontWeight: "600" } : undefined}>
            {part.text}
          </Text>
        ))}
      </Text>
    </View>
  );
}

/** Action row height: compact, with the tap area padded out. */
export const ACTION_HEIGHT = 36;

/**
 * A quiet action in the profile's one row: Directions, or (`square`)
 * the three dots for everything else.
 */
export function ActionButton({
  label,
  icon,
  onPress,
  square = false,
}: {
  label: string;
  icon?: keyof typeof Ionicons.glyphMap;
  onPress: () => void;
  square?: boolean;
}) {
  return (
    <Tap
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={4}
      style={{
        flex: square ? undefined : 1,
        width: square ? ACTION_HEIGHT + spacing(2) : undefined,
        height: ACTION_HEIGHT,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        borderRadius: radius.control,
        backgroundColor: colors.elevated,
      }}
    >
      {square && icon ? (
        <Ionicons name={icon} size={18} color={colors.textPrimary} />
      ) : (
        <Text style={{ color: colors.textPrimary, fontSize: 14, fontWeight: "600" }}>{label}</Text>
      )}
    </Tap>
  );
}

/** Faces, overlapping, the first few. */
export function FaceStack({
  faces,
  size = 28,
  max = 5,
}: {
  faces: { id: string; name: string; avatarUrl: string | null }[];
  size?: number;
  max?: number;
}) {
  return (
    <View style={{ flexDirection: "row" }}>
      {faces.slice(0, max).map((face, index) => (
        <View
          key={face.id}
          style={{
            marginLeft: index === 0 ? 0 : -size * 0.3,
            borderRadius: size,
            borderWidth: 2,
            borderColor: colors.canvas,
          }}
        >
          <PlayerAvatar displayName={face.name} seed={face.id} avatarUrl={face.avatarUrl} size={size} />
        </View>
      ))}
    </View>
  );
}

/** A small green dot that says "live", steady (no pulse: Reduce Motion
    needs nothing from it). */
export function LiveDot({ glow = false }: { glow?: boolean }) {
  return (
    <View
      accessibilityElementsHidden
      style={{
        width: 8,
        height: 8,
        borderRadius: 4,
        backgroundColor: colors.accent,
        /* The trade room keeps its glow; the store profile is flat. */
        ...(glow
          ? { shadowColor: colors.accent, shadowOpacity: 0.6, shadowRadius: 4, shadowOffset: { width: 0, height: 0 } }
          : null),
      }}
    />
  );
}

interface LiveRead {
  /** Null from away: who is in the room stays inside the shop. */
  players: number | null;
  flareCount: number;
  wants: PeekCard[];
  matches: number;
}

/**
 * LIVE TRADE ROOM, the one thing on a store's profile that Instagram
 * does not have (2026-12-24, the minimal pass): a heading with the
 * count on the right, the cards people there want in a row, one way in.
 * From away the count is Flares, never people (the founder, 2026-12-01:
 * no names, faces or headcount from away), and the way in is checking
 * in. Checked in, "2 matches" beside the heading when you have any.
 */
export function LivePreview({
  store,
  code,
  here,
  onEnter,
}: {
  store: PublicStore;
  code: string;
  here: boolean;
  onEnter: () => void;
}) {
  const { width } = useWindowDimensions();
  const [read, setRead] = useState<LiveRead | null>(null);
  useFocusEffect(
    useCallback(() => {
      let live = true;
      const load = async () => {
        try {
          const peek = await getStorePeek(store.storeId, code, true);
          const wants = peek.cards.filter((card) => card.intent === "want");
          let players: number | null = null;
          let matches = 0;
          let flareCount = peek.flareCount;
          if (here) {
            const room = await getRoom(code).catch(() => null);
            /* Everyone there, you included: the room's own "7 players here". */
            if (room?.participants) {
              players = room.participants.filter((p) => p.present).length;
            }
            if (room?.flares) flareCount = room.flares.length;
            const eventId = room?.room?.eventId ?? room?.eventId ?? null;
            if (eventId && (await storedAccessToken())) {
              const found = await getNightMatches(eventId).catch(() => null);
              matches = roomMatchCount(found);
            }
          }
          if (live) setRead({ players, flareCount, wants, matches });
        } catch {
          /* The page stands without it; the next focus tries again. */
        }
      };
      void load();
      const id = setInterval(() => void load(), 30_000);
      return () => {
        live = false;
        clearInterval(id);
      };
    }, [store.storeId, code, here]),
  );

  /* About four across, the fifth peeking so the row reads as a row. */
  const card = Math.floor((width - STORE_INSET - spacing(2) * 4) / 4.3);
  const shelf: ZoomCard[] = (read?.wants ?? []).map((want) => ({
    imageUrl: want.imageUrl,
    name: want.cardName,
    cardNumber: "",
    direction: "want",
  }));
  const count =
    read === null ? null : read.players !== null ? playersCount(read.players) : flaresCount(read.flareCount);
  const matchLine = here && read ? matchCountLine(read.matches) : null;

  return (
    <View style={{ gap: spacing(3) }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: spacing(2), paddingHorizontal: STORE_INSET }}>
        <LiveDot />
        <Text accessibilityRole="header" style={{ color: colors.textPrimary, fontSize: 15, fontWeight: "700" }}>
          {LIVE_TRADE_ROOM}
        </Text>
        {matchLine ? <Text style={{ color: colors.accent, fontSize: 13, fontWeight: "600" }}>{matchLine}</Text> : null}
        <View style={{ flex: 1 }} />
        <Text style={{ color: colors.textSecondary, fontSize: 13, fontVariant: ["tabular-nums"] }}>{count ?? " "}</Text>
      </View>

      {(read?.wants.length ?? 0) > 0 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          accessibilityLabel={PLAYERS_LOOKING_FOR}
          contentContainerStyle={{ gap: spacing(2), paddingHorizontal: STORE_INSET }}
        >
          {(read?.wants ?? []).map((want, index) => (
            <CardImage
              key={want.id}
              imageUrl={want.imageUrl}
              width={card}
              name={want.cardName}
              cardNumber=""
              siblings={shelf}
              position={index}
            />
          ))}
        </ScrollView>
      ) : read === null ? (
        /* The row's room, held while it loads, so nothing jumps. */
        <View style={{ height: Math.round(card * 1.4) }} />
      ) : null}

      <View style={{ paddingHorizontal: STORE_INSET }}>
        {here ? (
          <Tap
            onPress={onEnter}
            accessibilityRole="button"
            accessibilityLabel={ENTER_TRADE_ROOM}
            style={{
              height: ACTION_HEIGHT + spacing(1),
              borderRadius: radius.control,
              backgroundColor: colors.elevated,
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "center",
              gap: spacing(1.5),
            }}
          >
            <Text style={{ color: colors.textPrimary, fontSize: 14, fontWeight: "600" }}>{ENTER_TRADE_ROOM}</Text>
            <Ionicons name="arrow-forward" size={15} color={colors.accent} />
          </Tap>
        ) : (
          <Text style={{ color: colors.textMuted, fontSize: 13 }}>{CHECK_IN_TO_SEE}</Text>
        )}
      </View>
    </View>
  );
}

/** A section heading inside a pane: "Hours", "Contact". */
export function PaneHeading({ children }: { children: string }) {
  return (
    <Text
      accessibilityRole="header"
      style={{ color: colors.textPrimary, fontSize: 15, fontWeight: "700" }}
    >
      {children}
    </Text>
  );
}
