import { createContext, useCallback, useContext, useMemo, useRef, type ReactNode } from "react";
import type { GestureResponderEvent } from "react-native";
import Animated, {
  SensorType,
  useAnimatedReaction,
  useAnimatedSensor,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withSpring,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";

import {
  TILT_MAX_DEG,
  glareAt,
  settleToward,
  tiltFromLean,
  tiltFromPoint,
  tiltStrength,
} from "./tilt-rules";

/**
 * The showcase card you can tilt: gyro and finger (2026-12-11).
 *
 * The founder: "use the gyro in the iphones to move the card holos, and
 * make them 3d? and u can also use ur finger to move them." One source
 * per viewer (useTiltSource) reads the phone's gravity on the UI thread
 * and the finger on the card; the card it is handed (TiltCard) turns in
 * perspective, carries a glare that follows the light, and hands the
 * tilt down through TiltContext so the worn holo (WornPattern) slides
 * and catches the light too. The website's twin is
 * src/components/players/tilt-card.tsx; the numbers are tilt-rules.ts.
 *
 * The gyro is Reanimated's own sensor, already in every build: no new
 * native module and no permission prompt (iOS asks none for motion).
 * With no gyro (the simulator) the card still follows a finger.
 */

/** Where the card leans, -1 to 1 each way (tilt-rules.ts). */
export type Tilt = { x: SharedValue<number>; y: SharedValue<number> };

/** The tilt of the card being drawn, or null on every flat card. */
export const TiltContext = createContext<Tilt | null>(null);

export const useTilt = (): Tilt | null => useContext(TiltContext);

const RAD_TO_DEG = 180 / Math.PI;

/** Finger and gyro, mixed; and what a card needs to follow a finger. */
export type TiltSource = {
  tilt: Tilt;
  /** Spread onto the card's view: raw touches, so a pager still pages. */
  touch: {
    onTouchStart: (event: GestureResponderEvent) => void;
    onTouchMove: (event: GestureResponderEvent) => void;
    onTouchEnd: () => void;
    onTouchCancel: () => void;
  };
  /** True when the last touch moved the card rather than tapped it. */
  dragged: () => boolean;
  /** The card's size, so a finger's spot reads as a tilt. */
  measure: (width: number, height: number) => void;
};

export function useTiltSource(): TiltSource {
  /* The phone: gravity, iOS's own axes (x right, y up, in m/s2). */
  const gravity = useAnimatedSensor(SensorType.GRAVITY, { interval: 16 });
  const straightX = useSharedValue(0);
  const straightY = useSharedValue(0);
  const settled = useSharedValue(0);
  const gyroX = useSharedValue(0);
  const gyroY = useSharedValue(0);

  useAnimatedReaction(
    () => gravity.sensor.value,
    (g) => {
      const size = Math.hypot(g.x, g.y, g.z);
      /* No gyro (the simulator) reads all zeros: hold flat. */
      if (size < 0.5) return;
      /* Lean right (right edge down) is +x; lean back (top away) is up. */
      const leanX = Math.asin(Math.max(-1, Math.min(1, g.x / size))) * RAD_TO_DEG;
      const leanY = Math.asin(Math.max(-1, Math.min(1, g.y / size))) * RAD_TO_DEG;
      if (settled.value === 0) {
        straightX.value = leanX;
        straightY.value = leanY;
        settled.value = 1;
      } else {
        straightX.value = settleToward(straightX.value, leanX);
        straightY.value = settleToward(straightY.value, leanY);
      }
      gyroX.value = tiltFromLean(leanX - straightX.value);
      /* The top tipping away presses the top: an upward tilt. */
      gyroY.value = tiltFromLean(-(leanY - straightY.value));
    },
  );

  /* The finger, sprung so a tap does not snap. */
  const fingerX = useSharedValue(0);
  const fingerY = useSharedValue(0);
  const touching = useSharedValue(0);
  const size = useRef({ width: 1, height: 1 });
  const start = useRef<{ x: number; y: number } | null>(null);
  const moved = useRef(false);

  const x = useDerivedValue(
    () => gyroX.value * (1 - touching.value) + fingerX.value * touching.value,
  );
  const y = useDerivedValue(
    () => gyroY.value * (1 - touching.value) + fingerY.value * touching.value,
  );

  const spring = { damping: 16, stiffness: 160, mass: 0.6 };
  const follow = useCallback(
    (event: GestureResponderEvent) => {
      const { locationX, locationY } = event.nativeEvent;
      const at = tiltFromPoint(
        locationX,
        locationY,
        size.current.width,
        size.current.height,
      );
      fingerX.value = withSpring(at.x, spring);
      fingerY.value = withSpring(at.y, spring);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [fingerX, fingerY],
  );

  const release = useCallback(() => {
    start.current = null;
    fingerX.value = withSpring(0, spring);
    fingerY.value = withSpring(0, spring);
    touching.value = withTiming(0, { duration: 420 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fingerX, fingerY, touching]);

  return useMemo<TiltSource>(
    () => ({
      tilt: { x, y },
      touch: {
        onTouchStart: (event) => {
          const { pageX, pageY } = event.nativeEvent;
          start.current = { x: pageX, y: pageY };
          moved.current = false;
          touching.value = withTiming(1, { duration: 120 });
          follow(event);
        },
        onTouchMove: (event) => {
          const { pageX, pageY } = event.nativeEvent;
          if (
            start.current &&
            Math.hypot(pageX - start.current.x, pageY - start.current.y) > 8
          ) {
            moved.current = true;
          }
          follow(event);
        },
        onTouchEnd: release,
        onTouchCancel: release,
      },
      dragged: () => moved.current,
      measure: (width, height) => {
        size.current = { width, height };
      },
    }),
    [x, y, touching, follow, release],
  );
}

/** Skia, when this binary has it; the glare is skipped without it. */
type SkiaModule = typeof import("@shopify/react-native-skia");
let skia: SkiaModule | null | undefined;
function getSkia(): SkiaModule | null {
  if (skia === undefined) {
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      skia = require("@shopify/react-native-skia") as SkiaModule;
    } catch {
      skia = null;
    }
  }
  return skia;
}

/*
 * The light on a tilted card: a soft white spot where the tilt points,
 * and, on a card wearing a holo, a faint band of colour sliding across
 * it that brightens the further the card leans.
 */
const SHEEN = [
  "rgba(255,94,94,0)",
  "rgba(255,94,94,0.22)",
  "rgba(244,224,77,0.22)",
  "rgba(110,231,168,0.22)",
  "rgba(94,185,255,0.22)",
  "rgba(255,122,217,0.22)",
  "rgba(255,122,217,0)",
];

function Glare({
  tilt,
  width,
  height,
  radius,
  holo,
}: {
  tilt: Tilt;
  width: number;
  height: number;
  radius: number;
  holo: boolean;
}) {
  const S = getSkia();
  const centre = useDerivedValue(() => {
    const at = glareAt(tilt.x.value, tilt.y.value);
    return { x: at.x * width, y: at.y * height };
  });
  const glow = useDerivedValue(
    () => 0.35 + 0.65 * tiltStrength(tilt.x.value, tilt.y.value),
  );
  const sheen = useDerivedValue(
    () => 0.1 + 0.6 * tiltStrength(tilt.x.value, tilt.y.value),
  );
  const sheenStart = useDerivedValue(() => ({
    x: -width * 0.6 + tilt.x.value * width * 0.7,
    y: -height * 0.2 + tilt.y.value * height * 0.5,
  }));
  const sheenEnd = useDerivedValue(() => ({
    x: width * 1.6 + tilt.x.value * width * 0.7,
    y: height * 1.2 + tilt.y.value * height * 0.5,
  }));
  if (!S) return null;
  const { Canvas, Group, LinearGradient, RadialGradient, RoundedRect } = S;
  return (
    <Canvas
      style={{ position: "absolute", top: 0, left: 0, width, height }}
      pointerEvents="none"
    >
      {holo ? (
        <Group opacity={sheen}>
          <RoundedRect x={0} y={0} width={width} height={height} r={radius}>
            <LinearGradient start={sheenStart} end={sheenEnd} colors={SHEEN} />
          </RoundedRect>
        </Group>
      ) : null}
      <Group opacity={glow}>
        <RoundedRect x={0} y={0} width={width} height={height} r={radius}>
          <RadialGradient
            c={centre}
            r={Math.max(width, height) * 0.6}
            colors={["rgba(255,255,255,0.26)", "rgba(255,255,255,0.05)", "rgba(255,255,255,0)"]}
            positions={[0, 0.45, 1]}
          />
        </RoundedRect>
      </Group>
    </Canvas>
  );
}

/**
 * A card that leans: perspective turn, glare and holo light, all from
 * `source`. `source` null draws the card flat, as the pager's
 * neighbours are while one card has the light.
 */
export function TiltCard({
  source,
  width,
  height,
  radius,
  holo,
  children,
}: {
  source: TiltSource | null;
  width: number;
  height: number;
  /** The card's corner, so the light stays on the card. */
  radius: number;
  /** The card wears a holo: the light carries colour too. */
  holo: boolean;
  children: ReactNode;
}) {
  const still = useSharedValue(0);
  const tilt = source?.tilt ?? null;
  const tx = tilt?.x ?? still;
  const ty = tilt?.y ?? still;
  const turn = useAnimatedStyle(() => ({
    transform: [
      { perspective: 900 },
      { rotateY: `${tx.value * TILT_MAX_DEG}deg` },
      { rotateX: `${-ty.value * TILT_MAX_DEG}deg` },
    ],
  }));

  if (!source || !tilt) return <>{children}</>;
  source.measure(width, height);

  return (
    <TiltContext.Provider value={tilt}>
      <Animated.View style={[{ width, height }, turn]} {...source.touch}>
        {children}
        <Glare tilt={tilt} width={width} height={height} radius={radius} holo={holo} />
      </Animated.View>
    </TiltContext.Provider>
  );
}
