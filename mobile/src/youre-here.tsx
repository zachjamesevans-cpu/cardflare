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
  getRoom,
  getStoreHere,
  getStorePeek,
  rememberRoom,
  rememberRoomGame,
  type StoreHere,
  type StorePeek,
} from "./api";
import { requestCoords, type Coords } from "./location";
import { markArrival, openRoom } from "./open-room";
import { readRoomTimer } from "./room-timer-wire";
import {
  bannerCheckedIn,
  bannerClock,
  bannerMeta,
  FIND_MY_STORE,
  LOCATION_DENIED,
  NOT_NOW,
  NO_STORE_HERE,
  TRADE_ROOM,
} from "./store-day-copy";
import { colors, radius, spacing } from "./theme";
import { Muted, Tap } from "./ui";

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
 *   - Never joins by itself. The banner offers; a tap on its row is the
 *     only thing that walks in, and it walks in by the counter code,
 *     exactly as scanning the counter's QR does.
 *   - Being there checks in. The same look pays the day's Embers, with
 *     no button (2026-11-29), and says so on the banner for a moment.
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
    the banner should still say so (once, the moment it pays). */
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
     the +1 the banner is saying. */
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

/** How far a swipe goes before the banner is put away for the day. */
const SWIPE_AWAY = 110;
/** How long the check-in's word stays on the banner before the count returns. */
const CHECKED_IN_FOR_MS = 4000;

/**
 * Who is in the room, for a player seated in it: the room tells a seat
 * holder its roster and nobody else, so a phone outside it gets null
 * and the banner says only the Flares (no head count from away).
 */
function useRoomPlayers(store: StoreHere | null, seated: boolean): number | null {
  const [players, setPlayers] = useState<{ key: string; count: number | null } | null>(null);
  const key = store ? `${store.storeId}:${store.code}:${seated}` : null;
  useEffect(() => {
    if (!store || !seated) return;
    let live = true;
    const load = () => {
      if (AppState.currentState !== "active") return;
      getRoom(store.code)
        .then((room) => {
          const present = room.participants?.filter((p) => p.present).length;
          if (live) setPlayers({ key: `${store.storeId}:${store.code}:${seated}`, count: present ?? null });
        })
        .catch(() => {
          /* The last count stands until the next one lands. */
        });
    };
    load();
    const id = setInterval(load, PEEK_EVERY_MS);
    return () => {
      live = false;
      clearInterval(id);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return players && players.key === key ? players.count : null;
}

/**
 * The check-in's word, briefly: "Checked in · +3 Embers" for a few
 * seconds the moment the day's Embers land, then the row's own count
 * again. No pill that stays (2026-12-25, the declutter pass).
 */
/** Check-ins already said, so a remount (Feed to Rooms) does not say it twice. */
const saidCheckIns = new Set<string>();

function useCheckedInWord(paid: CheckedIn | null): string | null {
  const word = paid && paid.fresh ? bannerCheckedIn(paid.earned, paid.started) : null;
  const key = paid ? `${paid.storeId}:${paid.earned}:${paid.started}:${paid.fresh}` : null;
  const [shownFor, setShownFor] = useState<string | null>(null);
  useEffect(() => {
    if (!word || !key || saidCheckIns.has(key)) return;
    saidCheckIns.add(key);
    setShownFor(key);
    const id = setTimeout(() => setShownFor(null), CHECKED_IN_FOR_MS);
    return () => clearTimeout(id);
  }, [word, key]);
  return word && shownFor === key ? word : null;
}

/**
 * The banner at the top of the Feed and of Rooms when the phone is in
 * a store (2026-12-25, the declutter pass): ONE quiet row on charcoal.
 *
 *   ● Dragon's Lair ............ R3 · 31:56  ›
 *     7 players · 22 Flares
 *
 * The whole row opens the trade room; a sideways swipe puts it away
 * until tomorrow. The check-in says itself for a few seconds on the
 * second line and goes. The per-game clocks, the strip of cards and
 * "+2 for starting the room" that the old banner (and its lab
 * dropdown) carried are all in the room itself. Nothing at all when no
 * store is on offer.
 */
export function YoureHereBanner() {
  const navigation = useNavigation<NativeStackNavigationProp<StackParams>>();
  const store = useStoreHere();
  const checkIn = useCheckIn();
  const peek = useStorePeek(store);
  const now = useTick((peek?.timers.length ?? 0) > 0);
  const opening = useRef(false);
  const dx = useRef(new Animated.Value(0)).current;
  const paid = store && checkIn && checkIn.storeId === store.storeId ? checkIn : null;
  const players = useRoomPlayers(store, paid?.inRoom ?? false);
  const checkedInWord = useCheckedInWord(paid);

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
     flashing (2026-11-29). The guard only stops a double tap. The tap
     joins when "Automatically join trade rooms" is off, as it opens
     when it is on. */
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

  const timer = peek?.timers[0] ?? null;
  const reading = timer ? readRoomTimer(timer, now) : null;
  const clock = timer && reading ? bannerClock(timer.round, reading.clock) : null;
  const meta = bannerMeta(players, peek ? peek.flareCount : null);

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
        accessibilityRole="button"
        accessibilityLabel={[store.storeName, TRADE_ROOM, clock, checkedInWord ?? meta]
          .filter(Boolean)
          .join(", ")}
        accessibilityActions={[{ name: "dismiss", label: NOT_NOW }]}
        onAccessibilityAction={(event) => {
          if (event.nativeEvent.actionName === "dismiss") putAway();
        }}
        style={{
          gap: 2,
          borderRadius: radius.card,
          backgroundColor: colors.surface,
          paddingHorizontal: spacing(3.5),
          paddingVertical: spacing(3),
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: spacing(2) }}>
          <View
            accessibilityElementsHidden
            style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: colors.accent }}
          />
          <Text
            numberOfLines={1}
            style={{ flex: 1, color: colors.textPrimary, fontSize: 15, fontWeight: "700" }}
          >
            {store.storeName}
          </Text>
          {clock ? (
            <Text
              style={{
                color: reading?.atTime ? colors.danger : colors.textSecondary,
                fontSize: 14,
                fontWeight: "600",
                fontVariant: ["tabular-nums"],
              }}
            >
              {clock}
            </Text>
          ) : null}
          <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
        </View>
        <Text
          numberOfLines={1}
          style={{
            marginLeft: 8 + spacing(2),
            color: checkedInWord ? colors.ember : colors.textMuted,
            fontSize: 13,
            fontWeight: checkedInWord ? "600" : "400",
          }}
        >
          {checkedInWord ?? (meta || " ")}
        </Text>
      </Tap>
    </Animated.View>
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
