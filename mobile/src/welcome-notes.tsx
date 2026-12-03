import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { useEffect, useState, type ReactNode } from "react";
import { Modal, Pressable, ScrollView, Text, View } from "react-native";
import Animated, {
  Easing,
  FadeInDown,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
} from "react-native-reanimated";

import AsyncStorage from "@react-native-async-storage/async-storage";

import { markWelcomeSeen } from "./api";
import { cachedPlayerId } from "./cache";
import { SPARKS, Spark, useCountUp } from "./ember-burst";
import { FloatBackdrop } from "./float-backdrop";
import {
  FOUNDER_NOTE_BODY,
  FOUNDER_NOTE_GO,
  FOUNDER_NOTE_LEAD,
  FOUNDER_NOTE_ROLE,
  FOUNDER_NOTE_SIGN,
  FOUNDER_NOTE_TITLE,
} from "./intro-copy";
import { WELCOME_START, WELCOME_TITLE, welcomeAmountLine, welcomeBody } from "./shop-rules";
import { colors, radius, spacing } from "./theme";
import { Button } from "./ui";

/**
 * A new player's two once-only notes (2026-12-05): the shop's welcome
 * popup and the Feed's founder note. Whether each is owed comes from
 * the server (the shop's `welcome`, /me's `founderNote`), which keeps
 * "seen" on the account, so closing one on the website closes it here
 * too. The website draws the same two
 * (src/components/onboarding/welcome-notes.tsx), same words.
 */

const EASE = Easing.bezier(0.22, 1, 0.36, 1);

/*
 * Seen, remembered on this phone too, per account. The server keeps it
 * on the account, but build 121 showed the shop popup on every visit
 * (the founder: "make sure the 150 embers intro message doesn't appear
 * every time"), so a lost or failed save must never bring a note back.
 * A note already seen here is closed quietly and the server is told
 * again.
 */
type Note = "shop" | "founder-note";
const seenKey = (note: Note, playerId: string) => `cf.note-seen.${note}.${playerId}`;

async function seenHere(note: Note): Promise<boolean> {
  try {
    const playerId = await cachedPlayerId();
    return playerId ? (await AsyncStorage.getItem(seenKey(note, playerId))) === "1" : false;
  } catch {
    return false;
  }
}

async function rememberSeen(note: Note): Promise<void> {
  try {
    const playerId = await cachedPlayerId();
    if (playerId) await AsyncStorage.setItem(seenKey(note, playerId), "1");
  } catch {
    /* The server's copy still counts. */
  }
  await markWelcomeSeen(note).catch(() => {});
}

/** Whether this phone already closed `note` for this account; null while checking. */
function useSeenHere(note: Note): boolean | null {
  const [seen, setSeen] = useState<boolean | null>(null);
  useEffect(() => {
    let live = true;
    void seenHere(note).then((value) => {
      if (!live) return;
      setSeen(value);
      /* Shown again by a stale server: tell it once more. */
      if (value) void markWelcomeSeen(note).catch(() => {});
    });
    return () => {
      live = false;
    };
  }, [note]);
  return seen;
}

/** One centred card on the blur every overlay floats on. */
function NoteModal({
  visible,
  onClose,
  onShow,
  children,
}: {
  visible: boolean;
  onClose: () => void;
  onShow?: () => void;
  children: ReactNode;
}) {
  return (
    <Modal visible={visible} transparent animationType="fade" onShow={onShow} onRequestClose={onClose}>
      <FloatBackdrop />
      <Pressable
        onPress={onClose}
        accessibilityLabel="Close"
        style={{ flex: 1, justifyContent: "center", paddingHorizontal: spacing(6) }}
      >
        {/* Taps on the card stay on the card. */}
        <Pressable
          onPress={() => {}}
          style={{
            alignItems: "center",
            gap: spacing(4),
            borderRadius: radius.panel,
            borderWidth: 1,
            borderColor: colors.border,
            backgroundColor: colors.surface,
            paddingHorizontal: spacing(6),
            paddingTop: spacing(7),
            paddingBottom: spacing(6),
            maxHeight: "86%",
          }}
        >
          {children}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

/**
 * The shop's welcome popup, the first time a player the welcome gift
 * was paid to opens the shop: the flame pops with its sparks, as a
 * trade's burst does, and the Embers count up to the gift.
 */
export function WelcomeShopPopup({ amount, onClose }: { amount: number; onClose: () => void }) {
  const [open, setOpen] = useState(true);
  const [shown, setShown] = useState(false);
  const seen = useSeenHere("shop");
  const close = () => {
    setOpen(false);
    void rememberSeen("shop");
    onClose();
  };
  return (
    <NoteModal visible={open && seen === false} onClose={close} onShow={() => setShown(true)}>
      <Text style={{ color: colors.textPrimary, fontSize: 22, fontWeight: "800", textAlign: "center" }}>
        {WELCOME_TITLE}
      </Text>
      {/* Played once the fade has finished, or it is spent behind it. */}
      {shown ? <Burst amount={amount} /> : <View style={{ height: 96 + 56 }} />}
      <Text style={{ color: colors.textSecondary, fontSize: 15, lineHeight: 21, textAlign: "center" }}>
        {welcomeBody(amount)}
      </Text>
      <View style={{ alignSelf: "stretch" }}>
        <Button label={WELCOME_START} onPress={close} />
      </View>
    </NoteModal>
  );
}

function Burst({ amount }: { amount: number }) {
  const counted = useCountUp(amount);
  const pop = useSharedValue(0.3);
  const ring = useSharedValue(0);
  const fly = useSharedValue(0);
  useEffect(() => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    pop.value = withSequence(
      withTiming(1.18, { duration: 290, easing: EASE }),
      withTiming(1, { duration: 230, easing: EASE }),
    );
    ring.value = withDelay(120, withTiming(1, { duration: 900, easing: EASE }));
    fly.value = withDelay(140, withTiming(1, { duration: 800, easing: EASE }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const popStyle = useAnimatedStyle(() => ({
    opacity: Math.min(1, pop.value * 2),
    transform: [{ scale: pop.value }],
  }));
  const ringStyle = useAnimatedStyle(() => ({
    opacity: 0.9 * (1 - ring.value),
    transform: [{ scale: 0.2 + ring.value * 2.2 }],
  }));
  return (
    <View style={{ alignItems: "center", gap: spacing(2) }}>
      <View style={{ width: 96, height: 96, alignItems: "center", justifyContent: "center" }}>
        <Animated.View
          style={[
            {
              position: "absolute",
              width: 96,
              height: 96,
              borderRadius: 48,
              borderWidth: 2,
              borderColor: colors.ember,
            },
            ringStyle,
          ]}
        />
        {Array.from({ length: SPARKS }, (_, index) => (
          <Spark key={index} index={index} fly={fly} />
        ))}
        <Animated.View
          style={[
            {
              width: 80,
              height: 80,
              borderRadius: 40,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: "rgba(255,138,61,0.16)",
              borderWidth: 1,
              borderColor: "rgba(255,138,61,0.5)",
              shadowColor: colors.ember,
              shadowOpacity: 0.8,
              shadowRadius: 24,
              shadowOffset: { width: 0, height: 0 },
            },
            popStyle,
          ]}
        >
          <Ionicons name="flame" size={42} color={colors.ember} />
        </Animated.View>
      </View>
      <Animated.View
        entering={FadeInDown.delay(220).duration(420)}
        accessible
        accessibilityLabel={welcomeAmountLine(amount)}
        style={{ flexDirection: "row", alignItems: "baseline", gap: spacing(2) }}
      >
        <Text
          style={{
            color: colors.textPrimary,
            fontSize: 40,
            fontWeight: "800",
            fontVariant: ["tabular-nums"],
          }}
        >
          {`+${counted}`}
        </Text>
        <Text style={{ color: colors.ember, fontSize: 22, fontWeight: "700" }}>Embers</Text>
      </Animated.View>
    </View>
  );
}

/** The founder's note itself: his words, signed, one button. */
export function FounderNote({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  return (
    <NoteModal visible={visible} onClose={onClose}>
      {/* A heart in CardFlare green, in the same soft ring the welcome
          popup puts its flame in. */}
      <View
        style={{
          width: 64,
          height: 64,
          borderRadius: 32,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: colors.accentTint,
          borderWidth: 1,
          borderColor: colors.accentMuted,
          shadowColor: colors.accent,
          shadowOpacity: 0.45,
          shadowRadius: 18,
          shadowOffset: { width: 0, height: 0 },
        }}
      >
        <Ionicons name="heart" size={30} color={colors.accent} />
      </View>
      <Text style={{ color: colors.textPrimary, fontSize: 24, fontWeight: "800", textAlign: "center" }}>
        {FOUNDER_NOTE_TITLE}
      </Text>
      <ScrollView style={{ alignSelf: "stretch", flexGrow: 0 }}>
        <View style={{ gap: spacing(3) }}>
          <Text style={{ color: colors.textPrimary, fontSize: 17, fontWeight: "600", lineHeight: 25, textAlign: "center" }}>
            {FOUNDER_NOTE_LEAD}
          </Text>
          <Text style={{ color: colors.textSecondary, fontSize: 16, lineHeight: 25, textAlign: "center" }}>
            {FOUNDER_NOTE_BODY}
            {/* Text presentation, so it takes the brand green rather than
                the emoji's own. */}
            <Text style={{ color: colors.accent, fontWeight: "800" }}>{" \u2665\uFE0E"}</Text>
          </Text>
        </View>
      </ScrollView>
      <View
        style={{
          alignSelf: "stretch",
          alignItems: "center",
          gap: 3,
          paddingTop: spacing(3),
          borderTopWidth: 1,
          borderTopColor: colors.border,
        }}
      >
        <Text style={{ color: colors.textPrimary, fontSize: 18, fontWeight: "700", fontStyle: "italic" }}>
          {FOUNDER_NOTE_SIGN}
        </Text>
        <Text
          style={{
            color: colors.textMuted,
            fontSize: 11,
            fontWeight: "700",
            letterSpacing: 1.2,
            textTransform: "uppercase",
          }}
        >
          {FOUNDER_NOTE_ROLE}
        </Text>
      </View>
      <View style={{ alignSelf: "stretch" }}>
        <Button label={FOUNDER_NOTE_GO} onPress={onClose} />
      </View>
    </NoteModal>
  );
}

/**
 * On the Feed, once: the founder's note for a new player, closed for
 * good on the account. `owed` is /me's `founderNote`; `focused` keeps it
 * off a Flare composer the intro opened over the Feed, so it waits for
 * the Feed itself. `onClosed` lets the Feed's spotlight go next.
 */
export function FounderNoteOnFeed({
  owed,
  focused,
  onClosed,
}: {
  owed: boolean;
  focused: boolean;
  onClosed: () => void;
}) {
  const [closed, setClosed] = useState(false);
  const seen = useSeenHere("founder-note");
  /* Already closed on this phone: the Feed's next step may go. */
  useEffect(() => {
    if (owed && seen) onClosed();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [owed, seen]);
  return (
    <FounderNote
      visible={owed && focused && !closed && seen === false}
      onClose={() => {
        setClosed(true);
        void rememberSeen("founder-note");
        onClosed();
      }}
    />
  );
}
