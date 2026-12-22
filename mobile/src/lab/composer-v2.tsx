import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, {
  FadeInDown,
  FadeInRight,
  FadeOut,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withTiming,
} from "react-native-reanimated";

import { type CardPagePlayer, getCardPage, getRoom } from "../api";
import { PlayerAvatar } from "../player-avatar";
import { matchHaptic, matchLine } from "./match-copy";
import { colors, radius, spacing } from "../theme";
import { Input, Tap } from "../ui";
import { SwipeToClose } from "../sheet-swipe";

/**
 * SEND A FLARE, v2 (experiment "composer", src/lab-flags.ts).
 *
 * The composer's own pieces, redrawn: the room under the title, Looking
 * for | Offering, an Add cards area that fills its width, Trade / Cash /
 * Either with a line that says what it means for this intent (in the
 * details sheet since round three), and the one lime button. "Open to
 * trades" moved to the room's board (open-trades-chip.tsx).
 * Every piece calls the composer's existing handlers; nothing here
 * talks to the server except reading the room's name.
 *
 * Offering is back here on purpose: the founder removed it on
 * 2026-10-15 ("delete the offering thing altogether ... having a binder
 * is more than enough for trades") and asked for it again in this
 * brief (2026-12-22). `publishFlare` and the Feed still take and draw
 * "showcase", so it is the old value, not a new one.
 */

export type Intent = "want" | "showcase";

/** The room under the title: its store and room name, once read. */
export function useRoomName(code: string | null): string | null {
  const [name, setName] = useState<string | null>(null);
  useEffect(() => {
    if (!code) return;
    let live = true;
    getRoom(code)
      .then((state) => {
        const room = (state as { room?: { name?: string; storeName?: string } }).room;
        const label = room?.storeName || room?.name || null;
        if (live) setName(label);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [code]);
  return name;
}

export function RoomLine({ code }: { code: string }) {
  const name = useRoomName(code);
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: spacing(1.5) }}>
      <Ionicons name="storefront" size={13} color={colors.accent} />
      <Text numberOfLines={1} style={{ color: colors.textPrimary, fontSize: 13, fontWeight: "700" }}>
        {name ?? `Room ${code}`}
      </Text>
    </View>
  );
}

/**
 * A segmented control with a lime-tinted indicator that slides to the
 * choice (round two): tinted fill, a hairline lime outline on the
 * prominent one, lime words and icon when chosen, muted otherwise. The
 * solid lime stays the Send button's alone.
 */
function Segmented<T extends string>({
  options,
  value,
  onChange,
  prominent,
}: {
  options: { key: T; label: string; icon?: React.ComponentProps<typeof Ionicons>["name"] }[];
  value: T;
  onChange: (next: T) => void;
  /** Looking for | Offering: taller, outlined, larger type. */
  prominent: boolean;
}) {
  const reduce = useReducedMotion();
  const [width, setWidth] = useState(0);
  const at = Math.max(0, options.findIndex((option) => option.key === value));
  const PAD = 3;
  const slot = width > 0 ? (width - PAD * 2) / options.length : 0;
  const x = useSharedValue(0);
  useEffect(() => {
    x.value = reduce ? at * slot : withTiming(at * slot, { duration: 200 });
  }, [at, slot, reduce, x]);
  const slide = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  const height = prominent ? 44 : 36;
  return (
    <View
      accessibilityRole="tablist"
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      style={{
        flexDirection: "row",
        padding: PAD,
        borderRadius: prominent ? 14 : 12,
        backgroundColor: "rgba(255,255,255,0.05)",
      }}
    >
      {slot > 0 ? (
        <Animated.View
          pointerEvents="none"
          style={[
            {
              position: "absolute",
              top: PAD,
              left: PAD,
              width: slot,
              height,
              borderRadius: prominent ? 11 : 9,
              backgroundColor: `${colors.accent}1F`,
              borderWidth: prominent ? 1 : 0,
              borderColor: `${colors.accent}40`,
            },
            slide,
          ]}
        />
      ) : null}
      {options.map((option) => {
        const on = option.key === value;
        return (
          <Tap
            key={option.key}
            onPress={() => {
              if (on) return;
              Haptics.selectionAsync().catch(() => {});
              onChange(option.key);
            }}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            accessibilityLabel={option.label}
            style={{
              flex: 1,
              height,
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "center",
              gap: spacing(1.5),
            }}
          >
            {option.icon ? (
              <Ionicons name={option.icon} size={prominent ? 15 : 13} color={on ? colors.accent : colors.textMuted} />
            ) : null}
            <Text
              style={{
                color: on ? colors.accent : colors.textSecondary,
                fontSize: prominent ? 15 : 14,
                fontWeight: on ? "700" : "500",
              }}
            >
              {option.label}
            </Text>
          </Tap>
        );
      })}
    </View>
  );
}

/** Looking for | Offering: one answer for the whole Flare. */
export function IntentSwitch({ value, onChange }: { value: Intent; onChange: (next: Intent) => void }) {
  return (
    <Segmented
      prominent
      value={value}
      onChange={onChange}
      options={[
        { key: "want", label: "Looking for", icon: "search" },
        { key: "showcase", label: "Offering", icon: "pricetag" },
      ]}
    />
  );
}

/**
 * The empty Add cards area: the whole width, three card outlines
 * fanned with a lime plus on the front one, and what a tap does. The
 * picker is the Search screen (screens/add-cards.tsx), which searches;
 * it does not pick from a binder, so this does not say it does.
 */
export function AddCardsArea({ intent, onPress }: { intent: Intent; onPress: () => void }) {
  return (
    <Tap
      onPress={() => {
        Haptics.selectionAsync().catch(() => {});
        onPress();
      }}
      accessibilityRole="button"
      accessibilityLabel="Add cards"
      style={{
        alignItems: "center",
        gap: spacing(2.5),
        paddingVertical: spacing(5),
        borderRadius: radius.card,
        borderWidth: 1,
        borderStyle: "dashed",
        borderColor: colors.borderStrong,
        backgroundColor: "rgba(255,255,255,0.03)",
      }}
    >
      <View style={{ width: 96, height: 66, alignItems: "center", justifyContent: "center" }}>
        {[-16, 16, 0].map((tilt, index) => (
          <View
            key={tilt}
            style={{
              position: "absolute",
              width: 40,
              height: 56,
              borderRadius: 5,
              borderWidth: 1.5,
              borderColor: index === 2 ? colors.accent : colors.borderStrong,
              backgroundColor: index === 2 ? colors.elevated : colors.surface,
              transform: [{ translateX: tilt * 1.4 }, { rotate: `${tilt * 0.75}deg` }],
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            {index === 2 ? <Ionicons name="add" size={22} color={colors.accent} /> : null}
          </View>
        ))}
      </View>
      <View style={{ alignItems: "center", gap: 2 }}>
        <Text style={{ color: colors.textPrimary, fontSize: 16, fontWeight: "700" }}>Add cards</Text>
        <Text style={{ color: colors.textSecondary, fontSize: 13 }}>
          {intent === "want" ? "Search for the cards you want" : "Search for the cards you have"}
        </Text>
      </View>
    </Tap>
  );
}

/** The line over Trade / Cash / Either, for this intent. */
export function termsLabel(intent: Intent): string {
  return intent === "want" ? "How would you like to pay?" : "What will you accept?";
}

/**
 * Trade / Cash / Either as one quiet segmented control: the composer's
 * own three choices and values, without the lime fill, so the lime is
 * the Send button's alone.
 */
export function TermsSegment({
  intent,
  trade,
  cash,
  onChange,
}: {
  intent: Intent;
  trade: boolean;
  cash: boolean;
  onChange: (trade: boolean, cash: boolean) => void;
}) {
  const value = trade && cash ? "either" : cash ? "cash" : "trade";
  return (
    <View style={{ gap: spacing(1.5) }}>
      <Text style={{ color: colors.textSecondary, fontSize: 12, fontWeight: "500" }}>
        {termsLabel(intent)}
      </Text>
      <Segmented
        prominent={false}
        value={value}
        onChange={(next) => onChange(next !== "cash", next !== "trade")}
        options={[
          { key: "trade", label: "Trade" },
          { key: "cash", label: "Cash" },
          { key: "either", label: "Either" },
        ]}
      />
    </View>
  );
}

/**
 * Send Flare: full width, lime, a flame before the words. Disabled
 * until there is a card; while sending, a spinner and "Sending…"; on
 * success a check and "Sent" for a moment, with a success haptic. The
 * composer's own `post` already refuses a second run while one is in
 * the air; this also ignores taps while busy.
 */
export function SendButton({
  disabled,
  onPress,
}: {
  disabled: boolean;
  /** The composer's post; resolves true when the Flare went up. */
  onPress: () => Promise<boolean>;
}) {
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const busy = useRef(false);
  const pop = useSharedValue(1);
  const popStyle = useAnimatedStyle(() => ({ transform: [{ scale: pop.value }] }));
  const off = disabled || state !== "idle";

  const press = async () => {
    if (busy.current || off) return;
    busy.current = true;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    setState("sending");
    try {
      const ok = await onPress();
      if (ok) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        pop.value = withSequence(withTiming(1.03, { duration: 120 }), withTiming(1, { duration: 160 }));
        setState("sent");
        setTimeout(() => setState("idle"), 1400);
      } else {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
        setState("idle");
      }
    } finally {
      busy.current = false;
    }
  };

  return (
    <Animated.View style={popStyle}>
      <Tap
        onPress={() => void press()}
        disabled={off}
        accessibilityRole="button"
        accessibilityState={{ disabled: off, busy: state === "sending" }}
        accessibilityLabel={state === "sending" ? "Sending" : state === "sent" ? "Sent" : "Send Flare"}
        style={{
          minHeight: 54,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "center",
          gap: spacing(2),
          borderRadius: 16,
          backgroundColor: colors.accent,
          opacity: disabled && state === "idle" ? 0.4 : 1,
        }}
      >
        {state === "sending" ? (
          <ActivityIndicator color={colors.accentContrast} />
        ) : (
          <Ionicons
            name={state === "sent" ? "checkmark-circle" : "flame"}
            size={19}
            color={colors.accentContrast}
          />
        )}
        <Text style={{ color: colors.accentContrast, fontSize: 17, fontWeight: "800" }}>
          {state === "sending" ? "Sending…" : state === "sent" ? "Sent" : "Send Flare"}
        </Text>
      </Tap>
    </Animated.View>
  );
}

/* ------------------------------------------------------------------ */
/* Nearby collector matches (round two, 2026-12-22)                    */
/* ------------------------------------------------------------------ */

/**
 * Who answers this Flare, from the card pages the server already
 * builds (GET /api/v1/cards/:id/page): `holders` for a want, `hunters`
 * for an offer. The server decides who may appear (opt-in, distance,
 * blocks, privacy); this only counts them, once each by player id, so
 * a collector matching three cards is one collector.
 *
 * One read per card, kept for the life of the app session, so adding a
 * second card asks only about the second card. A newer set of cards or
 * intent supersedes an older one in flight (`generation`), so a quick
 * add, remove or switch never paints a stale answer.
 */
type PageAnswer = {
  holders: { player: CardPagePlayer }[];
  hunters: { player: CardPagePlayer }[];
  located: boolean;
} | null;
const pageCache = new Map<string, Promise<PageAnswer>>();
const MATCH_CARD_CAP = 12;

function pageFor(cardId: string): Promise<PageAnswer> {
  let hit = pageCache.get(cardId);
  if (!hit) {
    hit = getCardPage(cardId)
      .then(({ page }) => ({
        holders: page.holders ?? [],
        hunters: page.hunters ?? [],
        located: Boolean(page.located),
      }))
      .catch(() => {
        pageCache.delete(cardId);
        return null;
      });
    pageCache.set(cardId, hit);
  }
  return hit;
}

export function useMatchCollectors(cardIds: string[], intent: Intent) {
  const ids = [...new Set(cardIds)].slice(0, MATCH_CARD_CAP);
  const key = `${intent}:${ids.join("|")}`;
  const generation = useRef(0);
  const [answer, setAnswer] = useState<{ key: string; people: CardPagePlayer[]; near: boolean }>({
    key: "",
    people: [],
    near: false,
  });
  useEffect(() => {
    const mine = ++generation.current;
    if (ids.length === 0) {
      setAnswer({ key, people: [], near: false });
      return;
    }
    void Promise.all(ids.map(pageFor)).then((pages) => {
      if (mine !== generation.current) return;
      const seen = new Map<string, CardPagePlayer>();
      let near = false;
      for (const page of pages) {
        if (!page) continue;
        near = near || page.located;
        for (const entry of intent === "want" ? page.holders : page.hunters) {
          seen.set(entry.player.playerId, entry.player);
        }
      }
      setAnswer({ key, people: [...seen.values()], near });
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return answer;
}

/** The number, eased from the last one to the new one (none under Reduce Motion). */
function useEasedCount(target: number, reduce: boolean): number {
  const [shown, setShown] = useState(target);
  const from = useRef(target);
  useEffect(() => {
    if (reduce || from.current === target) {
      from.current = target;
      setShown(target);
      return;
    }
    const start = from.current;
    const began = Date.now();
    const DURATION = 380;
    const timer = setInterval(() => {
      const t = Math.min(1, (Date.now() - began) / DURATION);
      const eased = 1 - Math.pow(1 - t, 3);
      setShown(Math.round(start + (target - start) * eased));
      if (t >= 1) {
        clearInterval(timer);
        from.current = target;
      }
    }, 16);
    return () => {
      clearInterval(timer);
      from.current = target;
    };
  }, [target, reduce]);
  return shown;
}

/**
 * The banner: a lime-tinted strip, up to three faces overlapping, the
 * count in lime and the rest in white, on one line. Nothing at all with
 * no match: no "nobody yet", and the layout stays as it was.
 */
export function MatchBanner({ cardIds, intent }: { cardIds: string[]; intent: Intent }) {
  const reduce = useReducedMotion();
  const { people, near } = useMatchCollectors(cardIds, intent);
  const count = people.length;
  const shown = useEasedCount(count, reduce);

  /* Haptics: once for the first find per intent, a light tap for a new
     best, never for a drop, a repeat or a re-render (match-copy.ts). */
  const best = useRef<Record<string, number>>({});
  useEffect(() => {
    const kind = matchHaptic(best.current, intent, count);
    if (count > (best.current[intent] ?? 0)) best.current[intent] = count;
    if (kind === "success") {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    } else if (kind === "light") {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }
  }, [count, intent]);

  if (count === 0) return null;
  const words = matchLine(shown || count, intent, near);
  const faces = people.slice(0, 3);
  return (
    <Animated.View
      entering={reduce ? undefined : FadeInDown.duration(260)}
      exiting={reduce ? undefined : FadeOut.duration(160)}
      accessibilityLiveRegion="polite"
      accessibilityLabel={`${count}${matchLine(count, intent, near).rest}`}
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: spacing(2.5),
        paddingVertical: spacing(2),
        paddingHorizontal: spacing(3),
        borderRadius: 12,
        borderWidth: 1,
        borderColor: `${colors.accent}26`,
        backgroundColor: `${colors.accent}12`,
      }}
    >
      <View style={{ flexDirection: "row" }}>
        {faces.map((person, index) => (
          <Animated.View
            key={person.playerId}
            entering={reduce ? undefined : FadeInRight.delay(80 + index * 70).duration(220)}
            style={{
              marginLeft: index === 0 ? 0 : -9,
              borderRadius: 14,
              borderWidth: 1.5,
              borderColor: colors.surface,
            }}
          >
            <PlayerAvatar
              displayName={person.displayName}
              seed={person.playerId}
              avatarUrl={person.avatarUrl}
              size={24}
            />
          </Animated.View>
        ))}
      </View>
      <Text numberOfLines={1} style={{ flex: 1, color: colors.textPrimary, fontSize: 14, fontWeight: "500" }}>
        <Text style={{ color: colors.accent, fontWeight: "800", fontVariant: ["tabular-nums"] }}>
          {words.count}
        </Text>
        {words.rest}
      </Text>
    </Animated.View>
  );
}

/* ------------------------------------------------------------------ */
/* Details, off the main screen (round three, 2026-12-22)              */
/* ------------------------------------------------------------------ */

/** "Trade", "Cash", "Either": what the row says the terms are. */
export function termsWord(trade: boolean, cash: boolean): string {
  return trade && cash ? "Either" : cash ? "Cash" : "Trade";
}

/**
 * Under Send Flare, one quiet line: what is set and the way to change
 * it. "Trade · Add details ›" until something is written; then the
 * note itself, "Either · NM only ›". The founder (2026-12-22): "so
 * much text" on the composer, so terms and the note live a tap away
 * and Send stays one tap.
 */
export function DetailsRow({
  trade,
  cash,
  caption,
  onPress,
}: {
  trade: boolean;
  cash: boolean;
  caption: string;
  onPress: () => void;
}) {
  const note = caption.trim();
  return (
    <Tap
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${termsWord(trade, cash)}. ${note ? `Note: ${note}` : "Add details"}`}
      style={{
        minHeight: 44,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: spacing(1),
        paddingHorizontal: spacing(2),
      }}
    >
      <Text numberOfLines={1} style={{ flexShrink: 1, color: colors.textSecondary, fontSize: 14, fontWeight: "500" }}>
        <Text style={{ color: colors.textPrimary, fontWeight: "600" }}>{termsWord(trade, cash)}</Text>
        {` · ${note ? note : "Add details"}`}
      </Text>
      <Ionicons name="chevron-forward" size={14} color={colors.textMuted} />
    </Tap>
  );
}

/**
 * The details sheet: Trade / Cash / Either and the note, over the
 * composer. A tap off it, a pull down or a swipe from the left edge
 * closes it (sheet-swipe.tsx), the app's one way to close a sheet; what
 * was chosen is already saved to the draft as it changes.
 */
export function DetailsSheet({
  visible,
  intent,
  trade,
  cash,
  caption,
  captionMax,
  onTerms,
  onCaption,
  onClose,
}: {
  visible: boolean;
  intent: Intent;
  trade: boolean;
  cash: boolean;
  caption: string;
  captionMax: number;
  onTerms: (trade: boolean, cash: boolean) => void;
  onCaption: (next: string) => void;
  onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={{ flex: 1, justifyContent: "flex-end" }}
      >
        <Pressable
          onPress={onClose}
          accessible={false}
          style={[StyleSheet.absoluteFill, { backgroundColor: "rgba(0,0,0,0.35)" }]}
        />
        <SwipeToClose
          onClose={onClose}
          pullZone={spacing(8)}
          style={{
            backgroundColor: colors.surface,
            borderTopLeftRadius: radius.panel,
            borderTopRightRadius: radius.panel,
            borderWidth: 1,
            borderColor: colors.border,
            paddingTop: spacing(2),
            paddingHorizontal: spacing(4),
            paddingBottom: spacing(4) + insets.bottom,
            gap: spacing(4),
          }}
        >
          <View
            accessible
            accessibilityLabel="Details"
            style={{ alignSelf: "center", width: 36, height: 5, borderRadius: 3, backgroundColor: colors.borderStrong }}
          />
          <TermsSegment intent={intent} trade={trade} cash={cash} onChange={onTerms} />
          <Input
            value={caption}
            onChangeText={onCaption}
            placeholder="Condition, price, or trade details…"
            maxLength={captionMax}
            multiline
            style={{ minHeight: 44, maxHeight: 120, textAlignVertical: "top" }}
          />
        </SwipeToClose>
      </KeyboardAvoidingView>
    </Modal>
  );
}
