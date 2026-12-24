import { useCallback, useState } from "react";
import { useFocusEffect } from "@react-navigation/native";
import { ScrollView, Text, View, useWindowDimensions } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import * as Haptics from "expo-haptics";

import {
  clearHomeStore,
  setHomeStore,
  getNightMatches,
  getRoom,
  getStorePeek,
  storedAccessToken,
  type PeekCard,
  type PublicStore,
} from "./api";
import { RemoteImage } from "./remote-image";
import { PlayerAvatar } from "./player-avatar";
import { VerifiedMark } from "./verified-mark";
import { CardImage, Tap, type ZoomCard } from "./ui";
import { colors, radius, spacing } from "./theme";
import {
  CHECK_IN_TO_SEE,
  ENTER_TRADE_ROOM,
  HOME_STORE,
  LIVE_AT,
  MAKE_HOME_STORE,
  NO_FLARES_YET,
  PLAYERS_LOOKING_FOR,
  ROOM_QUIET,
  ROOM_QUIET_HINT,
  matchInsight,
  presenceLine,
} from "./store-page-copy";

/**
 * The store page's pieces (2026-12-24, the store and trade room
 * redesign): "Why should I visit this store?" The cover runs edge to
 * edge and fades into the page, the logo is a circle over its foot, and
 * the numbers are big with small words under them. The website draws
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

/** "Dragon's Lair ✓": the name, big, with the Verified mark. */
export function StoreName({ name, verified }: { name: string; verified: boolean }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: spacing(2) }}>
      <Text
        accessibilityRole="header"
        style={{ color: colors.textPrimary, fontSize: 26, fontWeight: "800", letterSpacing: -0.3 }}
      >
        {name}
      </Text>
      {verified ? <VerifiedMark size={20} /> : null}
    </View>
  );
}

/** "1,204 Followers   312 Trades   84 Locals": figures first. */
export function StatRow({ items }: { items: { value: string; label: string }[] }) {
  if (items.length === 0) return null;
  return (
    <View style={{ flexDirection: "row", gap: spacing(6) }}>
      {items.map((item) => (
        <View key={item.label} accessible accessibilityLabel={`${item.value} ${item.label}`}>
          <Text
            style={{
              color: colors.textPrimary,
              fontSize: 18,
              fontWeight: "800",
              fontVariant: ["tabular-nums"],
            }}
          >
            {item.value}
          </Text>
          <Text style={{ color: colors.textMuted, fontSize: 13 }}>{item.label}</Text>
        </View>
      ))}
    </View>
  );
}

/** A quiet action in the store page's one row: Directions, Share. */
export function ActionButton({
  label,
  icon,
  onPress,
}: {
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  onPress: () => void;
}) {
  return (
    <Tap
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={{
        flex: 1,
        minHeight: 40,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: spacing(1.5),
        borderRadius: radius.control,
        backgroundColor: colors.elevated,
      }}
    >
      <Ionicons name={icon} size={16} color={colors.textPrimary} />
      <Text style={{ color: colors.textPrimary, fontSize: 15, fontWeight: "600" }}>{label}</Text>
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
export function LiveDot() {
  return (
    <View
      accessibilityElementsHidden
      style={{
        width: 8,
        height: 8,
        borderRadius: 4,
        backgroundColor: colors.accent,
        shadowColor: colors.accent,
        shadowOpacity: 0.6,
        shadowRadius: 4,
        shadowOffset: { width: 0, height: 0 },
      }}
    />
  );
}

/** A label over a rail: "Players are looking for". */
export function RailLabel({ children }: { children: string }) {
  return (
    <Text style={{ color: colors.textSecondary, fontSize: 13, fontWeight: "600" }}>{children}</Text>
  );
}

/** Card art in a row, big enough to know at a glance, swiped sideways. */
export const RAIL_CARD = 96;

interface LiveRead {
  /** Null from away: who is in the room stays inside the shop. */
  players: { id: string; name: string; avatarUrl: string | null }[] | null;
  flareCount: number;
  wants: PeekCard[];
  insight: string | null;
}

/**
 * LIVE AT THE STORE: why walk in. From anywhere, the cards people there
 * are looking for and how many Flares are up (the founder, 2026-12-01:
 * a stacked room of people with expensive cards is a safety question,
 * so no names, faces or headcount from away). Checked in here, the
 * people too, and the one line about you that matters most. One button.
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
  const [read, setRead] = useState<LiveRead | null>(null);
  useFocusEffect(
    useCallback(() => {
      let live = true;
      const load = async () => {
        try {
          const peek = await getStorePeek(store.storeId, code, true);
          const wants = peek.cards.filter((card) => card.intent === "want");
          let players: LiveRead["players"] = null;
          let insight: string | null = null;
          let flareCount = peek.flareCount;
          if (here) {
            const room = await getRoom(code).catch(() => null);
            const you = room?.you?.sessionId ?? null;
            if (room?.participants) {
              players = room.participants
                .filter((p) => p.present && p.playerSessionId !== you)
                .map((p) => ({
                  id: p.playerSessionId,
                  name: p.displayName ?? "A player",
                  avatarUrl: p.avatarUrl ?? null,
                }));
            }
            if (room?.flares) flareCount = room.flares.length;
            const eventId = room?.room?.eventId ?? room?.eventId ?? null;
            if (eventId && (await storedAccessToken())) {
              const matches = await getNightMatches(eventId).catch(() => null);
              if (matches) {
                const theyHave = new Set(
                  matches.theyHave.flatMap((m) => m.cards.map((c) => c.card.cardId)),
                );
                insight = matchInsight({
                  mutual: matches.mutual.length,
                  theyWantYours: matches.bring.length,
                  theyHaveYourWants: theyHave.size,
                  friendsHere: 0,
                });
              }
            }
          }
          if (live) setRead({ players, flareCount, wants, insight });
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

  const shelf: ZoomCard[] = (read?.wants ?? []).map((card) => ({
    imageUrl: card.imageUrl,
    name: card.cardName,
    cardNumber: "",
    direction: "want",
  }));
  const players = read?.players ?? null;
  const line = read ? presenceLine(players ? players.length : null, read.flareCount) : null;
  const quiet = read !== null && read.flareCount === 0 && (players === null || players.length === 0);

  return (
    <View
      style={{
        gap: spacing(3),
        paddingVertical: spacing(4),
        borderTopWidth: 1,
        borderBottomWidth: 1,
        borderColor: colors.border,
      }}
    >
      <View style={{ gap: spacing(1), paddingHorizontal: STORE_INSET }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: spacing(2) }}>
          <LiveDot />
          <Text style={{ color: colors.textPrimary, fontSize: 17, fontWeight: "800" }}>
            {LIVE_AT(store.name)}
          </Text>
        </View>
        {/* Reserved height: the line arrives with the read, nothing jumps. */}
        <View style={{ minHeight: 20, flexDirection: "row", alignItems: "center", gap: spacing(2) }}>
          {players && players.length > 0 ? (
            <FaceStack
              faces={players.map((p) => ({ id: p.id, name: p.name, avatarUrl: p.avatarUrl }))}
              size={24}
            />
          ) : null}
          <Text style={{ color: colors.textSecondary, fontSize: 14, flexShrink: 1 }}>
            {read === null ? " " : quiet ? ROOM_QUIET : (line ?? NO_FLARES_YET)}
          </Text>
        </View>
      </View>

      {(read?.wants.length ?? 0) > 0 ? (
        <View style={{ gap: spacing(2) }}>
          <View style={{ paddingHorizontal: STORE_INSET }}>
            <RailLabel>{PLAYERS_LOOKING_FOR}</RailLabel>
          </View>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: spacing(2.5), paddingHorizontal: STORE_INSET }}
          >
            {(read?.wants ?? []).map((card, index) => (
              <CardImage
                key={card.id}
                imageUrl={card.imageUrl}
                width={RAIL_CARD}
                name={card.cardName}
                cardNumber=""
                siblings={shelf}
                position={index}
              />
            ))}
          </ScrollView>
        </View>
      ) : read === null ? (
        /* The rail's room, held while it loads. */
        <View style={{ height: RAIL_CARD * 1.4 + spacing(7) }} />
      ) : null}

      <View style={{ gap: spacing(2.5), paddingHorizontal: STORE_INSET }}>
        {quiet && here ? (
          <Text style={{ color: colors.textMuted, fontSize: 13 }}>{ROOM_QUIET_HINT}</Text>
        ) : null}
        {here && read?.insight ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: spacing(2) }}>
            <Ionicons name="swap-horizontal" size={16} color={colors.accent} />
            <Text style={{ color: colors.accent, fontSize: 14, fontWeight: "700", flexShrink: 1 }}>
              {read.insight}
            </Text>
          </View>
        ) : null}
        {here ? (
          <Tap
            onPress={onEnter}
            accessibilityRole="button"
            accessibilityLabel={ENTER_TRADE_ROOM}
            style={{
              minHeight: 46,
              borderRadius: radius.control,
              backgroundColor: colors.accent,
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "center",
              gap: spacing(2),
            }}
          >
            <Text style={{ color: colors.accentContrast, fontSize: 16, fontWeight: "800" }}>
              {ENTER_TRADE_ROOM}
            </Text>
            <Ionicons name="arrow-forward" size={17} color={colors.accentContrast} />
          </Tap>
        ) : (
          <View style={{ flexDirection: "row", alignItems: "center", gap: spacing(2) }}>
            <Ionicons name="location-outline" size={15} color={colors.textMuted} />
            <Text style={{ color: colors.textMuted, fontSize: 13, flexShrink: 1 }}>
              {CHECK_IN_TO_SEE}
            </Text>
          </View>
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

/**
 * "Your home store" or "Make this my home store" (2026-12-24): the one
 * shop you call home, apart from following. Only you see it. Flips on
 * the tap and settles on the server's answer.
 */
export function HomeStoreToggle({ storeId, initial }: { storeId: string; initial: boolean }) {
  const [home, setHome] = useState(initial);
  const [busy, setBusy] = useState(false);
  return (
    <Tap
      disabled={busy}
      onPress={async () => {
        const next = !home;
        setHome(next);
        setBusy(true);
        Haptics.selectionAsync().catch(() => {});
        try {
          const answer = next ? await setHomeStore(storeId) : await clearHomeStore();
          setHome(answer.ok ? answer.home : !next);
        } catch {
          setHome(!next);
        } finally {
          setBusy(false);
        }
      }}
      accessibilityRole="switch"
      accessibilityState={{ checked: home, busy }}
      accessibilityLabel={home ? HOME_STORE : MAKE_HOME_STORE}
      style={{ flexDirection: "row", alignItems: "center", gap: spacing(2), alignSelf: "flex-start", minHeight: 32 }}
    >
      <Ionicons name={home ? "home" : "home-outline"} size={16} color={home ? colors.accent : colors.textSecondary} />
      <Text style={{ color: home ? colors.accent : colors.textSecondary, fontSize: 14, fontWeight: "600" }}>
        {home ? HOME_STORE : MAKE_HOME_STORE}
      </Text>
    </Tap>
  );
}
