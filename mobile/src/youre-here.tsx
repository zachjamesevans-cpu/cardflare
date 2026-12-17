import AsyncStorage from "@react-native-async-storage/async-storage";
import { demoOn, demoReady } from "./demo/demo-mode";
import { Ionicons } from "@expo/vector-icons";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import * as Location from "expo-location";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Animated,
  AppState,
  PanResponder,
  Text,
  View,
} from "react-native";

import type { StackParams } from "../App";
import {
  checkInHere,
  getStoreHere,
  getStorePeek,
  rememberRoom,
  rememberRoomGame,
  type StoreHere,
  type StorePeek,
} from "./api";
import { checkedInChip, roomStartedLine } from "./check-in-copy";
import { EmberChip } from "./ember-burst";
import { requestCoords, type Coords } from "./location";
import { markArrival, openRoom } from "./open-room";
import { RemoteImage } from "./remote-image";
import { readRoomTimer } from "./room-timer-wire";
import {
  FIND_MY_STORE,
  LOCATION_DENIED,
  NOT_NOW,
  NO_STORE_HERE,
  JOIN_TRADE_ROOM,
  OPEN_TRADE_ROOM,
  roomPeekLine,
  youreAtLine,
} from "./store-day-copy";
import { colors, radius, spacing } from "./theme";
import { Muted, Tap } from "./ui";
import { useLabFlag } from "./lab-flags";

/**
 * You're here: the app opened inside a store, so it offers the store's
 * room. The founder (2026-10-09): "I miss the simplicity of just
 * getting into a room."
 *
 * THE RULES THIS FILE KEEPS:
 *
 *   - Never asks. The check on opening reads the position only when
 *     permission was granted before, somewhere a tap asked for it. The
 *     one place that asks is FindMyStore, a button that says what it
 *     is for.
 *   - Never joins by itself. The banner offers; a tap on it (Open trade
 *     room) is the only thing that walks in, and it walks in by the
 *     counter code, exactly as scanning the counter's QR does.
 *   - Being there checks in. The same look pays the day's Embers, with
 *     no button (2026-11-29), and says so on the banner's chip.
 *   - Foreground only, once per ten minutes, and the position goes into
 *     one request and out of memory (src/location.ts says why).
 *   - A sideways swipe (Not now, to a screen reader) is for the rest of
 *     the day at that store, kept across a relaunch so the banner does
 *     not come back on every unlock.
 */

/** How long a check stands before opening the app again checks again. */
const CHECK_EVERY_MS = 10 * 60 * 1000;

/** How long the opening check waits for a fresh fix. */
const FIX_TIMEOUT_MS = 8000;

/** storeId -> the phone's date it was waved off, "2026-10-09". */
const DISMISSED_KEY = "cf_store_here_dismissed";

let here: StoreHere | null = null;
let lastCheck = 0;
const listeners = new Set<(store: StoreHere | null) => void>();

function publish(store: StoreHere | null) {
  here = store;
  for (const listener of listeners) listener(store);
}

/** Today's check-in at the store on offer: what it paid, and whether
    the chip should still play its pop (once, the moment it pays). */
type CheckedIn = {
  storeId: string;
  earned: number;
  started: number;
  fresh: boolean;
  /** Seated by being here. False with "Automatically join trade rooms" off. */
  inRoom: boolean;
};
let checkedIn: CheckedIn | null = null;
const checkInListeners = new Set<(value: CheckedIn | null) => void>();

function publishCheckIn(value: CheckedIn) {
  /* A later look the same day answers "already", which must not undo
     the +1 the chip is showing. */
  if (checkedIn && checkedIn.storeId === value.storeId && value.earned === 0) {
    value = {
      ...checkedIn,
      started: Math.max(checkedIn.started, value.started),
      fresh: value.started > checkedIn.started,
      inRoom: value.inRoom,
    };
  }
  checkedIn = value;
  for (const listener of checkInListeners) listener(value);
}

/** The phone's own date, for "the rest of the day". */
function phoneToday(now: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

async function readDismissed(): Promise<Record<string, string>> {
  try {
    const raw = await AsyncStorage.getItem(DISMISSED_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    return parsed && typeof parsed === "object"
      ? (parsed as Record<string, string>)
      : {};
  } catch {
    return {};
  }
}

async function dismissedToday(storeId: string): Promise<boolean> {
  return (await readDismissed())[storeId] === phoneToday();
}

async function dismissForToday(storeId: string): Promise<void> {
  const today = phoneToday();
  const kept = Object.fromEntries(
    Object.entries(await readDismissed()).filter(([, day]) => day === today),
  );
  kept[storeId] = today;
  try {
    await AsyncStorage.setItem(DISMISSED_KEY, JSON.stringify(kept));
  } catch {
    /* In memory it is already gone; a relaunch may offer it once more. */
  }
}

/**
 * The position, only if permission is already ours. Never shows a
 * dialog: no request call is made here, whatever the answer.
 */
async function positionIfGranted(): Promise<Coords | null> {
  try {
    const { granted } = await Location.getForegroundPermissionsAsync();
    if (!granted) return null;
    const last = await Location.getLastKnownPositionAsync({
      maxAge: 120_000,
      requiredAccuracy: 100,
    });
    const fix =
      last ??
      (await Promise.race([
        Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), FIX_TIMEOUT_MS)),
      ]));
    return fix
      ? { latitude: fix.coords.latitude, longitude: fix.coords.longitude }
      : null;
  } catch {
    return null;
  }
}

/**
 * What the banner should offer for this answer: nothing when it was
 * waved off today. It stays up inside the store's own room too: the
 * founder (2026-11-29), the banner is "a central point of cf --- seeing
 * the timers in the trade room in app, and the flares of what people
 * are looking for."
 */
async function offerFor(store: StoreHere | null): Promise<StoreHere | null> {
  if (!store) return null;
  if (await dismissedToday(store.storeId)) return null;
  return store;
}

/**
 * Being there is the check-in. The founder (2026-11-29): "if you're
 * there and you open the app, it should just give you the embers." The
 * same position that found the store goes to the server, which checks
 * it against the pin again and pays once a day (1 Ember, 5 at an Ultra
 * store). Silent on any failure, a guest included: the next opening
 * tries again, and there is no button to fail at.
 */
async function checkInAt(position: Coords): Promise<void> {
  try {
    const result = await checkInHere(position.latitude, position.longitude);
    if (!result.store) return;
    publishCheckIn({
      storeId: result.store.id,
      earned: result.earned,
      started: result.started ?? 0,
      fresh: result.earned > 0 || (result.started ?? 0) > 0,
      /* An older server says nothing: it seated everyone. */
      inRoom: result.inRoom ?? true,
    });
  } catch {
    /* Signed out, offline or throttled: nothing to show. */
  }
}

/**
 * The check as the app comes to the front: App.tsx calls it at launch
 * and on every return to the foreground. Throttled to once per ten
 * minutes; a silent no when permission was never given.
 */
export async function checkStoreHere(): Promise<void> {
  /* Demo mode: Dragon's Lair is always here, wherever the phone is, so
     the banner and its room can be shown off anywhere (2026-11-30: "need
     to be able to see that room at all times as a banner"). Every call
     is answered on the phone (src/demo/demo-server.ts). */
  await demoReady();
  if (demoOn()) {
    try {
      const { store } = await getStoreHere(0, 0);
      publish(store);
      await checkInAt({ latitude: 0, longitude: 0 });
    } catch {
      /* Nothing to show. */
    }
    return;
  }
  /* Demo mode just went off: its store goes, and the real check runs now. */
  if (here?.storeId === "demo-store-lair") {
    publish(null);
    lastCheck = 0;
  }
  const now = Date.now();
  if (now - lastCheck < CHECK_EVERY_MS) return;
  lastCheck = now;

  const position = await positionIfGranted();
  if (!position) return;
  try {
    const { store } = await getStoreHere(position.latitude, position.longitude);
    publish(await offerFor(store));
    /* At a store this checks in; anywhere, it takes you out of rooms
       you have walked away from (src/lib/stores/leave-away.ts). */
    await checkInAt(position);
  } catch {
    /* Throttled or offline: the next opening tries again. */
    lastCheck = 0;
  }
}

/** The store on offer, as it changes. */
export function useStoreHere(): StoreHere | null {
  const [store, setStore] = useState<StoreHere | null>(here);
  useEffect(() => {
    listeners.add(setStore);
    setStore(here);
    return () => {
      listeners.delete(setStore);
    };
  }, []);
  return store;
}

function useCheckIn(): CheckedIn | null {
  const [value, setValue] = useState<CheckedIn | null>(checkedIn);
  useEffect(() => {
    checkInListeners.add(setValue);
    setValue(checkedIn);
    return () => {
      checkInListeners.delete(setValue);
    };
  }, []);
  return value;
}

/** How often the banner looks into the room while it is on screen. */
const PEEK_EVERY_MS = 20_000;

/** The room behind the banner, refreshed while it shows. */
function useStorePeek(store: StoreHere | null): StorePeek | null {
  const [peek, setPeek] = useState<{ key: string; peek: StorePeek } | null>(null);
  const key = store ? `${store.storeId}:${store.code}` : null;
  useEffect(() => {
    if (!store) return;
    let live = true;
    let wake: ReturnType<typeof setTimeout> | null = null;
    const load = () => {
      if (AppState.currentState !== "active") return;
      getStorePeek(store.storeId, store.code)
        .then((next) => {
          if (!live) return;
          setPeek({ key: `${store.storeId}:${store.code}`, peek: next });
          /* Demo mode's clocks start again at zero: look again the
             moment the next one runs out, not up to 20 seconds later. */
          if (demoOn()) {
            const soonest = Math.min(
              ...next.timers.map((t) => (t.endsAt ? Date.parse(t.endsAt) : Infinity)),
            );
            if (wake) clearTimeout(wake);
            if (Number.isFinite(soonest)) {
              wake = setTimeout(load, Math.max(0, soonest - Date.now()) + 300);
            }
          }
        })
        .catch(() => {
          /* The last look stands until the next one lands. */
        });
    };
    load();
    const id = setInterval(load, PEEK_EVERY_MS);
    return () => {
      live = false;
      clearInterval(id);
      if (wake) clearTimeout(wake);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return peek && peek.key === key ? peek.peek : null;
}

/** The phone's own second, while there is a clock to move. */
function useTick(running: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [running]);
  return now;
}

const THUMB_WIDTH = 50;
const THUMB_GAP = 6;
/** How far a swipe goes before the banner is put away for the day. */
const SWIPE_AWAY = 110;

/**
 * The banner at the top of the Feed and of Rooms when the phone is in
 * a store: the store and the day's Embers, the tournament clocks, the
 * cards people there are looking for, and the door. The whole banner
 * opens the room; a sideways swipe puts it away until tomorrow.
 * Nothing at all when no store is on offer.
 */
export function YoureHereBanner() {
  const navigation = useNavigation<NativeStackNavigationProp<StackParams>>();
  const store = useStoreHere();
  const checkIn = useCheckIn();
  const peek = useStorePeek(store);
  const now = useTick((peek?.timers.length ?? 0) > 0);
  const opening = useRef(false);
  const [stripWidth, setStripWidth] = useState(0);
  const dx = useRef(new Animated.Value(0)).current;
  /* Experiment "feed" (src/lab-flags.ts): one line until it is opened. */
  const labFeed = useLabFlag("feed");
  const [labOpen, setLabOpen] = useState(false);
  const compact = labFeed && !labOpen;

  const putAway = () => {
    const current = here;
    publish(null);
    dx.setValue(0);
    if (current) void dismissForToday(current.storeId);
  };

  const pan = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponderCapture: (_, g) =>
          Math.abs(g.dx) > 12 && Math.abs(g.dx) > Math.abs(g.dy) * 1.5,
        onPanResponderMove: Animated.event([null, { dx }], { useNativeDriver: false }),
        onPanResponderRelease: (_, g) => {
          if (Math.abs(g.dx) > SWIPE_AWAY || Math.abs(g.vx) > 0.8) {
            Animated.timing(dx, {
              toValue: Math.sign(g.dx || 1) * 480,
              duration: 180,
              useNativeDriver: false,
            }).start(putAway);
          } else {
            Animated.spring(dx, { toValue: 0, useNativeDriver: false }).start();
          }
        },
        onPanResponderTerminate: () => {
          Animated.spring(dx, { toValue: 0, useNativeDriver: false }).start();
        },
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  if (!store) return null;

  /* The scanner's door: remember the counter code, clear any game
     scope (the counter code is universal), then the Room joins it. */
  /* A ref, not state: opening the room takes milliseconds, and a
     dimmed button with a spinner for that long read as the words
     flashing (2026-11-29). The guard only stops a double tap. */
  const joinTheRoom = async () => {
    if (opening.current) return;
    opening.current = true;
    try {
      await rememberRoom(store.code);
      await rememberRoomGame(null);
      /* Matched to the store's pin: the phone is in the shop. */
      markArrival(store.code);
      openRoom(navigation);
    } catch {
      /* The keychain refused; the banner stays for another tap. */
    } finally {
      opening.current = false;
    }
  };

  const paid = checkIn && checkIn.storeId === store.storeId ? checkIn : null;
  /* "Join trade room" when the check-in did not seat you: "Automatically
     join trade rooms" is off. The tap joins, as Open does (2026-11-29). */
  const door = paid && !paid.inRoom ? JOIN_TRADE_ROOM : OPEN_TRADE_ROOM;
  const timers = (peek?.timers ?? []).slice(0, 2);
  const cards = peek?.cards ?? [];
  const fits = Math.max(1, Math.floor((stripWidth + THUMB_GAP) / (THUMB_WIDTH + THUMB_GAP)));
  const total = peek?.flareCount ?? 0;
  /* The last slot says how many more when they do not all fit. */
  const shown = total > fits ? cards.slice(0, fits - 1) : cards.slice(0, fits);
  const extra = total - shown.length;
  /* The slots share the row exactly, so the strip ends at the edge. */
  const thumb = stripWidth > 0 ? (stripWidth - THUMB_GAP * (fits - 1)) / fits : THUMB_WIDTH;

  return (
    <Animated.View
      {...pan.panHandlers}
      style={{
        transform: [{ translateX: dx }],
        opacity: dx.interpolate({
          inputRange: [-240, 0, 240],
          outputRange: [0.3, 1, 0.3],
          extrapolate: "clamp",
        }),
      }}
    >
      <Tap
        onPress={() => void joinTheRoom()}
        accessibilityLabel={`${youreAtLine(store.storeName)}. ${door}`}
        accessibilityActions={[{ name: "dismiss", label: NOT_NOW }]}
        onAccessibilityAction={(event) => {
          if (event.nativeEvent.actionName === "dismiss") putAway();
        }}
        style={{
          gap: spacing(2.5),
          borderRadius: radius.card,
          borderWidth: 1,
          borderColor: colors.accent,
          backgroundColor: colors.surface,
          padding: spacing(3),
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: spacing(2) }}>
          <Ionicons name="storefront" size={18} color={colors.accent} />
          <Text
            numberOfLines={1}
            style={{ flex: 1, color: colors.textPrimary, fontSize: 15, fontWeight: "800" }}
          >
            {youreAtLine(store.storeName)}
          </Text>
          {paid ? (
            <EmberChip
              key={`${paid.storeId}:${paid.earned}:${paid.started}:${paid.fresh}`}
              earned={paid.earned + paid.started}
              fresh={paid.fresh}
              label={checkedInChip(paid.earned + paid.started)}
            />
          ) : null}
          {labFeed ? (
            <Tap
              onPress={() => setLabOpen(!labOpen)}
              accessibilityRole="button"
              accessibilityLabel={labOpen ? "Show less" : "Show more"}
              hitSlop={10}
              style={{ width: 28, height: 28, alignItems: "center", justifyContent: "center" }}
            >
              <Ionicons name={labOpen ? "chevron-up" : "chevron-down"} size={18} color={colors.textSecondary} />
            </Tap>
          ) : null}
        </View>
        {compact ? (
          <LabRoomLine
            timer={timers[0] ? readRoomTimer(timers[0], now) : null}
            round={timers[0]?.round ?? null}
            flares={peek?.flareCount ?? null}
            door={door}
          />
        ) : null}
        {!compact && paid && paid.started > 0 ? (
          <Text style={{ color: colors.ember, fontSize: 12, fontWeight: "700" }}>
            {roomStartedLine(paid.started)}
          </Text>
        ) : null}

        {/* The wall's clocks, for whoever stepped away from it. */}
        {(compact ? [] : timers).map((wire) => {
          const reading = readRoomTimer(wire, now);
          return (
            <View
              key={wire.id}
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: spacing(2),
                borderRadius: radius.control,
                backgroundColor: colors.elevated,
                paddingHorizontal: spacing(2.5),
                paddingVertical: spacing(1.5),
              }}
            >
              <Ionicons
                name="timer-outline"
                size={15}
                color={reading.atTime ? colors.danger : colors.textSecondary}
              />
              <Text
                numberOfLines={1}
                style={{ flex: 1, color: colors.textPrimary, fontSize: 13, fontWeight: "700" }}
              >
                {wire.gameName}
                <Text style={{ color: colors.textMuted, fontWeight: "500" }}>
                  {wire.round !== null ? ` · Round ${wire.round}` : ""}
                  {` · ${reading.label}`}
                </Text>
              </Text>
              <Text
                style={{
                  color: reading.atTime ? colors.danger : colors.textPrimary,
                  fontSize: 17,
                  fontWeight: "800",
                  fontVariant: ["tabular-nums"],
                }}
              >
                {reading.clock}
              </Text>
            </View>
          );
        })}

        {/* What people here are looking for. */}
        <View style={{ gap: spacing(1.5), display: compact ? "none" : "flex" }}>
          <Text style={{ color: colors.textSecondary, fontSize: 12, fontWeight: "600" }}>
            {peek ? roomPeekLine(peek.flareCount) : " "}
          </Text>
          {cards.length > 0 ? (
            <View
              onLayout={(event) => setStripWidth(event.nativeEvent.layout.width)}
              style={{ flexDirection: "row", gap: THUMB_GAP }}
            >
              {shown.map((card) => (
                <View
                  key={card.id}
                  style={{
                    width: thumb,
                    aspectRatio: 63 / 88,
                    borderRadius: 4,
                    overflow: "hidden",
                    backgroundColor: colors.elevated,
                    borderWidth: card.intent === "showcase" ? 1 : 0,
                    borderColor: colors.accent,
                  }}
                >
                  {card.imageUrl ? (
                    <RemoteImage
                      uri={card.imageUrl}
                      contentFit="contain"
                      accessibilityLabel={card.cardName}
                      style={{ width: "100%", height: "100%" }}
                    />
                  ) : (
                    <Text
                      numberOfLines={4}
                      style={{ color: colors.textMuted, fontSize: 8, padding: 3 }}
                    >
                      {card.cardName}
                    </Text>
                  )}
                </View>
              ))}
              {extra > 0 ? (
                <View
                  style={{
                    width: thumb,
                    aspectRatio: 63 / 88,
                    borderRadius: 4,
                    alignItems: "center",
                    justifyContent: "center",
                    backgroundColor: colors.elevated,
                  }}
                >
                  <Text style={{ color: colors.textPrimary, fontSize: 13, fontWeight: "800" }}>
                    {`+${extra}`}
                  </Text>
                </View>
              ) : null}
            </View>
          ) : (
            <View onLayout={(event) => setStripWidth(event.nativeEvent.layout.width)} />
          )}
        </View>

        <View
          style={{
            display: compact ? "none" : "flex",
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "center",
            gap: spacing(1.5),
            borderRadius: 999,
            backgroundColor: colors.accent,
            paddingVertical: spacing(2),
          }}
        >
          <Text style={{ color: colors.accentContrast, fontSize: 14, fontWeight: "800" }}>
            {door}
          </Text>
          <Ionicons name="arrow-forward" size={15} color={colors.accentContrast} />
        </View>
      </Tap>
    </Animated.View>
  );
}

/**
 * The banner closed (experiment "feed"): the round clock, how many
 * Flares are in the room, and the door, on one line. The whole banner
 * still opens the room; the chevron opens the full banner. A personal
 * match count needs the peek's cards to carry their card ids, which
 * they do not yet (src/lib/stores/store-peek.ts).
 */
function LabRoomLine({
  timer,
  round,
  flares,
  door,
}: {
  timer: { clock: string; atTime: boolean } | null;
  round: number | null;
  flares: number | null;
  door: string;
}) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: spacing(2) }}>
      {timer ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: spacing(1) }}>
          <Ionicons name="timer-outline" size={14} color={timer.atTime ? colors.danger : colors.textSecondary} />
          <Text
            style={{
              color: timer.atTime ? colors.danger : colors.textPrimary,
              fontSize: 14,
              fontWeight: "800",
              fontVariant: ["tabular-nums"],
            }}
          >
            {round !== null ? `R${round} ${timer.clock}` : timer.clock}
          </Text>
        </View>
      ) : null}
      <Text numberOfLines={1} style={{ flex: 1, color: colors.textSecondary, fontSize: 13 }}>
        {flares !== null ? `${flares} ${flares === 1 ? "Flare" : "Flares"}` : ""}
      </Text>
      <Text style={{ color: colors.accent, fontSize: 13, fontWeight: "800" }}>{door}</Text>
      <Ionicons name="chevron-forward" size={14} color={colors.accent} />
    </View>
  );
}

/**
 * For a phone that never gave its position: one small button on Rooms
 * that asks, from a tap, and then looks. Found puts the banner up
 * (and undoes a Not now, because this tap asked); none and refused
 * each say so, with the counter's QR as the way in either way.
 */
export function FindMyStore() {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  const find = async () => {
    if (busy) return;
    setBusy(true);
    setNote(null);
    try {
      const outcome = await requestCoords();
      if (outcome.status !== "granted") {
        setNote(LOCATION_DENIED);
        return;
      }
      /* The ask's fix may be a coarse one from a while ago; a store is
         a hundred and fifty metres across, so a closer one if it comes. */
      const position = (await positionIfGranted()) ?? outcome.coords;
      const { store } = await getStoreHere(position.latitude, position.longitude);
      lastCheck = Date.now();
      if (!store) {
        setNote(NO_STORE_HERE);
        return;
      }
      publish(store);
      await checkInAt(position);
    } catch {
      setNote(NO_STORE_HERE);
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ gap: spacing(1.5), alignItems: "flex-start" }}>
      <Tap
        onPress={() => void find()}
        disabled={busy}
        accessibilityLabel={FIND_MY_STORE}
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: spacing(1.5),
          borderRadius: 999,
          borderWidth: 1,
          borderColor: colors.border,
          backgroundColor: colors.elevated,
          paddingHorizontal: spacing(3),
          paddingVertical: spacing(1.5),
          opacity: busy ? 0.7 : 1,
        }}
      >
        {busy ? (
          <ActivityIndicator size="small" color={colors.textPrimary} />
        ) : (
          <Ionicons name="location-outline" size={14} color={colors.textPrimary} />
        )}
        <Text style={{ color: colors.textPrimary, fontSize: 13, fontWeight: "600" }}>
          {FIND_MY_STORE}
        </Text>
      </Tap>
      {note ? <Muted>{note}</Muted> : null}
    </View>
  );
}
