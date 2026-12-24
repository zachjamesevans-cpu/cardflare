import { useEffect, useMemo, useState, type ReactNode } from "react";
import { ScrollView, Text, TextInput, View, useWindowDimensions } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";

import type { MatchCard, MatchPlayer, NightMatches, RoomFlare } from "./api";
import { readRoomTimer, type RoomTimerWire } from "./room-timer-wire";
import { PlayerAvatar } from "./player-avatar";
import { QuantityBadge } from "./quantity-badge";
import { VerifiedMark } from "./verified-mark";
import { printingBadge } from "./mention-art";
import { FaceStack, LiveDot } from "./store-parts";
import { CardImage, Tap, type ZoomCard } from "./ui";
import { colors, radius, spacing } from "./theme";
import {
  ALL_FLARES,
  CARD_FILTERS,
  CARDS_VIEW,
  JUST_BROWSING,
  LOOKING_FOR,
  MANAGE,
  DONE,
  FEWER_CLOCKS,
  VIEW_MATCH,
  MESSAGE,
  NO_CARDS_FOUND,
  NO_MATCHES,
  NO_MATCHES_HINT,
  OFFERING,
  OPEN_TO_TRADES,
  PLAYERS_VIEW,
  SEARCH_CARDS,
  VIEW_BINDER,
  YOU_HAVE,
  YOU_WANT_THIS,
  SEE_WHO,
  activeFlaresLine,
  offersHeadline,
  takersLine,
  matchesTab,
  moreClocks,
  mutualHeadline,
  playerMatchLine,
  roomPresenceLine,
  sideLabel,
  theyHaveHeadline,
  theyHaveLabel,
  theyWantHeadline,
  theyWantThis,
  youHoldLine,
  yourStatusLine,
  type CardFilter,
} from "./trade-room-copy";

/**
 * The trade room's pieces (2026-12-24, the redesign): "Who should I
 * trade with while I'm here?" Built around the people and their cards:
 * a compact header, the clocks folded to one line each, your own status
 * at the top, then every player as a small open binder with art big
 * enough to know across a table. The website's twin is
 * src/components/events/trade-room-parts.tsx, with the same words from
 * trade-room-copy.ts.
 */

export const ROOM_INSET = spacing(4);

/* ------------------------------------------------------------------ */
/* The header                                                          */
/* ------------------------------------------------------------------ */

export function RoomTopper({
  storeName,
  verified,
  roomName,
  players,
  flareCount,
  faces,
  onStore,
  right,
}: {
  storeName: string;
  verified: boolean;
  roomName: string;
  players: number;
  flareCount: number;
  faces: { id: string; name: string; avatarUrl: string | null }[];
  onStore?: () => void;
  right?: ReactNode;
}) {
  const line = roomPresenceLine(players, flareCount);
  return (
    <View style={{ gap: spacing(1.5), paddingHorizontal: ROOM_INSET }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: spacing(2) }}>
        <Tap
          onPress={onStore}
          disabled={!onStore}
          accessibilityRole={onStore ? "link" : "text"}
          style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: spacing(2) }}
        >
          <Text
            numberOfLines={1}
            accessibilityRole="header"
            style={{ flexShrink: 1, color: colors.textPrimary, fontSize: 24, fontWeight: "800", letterSpacing: -0.3 }}
          >
            {storeName}
          </Text>
          {verified ? <VerifiedMark size={18} /> : null}
        </Tap>
        {right ? <View style={{ flexDirection: "row", alignItems: "center", gap: spacing(1) }}>{right}</View> : null}
      </View>
      <View style={{ flexDirection: "row", alignItems: "center", gap: spacing(2) }}>
        <LiveDot glow />
        <Text style={{ color: colors.textSecondary, fontSize: 15, fontWeight: "600" }}>{roomName}</Text>
      </View>
      {line || faces.length > 0 ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: spacing(2.5), marginTop: spacing(1) }}>
          {faces.length > 0 ? <FaceStack faces={faces} size={26} max={6} /> : null}
          {line ? <Text style={{ color: colors.textMuted, fontSize: 14, flexShrink: 1 }}>{line}</Text> : null}
        </View>
      ) : null}
    </View>
  );
}

/* ------------------------------------------------------------------ */
/* The clocks                                                          */
/* ------------------------------------------------------------------ */

/** Five minutes left: the clock turns amber, never red. */
const CLOCK_WARN_MS = 5 * 60_000;

/**
 * The store's tournament clocks, one line each: game, round, time. The
 * game on your board leads; the rest fold under it. Numbers are tabular
 * so a ticking clock never shifts its row.
 */
export function CompactTimers({
  timers,
  prefer,
}: {
  timers: RoomTimerWire[] | undefined;
  prefer: string | null;
}) {
  const count = timers?.length ?? 0;
  const [now, setNow] = useState(() => Date.now());
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (count === 0) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [count]);
  const ordered = useMemo(
    () =>
      [...(timers ?? [])].sort(
        (a, b) => Number(b.game === prefer) - Number(a.game === prefer),
      ),
    [timers, prefer],
  );
  if (ordered.length === 0) return null;
  const shown = open ? ordered : ordered.slice(0, 1);
  const rest = ordered.length - 1;

  return (
    <View
      style={{
        marginHorizontal: ROOM_INSET,
        borderRadius: radius.card,
        backgroundColor: colors.surface,
        paddingHorizontal: spacing(3.5),
        paddingVertical: spacing(1),
      }}
    >
      {shown.map((wire, index) => {
        const reading = readRoomTimer(wire, now);
        const ends = wire.endsAt ? Date.parse(wire.endsAt) - now : null;
        const warn = reading.atTime || (ends !== null && ends > 0 && ends < CLOCK_WARN_MS);
        return (
          <View
            key={wire.id}
            accessible
            accessibilityLabel={`${wire.gameName}, ${wire.round !== null ? `round ${wire.round}, ` : ""}${reading.label}, ${reading.clock}`}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: spacing(3),
              minHeight: 44,
              borderTopWidth: index === 0 ? 0 : 1,
              borderTopColor: colors.border,
            }}
          >
            <Text numberOfLines={1} style={{ flex: 1, color: colors.textPrimary, fontSize: 15, fontWeight: "700" }}>
              {wire.gameName}
            </Text>
            <Text numberOfLines={1} style={{ color: warn ? colors.warning : colors.textMuted, fontSize: 13 }}>
              {reading.atTime ? reading.label : wire.round !== null ? `Round ${wire.round}` : reading.label}
            </Text>
            <Text
              style={{
                minWidth: 64,
                textAlign: "right",
                color: warn ? colors.warning : colors.textPrimary,
                fontSize: 19,
                fontWeight: "800",
                fontVariant: ["tabular-nums"],
              }}
            >
              {reading.clock}
            </Text>
          </View>
        );
      })}
      {rest > 0 ? (
        <Tap
          onPress={() => setOpen((value) => !value)}
          accessibilityRole="button"
          accessibilityState={{ expanded: open }}
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: spacing(1),
            minHeight: 34,
            borderTopWidth: 1,
            borderTopColor: colors.border,
          }}
        >
          <Text style={{ color: colors.textMuted, fontSize: 13, fontWeight: "600" }}>
            {open ? FEWER_CLOCKS : moreClocks(rest)}
          </Text>
          <Ionicons name={open ? "chevron-up" : "chevron-down"} size={14} color={colors.textMuted} />
        </Tap>
      ) : null}
    </View>
  );
}

/* ------------------------------------------------------------------ */
/* You                                                                  */
/* ------------------------------------------------------------------ */

/**
 * Your own place in the room, at the top (it used to sit at the foot of
 * the board): what people see about you, how many Flares you have up,
 * and Manage, which opens your cards in place. The status is yours, not
 * a filter: a tap on it switches between Open to trades and Just
 * browsing.
 */
export function PresenceBar({
  open,
  count,
  expanded,
  onToggleOpen,
  onToggleExpanded,
  children,
}: {
  open: boolean;
  count: number;
  expanded: boolean;
  onToggleOpen: () => Promise<void>;
  onToggleExpanded: () => void;
  children?: ReactNode;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <View
      style={{
        marginHorizontal: ROOM_INSET,
        borderRadius: radius.card,
        backgroundColor: colors.surface,
        paddingHorizontal: spacing(3.5),
        paddingVertical: spacing(3),
        gap: spacing(3),
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: spacing(3) }}>
        <Tap
          onPress={async () => {
            if (busy) return;
            setBusy(true);
            Haptics.selectionAsync().catch(() => {});
            try {
              await onToggleOpen();
            } finally {
              setBusy(false);
            }
          }}
          accessibilityRole="switch"
          accessibilityState={{ checked: open, busy }}
          accessibilityLabel={OPEN_TO_TRADES}
          style={{ flex: 1, gap: 2, opacity: busy ? 0.6 : 1 }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: spacing(2) }}>
            <View
              style={{
                width: 9,
                height: 9,
                borderRadius: 5,
                backgroundColor: open ? colors.accent : colors.textMuted,
              }}
            />
            <Text style={{ color: colors.textPrimary, fontSize: 15, fontWeight: "700" }}>
              {yourStatusLine(open)}
            </Text>
            <Ionicons name="chevron-expand" size={14} color={colors.textMuted} />
          </View>
          <Text style={{ color: colors.textMuted, fontSize: 13, marginLeft: spacing(4.25) }}>
            {activeFlaresLine(count)}
          </Text>
        </Tap>
        <Tap
          onPress={onToggleExpanded}
          accessibilityRole="button"
          accessibilityState={{ expanded }}
          hitSlop={8}
          style={{ flexDirection: "row", alignItems: "center", gap: 2, minHeight: 36 }}
        >
          <Text style={{ color: colors.accent, fontSize: 15, fontWeight: "700" }}>
            {expanded ? DONE : MANAGE}
          </Text>
          {expanded ? null : <Ionicons name="chevron-forward" size={15} color={colors.accent} />}
        </Tap>
      </View>
      {expanded ? children : null}
    </View>
  );
}

/** Offers on your own Flares, said once above your status; See who
 *  opens Manage, where each offer sits under its Flare. */
export function OffersNote({
  offerCount,
  flareCount,
  onSeeWho,
}: {
  offerCount: number;
  flareCount: number;
  onSeeWho: () => void;
}) {
  if (offerCount === 0) return null;
  return (
    <View
      style={{
        marginHorizontal: ROOM_INSET,
        flexDirection: "row",
        alignItems: "center",
        gap: spacing(2),
      }}
    >
      <Ionicons name="sparkles" size={16} color={colors.accent} />
      <Text style={{ flex: 1, color: colors.textSecondary, fontSize: 14 }}>
        <Text style={{ color: colors.textPrimary, fontWeight: "700" }}>
          {offersHeadline(offerCount)}
        </Text>{" "}
        {takersLine(flareCount)}
      </Text>
      <Tap onPress={onSeeWho} accessibilityRole="button" hitSlop={8}>
        <Text style={{ color: colors.accent, fontSize: 14, fontWeight: "700" }}>{SEE_WHO}</Text>
      </Tap>
    </View>
  );
}

/* ------------------------------------------------------------------ */
/* The switch: All Flares or Matches, players or cards                  */
/* ------------------------------------------------------------------ */

export type RoomMode = "all" | "matches";
export type RoomView = "players" | "cards";

export function ModeBar({
  mode,
  matchCount,
  onMode,
  view,
  onView,
}: {
  mode: RoomMode;
  matchCount: number;
  onMode: (mode: RoomMode) => void;
  view: RoomView;
  onView: (view: RoomView) => void;
}) {
  const segment = (key: RoomMode, label: string) => {
    const on = mode === key;
    return (
      <Tap
        key={key}
        onPress={() => {
          if (on) return;
          Haptics.selectionAsync().catch(() => {});
          onMode(key);
        }}
        accessibilityRole="tab"
        accessibilityState={{ selected: on }}
        style={{
          paddingHorizontal: spacing(3.5),
          minHeight: 34,
          justifyContent: "center",
          borderRadius: 999,
          backgroundColor: on ? colors.textPrimary : "transparent",
        }}
      >
        <Text
          style={{
            color: on ? colors.canvas : colors.textSecondary,
            fontSize: 14,
            fontWeight: "700",
            fontVariant: ["tabular-nums"],
          }}
        >
          {label}
        </Text>
      </Tap>
    );
  };
  const next: RoomView = view === "players" ? "cards" : "players";
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        paddingHorizontal: ROOM_INSET,
        gap: spacing(1),
      }}
    >
      <View
        accessibilityRole="tablist"
        style={{ flexDirection: "row", padding: 3, borderRadius: 999, backgroundColor: colors.surface }}
      >
        {segment("all", ALL_FLARES)}
        {segment("matches", matchesTab(matchCount))}
      </View>
      <View style={{ flex: 1 }} />
      <Tap
        onPress={() => {
          Haptics.selectionAsync().catch(() => {});
          onView(next);
        }}
        accessibilityRole="button"
        accessibilityLabel={`Show ${next === "cards" ? CARDS_VIEW : PLAYERS_VIEW}`}
        hitSlop={6}
        style={{
          width: 40,
          height: 40,
          borderRadius: 20,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: colors.surface,
        }}
      >
        <Ionicons name={view === "players" ? "grid-outline" : "people-outline"} size={19} color={colors.textPrimary} />
      </Tap>
    </View>
  );
}

/* ------------------------------------------------------------------ */
/* A card tile                                                          */
/* ------------------------------------------------------------------ */

/** About three and a half across a phone, so the next one peeks in. */
export function useRailCard(): number {
  const { width } = useWindowDimensions();
  return Math.max(84, Math.min(132, Math.floor((width - ROOM_INSET) / 3.6) - spacing(2.5)));
}

/**
 * One card, big: the art, the variant in its corner, how many when
 * more than one, and a lime ring when you hold it. A tap opens the card
 * the way every card in the app opens, with its offer inside.
 */
export function RoomCardTile({
  flare,
  width,
  zoom,
  siblings,
  position,
  match,
}: {
  flare: RoomFlare;
  width: number;
  zoom: ZoomCard;
  siblings: ZoomCard[];
  position: number;
  /** A card that crosses with you: you hold what they want, or they
      offer what you want. Defaults to holding it. */
  match?: boolean;
}) {
  const badge = printingBadge(flare.printingLabel);
  const held = match ?? Boolean(flare.match);
  return (
    <View
      accessible
      accessibilityLabel={`${flare.cardName}${flare.printingLabel ? `, ${flare.printingLabel}` : ""}${flare.quantity > 1 ? `, ${flare.quantity} copies` : ""}${held ? (flare.intent === "showcase" ? ", you want this" : ", you have this") : ""}`}
      style={{
        width,
        borderRadius: 8,
        padding: 2,
        borderWidth: 2,
        borderColor: held ? colors.accent : "transparent",
        margin: -4,
      }}
    >
      <CardImage
        imageUrl={zoom.imageUrl}
        width={width - 8}
        name={zoom.name}
        cardNumber={zoom.cardNumber}
        siblings={siblings}
        position={position}
      />
      {badge ? (
        <View
          pointerEvents="none"
          style={{
            position: "absolute",
            top: 6,
            left: 6,
            paddingHorizontal: 5,
            paddingVertical: 1,
            borderRadius: 5,
            backgroundColor: colors.scrim,
          }}
        >
          <Text style={{ color: colors.textPrimary, fontSize: 10, fontWeight: "800", letterSpacing: 0.4 }}>
            {badge}
          </Text>
        </View>
      ) : null}
      {flare.quantity > 1 ? (
        <QuantityBadge
          quantity={flare.quantity}
          size="md"
          style={{ position: "absolute", top: 6, right: 6 }}
        />
      ) : null}
    </View>
  );
}

/** "Looking for · 3" with its glyph: words, not just a colour. */
export function SideLabel({ side, count }: { side: "want" | "showcase"; count: number }) {
  const want = side === "want";
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: spacing(1.5) }}>
      <Ionicons
        name={want ? "search" : "pricetag-outline"}
        size={13}
        color={want ? colors.accent : colors.textPrimary}
      />
      <Text
        style={{
          color: want ? colors.accent : colors.textPrimary,
          fontSize: 13,
          fontWeight: "700",
        }}
      >
        {sideLabel(side, count)}
      </Text>
    </View>
  );
}

/* ------------------------------------------------------------------ */
/* A player                                                             */
/* ------------------------------------------------------------------ */

export interface RoomPerson {
  sessionId: string;
  playerId: string | null;
  name: string;
  avatarUrl: string | null;
  frame?: string | null;
  ring?: string | null;
  aura?: string | null;
  open: boolean;
}

/**
 * One player as a small open binder: who, whether they are trading,
 * then what they are looking for and what they are offering, each its
 * own labelled row of big cards. Message is an icon on their line;
 * View binder is a quiet word under the cards.
 */
export function PlayerSection({
  person,
  flares,
  first,
  matches,
  zoomFor,
  isMatch,
  onProfile,
  onMessage,
  onBinder,
}: {
  person: RoomPerson;
  flares: RoomFlare[];
  first: boolean;
  isMatch: (flare: RoomFlare) => boolean;
  /** Cards that cross with you, both ways (the matcher's perPlayer). */
  matches: number;
  zoomFor: (flare: RoomFlare) => ZoomCard;
  onProfile?: () => void;
  onMessage?: () => void;
  onBinder?: () => void;
}) {
  const tile = useRailCard();
  const wants = flares.filter((f) => f.intent !== "showcase");
  const offers = flares.filter((f) => f.intent === "showcase");
  /* Cards you hold lead their row: the part that concerns you. */
  const held = (f: RoomFlare) => Number(isMatch(f));
  const wantsShown = [...wants].sort((a, b) => held(b) - held(a));
  const offersShown = [...offers].sort((a, b) => held(b) - held(a));
  const shelf = [...wantsShown, ...offersShown];
  const zooms = shelf.map(zoomFor);
  const holdLine = youHoldLine(wants.filter((f) => f.match).length);
  const matchLine = playerMatchLine(matches);

  const rail = (list: RoomFlare[], offset: number) => (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={{ gap: spacing(2.5), paddingHorizontal: ROOM_INSET, paddingVertical: 4 }}
    >
      {list.map((flare, index) => (
        <RoomCardTile
          key={flare.id}
          flare={flare}
          width={tile}
          zoom={zooms[offset + index]}
          siblings={zooms}
          position={offset + index}
          match={isMatch(flare)}
        />
      ))}
    </ScrollView>
  );

  return (
    <View
      style={{
        gap: spacing(3),
        paddingTop: first ? 0 : spacing(5),
        borderTopWidth: first ? 0 : 1,
        borderTopColor: colors.border,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: spacing(3), paddingHorizontal: ROOM_INSET }}>
        <Tap
          onPress={onProfile}
          disabled={!onProfile}
          accessibilityRole={onProfile ? "button" : "text"}
          accessibilityLabel={`${person.name}${person.open ? `, ${OPEN_TO_TRADES}` : ""}`}
          style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: spacing(3) }}
        >
          <PlayerAvatar
            displayName={person.name}
            seed={person.sessionId}
            avatarUrl={person.avatarUrl}
            frame={person.frame ?? null}
            ring={person.ring ?? null}
            aura={person.aura ?? null}
            size={44}
          />
          <View style={{ flex: 1, gap: 2 }}>
            <Text numberOfLines={1} style={{ color: colors.textPrimary, fontSize: 17, fontWeight: "700" }}>
              {person.name}
            </Text>
            <View style={{ flexDirection: "row", alignItems: "center", gap: spacing(1.5) }}>
              <View
                style={{
                  width: 7,
                  height: 7,
                  borderRadius: 4,
                  backgroundColor: person.open ? colors.accent : colors.textMuted,
                }}
              />
              <Text numberOfLines={1} style={{ color: colors.textSecondary, fontSize: 13, flexShrink: 1 }}>
                {person.open ? OPEN_TO_TRADES : JUST_BROWSING}
                {matchLine ? <Text style={{ color: colors.accent, fontWeight: "700" }}>{` · ${matchLine}`}</Text> : null}
              </Text>
            </View>
          </View>
        </Tap>
        {onMessage ? (
          <Tap
            onPress={onMessage}
            accessibilityRole="button"
            accessibilityLabel={`${MESSAGE} ${person.name}`}
            hitSlop={6}
            style={{
              width: 40,
              height: 40,
              borderRadius: 20,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: colors.surface,
            }}
          >
            <Ionicons name="chatbubble-outline" size={18} color={colors.textPrimary} />
          </Tap>
        ) : null}
      </View>

      {wantsShown.length > 0 ? (
        <View style={{ gap: spacing(2) }}>
          <View style={{ paddingHorizontal: ROOM_INSET }}>
            <SideLabel side="want" count={wantsShown.length} />
          </View>
          {rail(wantsShown, 0)}
        </View>
      ) : null}
      {offersShown.length > 0 ? (
        <View style={{ gap: spacing(2) }}>
          <View style={{ paddingHorizontal: ROOM_INSET }}>
            <SideLabel side="showcase" count={offersShown.length} />
          </View>
          {rail(offersShown, wantsShown.length)}
        </View>
      ) : null}

      {holdLine || onBinder ? (
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            paddingHorizontal: ROOM_INSET,
          }}
        >
          <Text style={{ color: colors.accent, fontSize: 14, fontWeight: "700" }}>{holdLine ?? ""}</Text>
          {onBinder ? (
            <Tap onPress={onBinder} accessibilityRole="button" hitSlop={8} style={{ flexDirection: "row", alignItems: "center", gap: 2 }}>
              <Text style={{ color: colors.textSecondary, fontSize: 14, fontWeight: "600" }}>{VIEW_BINDER}</Text>
              <Ionicons name="chevron-forward" size={14} color={colors.textMuted} />
            </Tap>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

/* ------------------------------------------------------------------ */
/* Matches                                                              */
/* ------------------------------------------------------------------ */

function MatchArt({ card, width }: { card: MatchCard; width: number }) {
  return (
    <CardImage
      imageUrl={card.imageUrl}
      width={width}
      name={card.name}
      cardNumber={card.number}
      caption={card.printingLabel ?? "Any printing"}
    />
  );
}

function MatchShell({
  player,
  headline,
  first,
  onPlayer,
  onMessage,
  children,
}: {
  player: MatchPlayer;
  headline: string;
  first: boolean;
  onPlayer: () => void;
  onMessage: () => void;
  children: ReactNode;
}) {
  return (
    <View
      style={{
        gap: spacing(3),
        paddingTop: first ? 0 : spacing(5),
        borderTopWidth: first ? 0 : 1,
        borderTopColor: colors.border,
        paddingHorizontal: ROOM_INSET,
      }}
    >
      <Tap onPress={onPlayer} accessibilityRole="button" style={{ flexDirection: "row", alignItems: "center", gap: spacing(3) }}>
        <PlayerAvatar
          displayName={player.displayName}
          seed={player.playerId}
          avatarUrl={player.avatarUrl}
          frame={player.frame}
          ring={player.ring}
          aura={player.aura}
          size={36}
        />
        <Text style={{ flex: 1, color: colors.textPrimary, fontSize: 16, fontWeight: "700" }}>{headline}</Text>
      </Tap>
      {children}
      <View style={{ flexDirection: "row", gap: spacing(2) }}>
        <Tap
          onPress={onPlayer}
          accessibilityRole="button"
          style={{
            flex: 1,
            minHeight: 40,
            borderRadius: radius.control,
            backgroundColor: colors.elevated,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Text style={{ color: colors.textPrimary, fontSize: 15, fontWeight: "600" }}>{VIEW_MATCH}</Text>
        </Tap>
        <Tap
          onPress={onMessage}
          accessibilityRole="button"
          style={{
            flex: 1,
            minHeight: 40,
            borderRadius: radius.control,
            backgroundColor: colors.accent,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Text style={{ color: colors.accentContrast, fontSize: 15, fontWeight: "800" }}>{MESSAGE}</Text>
        </Tap>
      </View>
    </View>
  );
}

/**
 * Your matches here, the matcher's own answer: a trade both ways first,
 * then cards of yours someone wants, then cards you want someone has.
 * Nothing is sent from here; Message opens a conversation for you to
 * write.
 */
export function MatchList({
  matches,
  game,
  onPlayer,
  onMessage,
}: {
  matches: NightMatches | null;
  /** Not used to hide matches across games: a match is a match. */
  game?: string | null;
  onPlayer: (playerId: string) => void;
  onMessage: (playerId: string) => void;
}) {
  const { width } = useWindowDimensions();
  const half = Math.floor((width - ROOM_INSET * 2 - spacing(4)) / 2);
  const art = Math.min(150, half);
  void game;
  if (!matches) return null;
  const mutualIds = new Set(matches.mutual.map((m) => m.player.playerId));
  const blocks: ReactNode[] = [];
  matches.mutual.forEach((m) => {
    blocks.push(
      <MatchShell
        key={`mutual-${m.player.playerId}`}
        first={blocks.length === 0}
        player={m.player}
        headline={mutualHeadline(m.player.displayName)}
        onPlayer={() => onPlayer(m.player.playerId)}
        onMessage={() => onMessage(m.player.playerId)}
      >
        <View style={{ flexDirection: "row", gap: spacing(4) }}>
          <View style={{ width: half, gap: spacing(1.5) }}>
            <Text style={{ color: colors.textSecondary, fontSize: 13, fontWeight: "700" }}>{YOU_HAVE}</Text>
            <MatchArt card={m.theyWant[0]} width={art} />
            <Text style={{ color: colors.textMuted, fontSize: 12 }}>{theyWantThis(m.player.displayName)}</Text>
          </View>
          <View style={{ width: half, gap: spacing(1.5) }}>
            <Text style={{ color: colors.textSecondary, fontSize: 13, fontWeight: "700" }}>
              {theyHaveLabel(m.player.displayName)}
            </Text>
            <MatchArt card={m.youWant[0]} width={art} />
            <Text style={{ color: colors.textMuted, fontSize: 12 }}>{YOU_WANT_THIS}</Text>
          </View>
        </View>
      </MatchShell>,
    );
  });
  matches.theyWant
    .filter((m) => !mutualIds.has(m.player.playerId))
    .forEach((m) => {
      blocks.push(
        <MatchShell
          key={`want-${m.player.playerId}`}
          first={blocks.length === 0}
          player={m.player}
          headline={theyWantHeadline(m.player.displayName, m.cards[0]?.name ?? "card")}
          onPlayer={() => onPlayer(m.player.playerId)}
          onMessage={() => onMessage(m.player.playerId)}
        >
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing(2.5) }}>
            {m.cards.map((card) => (
              <MatchArt key={card.cardId} card={card} width={Math.min(art, 112)} />
            ))}
          </ScrollView>
        </MatchShell>,
      );
    });
  matches.theyHave
    .filter((m) => !mutualIds.has(m.player.playerId))
    .forEach((m) => {
      blocks.push(
        <MatchShell
          key={`have-${m.player.playerId}`}
          first={blocks.length === 0}
          player={m.player}
          headline={theyHaveHeadline(m.player.displayName, m.cards.some((c) => c.source === "flare"))}
          onPlayer={() => onPlayer(m.player.playerId)}
          onMessage={() => onMessage(m.player.playerId)}
        >
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing(2.5) }}>
            {m.cards.map(({ card }) => (
              <MatchArt key={card.cardId} card={card} width={Math.min(art, 112)} />
            ))}
          </ScrollView>
        </MatchShell>,
      );
    });
  if (blocks.length === 0) {
    return (
      <View style={{ alignItems: "center", gap: spacing(2), paddingVertical: spacing(8), paddingHorizontal: ROOM_INSET }}>
        <Ionicons name="swap-horizontal" size={28} color={colors.textMuted} />
        <Text style={{ color: colors.textSecondary, fontSize: 15, fontWeight: "600" }}>{NO_MATCHES}</Text>
        <Text style={{ color: colors.textMuted, fontSize: 13, textAlign: "center" }}>{NO_MATCHES_HINT}</Text>
      </View>
    );
  }
  return <View style={{ gap: spacing(5) }}>{blocks}</View>;
}

/* ------------------------------------------------------------------ */
/* The Cards view                                                       */
/* ------------------------------------------------------------------ */

/** How many tiles draw before "Show more": a 150-player room stays light. */
export const GRID_PAGE = 60;

/**
 * Every card in the room as one grid, three across: who it belongs to,
 * which way it points, and whether it is a match. Search reads names and
 * set numbers; the filter is one short row.
 */
export function CardGrid({
  flares,
  people,
  isMatch,
  zoomFor,
  query,
  onQuery,
  filter,
  onFilter,
  onPlayer,
}: {
  flares: RoomFlare[];
  people: Map<string, RoomPerson>;
  isMatch: (flare: RoomFlare) => boolean;
  zoomFor: (flare: RoomFlare) => ZoomCard;
  query: string;
  onQuery: (query: string) => void;
  filter: CardFilter;
  onFilter: (filter: CardFilter) => void;
  onPlayer: (sessionId: string) => void;
}) {
  const { width } = useWindowDimensions();
  const gap = spacing(2.5);
  const tile = Math.floor((width - ROOM_INSET * 2 - gap * 2) / 3);
  const [limit, setLimit] = useState(GRID_PAGE);
  const needle = query.trim().toLowerCase();
  const shown = flares.filter(
    (f) =>
      (filter === "all" || (filter === "want" ? f.intent !== "showcase" : f.intent === "showcase")) &&
      (!needle ||
        f.cardName.toLowerCase().includes(needle) ||
        f.cardNumber.toLowerCase().includes(needle)),
  );
  const zooms = shown.map(zoomFor);
  useEffect(() => setLimit(GRID_PAGE), [needle, filter]);

  return (
    <View style={{ gap: spacing(3) }}>
      <View
        style={{
          marginHorizontal: ROOM_INSET,
          flexDirection: "row",
          alignItems: "center",
          gap: spacing(2),
          minHeight: 40,
          paddingHorizontal: spacing(3),
          borderRadius: radius.control,
          backgroundColor: colors.surface,
        }}
      >
        <Ionicons name="search" size={16} color={colors.textMuted} />
        <TextInput
          value={query}
          onChangeText={onQuery}
          placeholder={SEARCH_CARDS}
          placeholderTextColor={colors.textMuted}
          autoCorrect={false}
          autoCapitalize="none"
          returnKeyType="search"
          clearButtonMode="while-editing"
          accessibilityLabel={SEARCH_CARDS}
          style={{ flex: 1, color: colors.textPrimary, fontSize: 15, paddingVertical: spacing(2) }}
        />
      </View>
      <View style={{ flexDirection: "row", gap: spacing(2), paddingHorizontal: ROOM_INSET }}>
        {CARD_FILTERS.map((entry) => {
          const on = entry.id === filter;
          return (
            <Tap
              key={entry.id}
              onPress={() => onFilter(entry.id)}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              style={{
                paddingHorizontal: spacing(3),
                minHeight: 32,
                justifyContent: "center",
                borderRadius: 999,
                borderWidth: 1,
                borderColor: on ? colors.textPrimary : colors.border,
              }}
            >
              <Text style={{ color: on ? colors.textPrimary : colors.textSecondary, fontSize: 13, fontWeight: "700" }}>
                {entry.label}
              </Text>
            </Tap>
          );
        })}
      </View>
      {shown.length === 0 ? (
        <Text style={{ color: colors.textMuted, fontSize: 14, textAlign: "center", paddingVertical: spacing(8) }}>
          {NO_CARDS_FOUND}
        </Text>
      ) : (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap, paddingHorizontal: ROOM_INSET }}>
          {shown.slice(0, limit).map((flare, index) => {
            const person = people.get(flare.playerSessionId);
            const want = flare.intent !== "showcase";
            const match = isMatch(flare);
            return (
              <View key={flare.id} style={{ width: tile, gap: spacing(1.5) }}>
                <View
                  style={{
                    borderRadius: 8,
                    borderWidth: 2,
                    borderColor: match ? colors.accent : "transparent",
                    padding: 1,
                  }}
                >
                  <CardImage
                    imageUrl={flare.imageUrl}
                    width={tile - 6}
                    name={flare.cardName}
                    cardNumber={flare.cardNumber}
                    siblings={zooms}
                    position={index}
                  />
                  {flare.quantity > 1 ? (
                    <QuantityBadge quantity={flare.quantity} size="sm" style={{ position: "absolute", top: 5, right: 5 }} />
                  ) : null}
                </View>
                <Tap
                  onPress={() => onPlayer(flare.playerSessionId)}
                  accessibilityRole="button"
                  accessibilityLabel={`${person?.name ?? "A player"}, ${want ? LOOKING_FOR : OFFERING}`}
                  style={{ flexDirection: "row", alignItems: "center", gap: spacing(1.5) }}
                >
                  <PlayerAvatar
                    displayName={person?.name ?? "A player"}
                    seed={flare.playerSessionId}
                    avatarUrl={person?.avatarUrl ?? null}
                    size={18}
                  />
                  <View style={{ flex: 1 }}>
                    <Text numberOfLines={1} style={{ color: colors.textPrimary, fontSize: 12, fontWeight: "600" }}>
                      {person?.name ?? "A player"}
                    </Text>
                    <Text numberOfLines={1} style={{ color: want ? colors.accent : colors.textSecondary, fontSize: 11, fontWeight: "600" }}>
                      {want ? LOOKING_FOR : OFFERING}
                    </Text>
                  </View>
                </Tap>
              </View>
            );
          })}
        </View>
      )}
      {shown.length > limit ? (
        <Tap
          onPress={() => setLimit((value) => value + GRID_PAGE)}
          accessibilityRole="button"
          style={{ alignSelf: "center", paddingHorizontal: spacing(4), minHeight: 40, justifyContent: "center" }}
        >
          <Text style={{ color: colors.accent, fontSize: 14, fontWeight: "700" }}>
            {`Show ${Math.min(GRID_PAGE, shown.length - limit)} more`}
          </Text>
        </Tap>
      ) : null}
    </View>
  );
}
