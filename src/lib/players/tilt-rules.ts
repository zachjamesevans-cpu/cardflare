/**
 * A showcase card you can tilt (2026-12-11).
 *
 * The founder: "what if you could use the gyro in the iphones to move
 * the card holos, and make them 3d? and u can also use ur finger to
 * move them." So the card in the showcase viewer leans with the phone
 * and follows a finger, its light and its holo moving with it.
 *
 * A tilt is two numbers from -1 to 1: x is right (+) or left (-), y is
 * down (+) or up (-). The side a tilt points at is pressed away from
 * you, like a finger pushing on that side of a real card, and that is
 * where the light lands.
 *
 * Pure, no imports, and every function a worklet: the app runs them on
 * the UI thread for every gyro reading. Twinned byte for byte at
 * mobile/src/tilt-rules.ts; tests/unit/showcase-tilt.test.ts holds the
 * two equal.
 */

/** How far the card turns at a full tilt, in degrees. */
export const TILT_MAX_DEG = 14;

/** How far the phone leans, in degrees, to tilt the card all the way. */
export const TILT_LEAN_DEG = 18;

/**
 * How quickly "straight" catches up with how the phone is held, per
 * reading (about 60 a second). Slow enough that a tilt is felt, quick
 * enough that the card settles flat a few seconds after you stop, so
 * however you hold the phone, the card starts and ends facing you.
 */
export const TILT_SETTLE = 0.012;

/** How far, in px, a holo slides across the card at a full tilt. */
export const TILT_SHIFT_PX = 12;

/** Keeps a tilt between -1 and 1. */
export function clampTilt(value: number): number {
  "worklet";
  if (!Number.isFinite(value)) return 0;
  return Math.max(-1, Math.min(1, value));
}

/** A finger at (x, y) on a card w by h: the card tilts toward it. */
export function tiltFromPoint(
  x: number,
  y: number,
  width: number,
  height: number,
): { x: number; y: number } {
  "worklet";
  if (width <= 0 || height <= 0) return { x: 0, y: 0 };
  return {
    x: clampTilt((x / width) * 2 - 1),
    y: clampTilt((y / height) * 2 - 1),
  };
}

/** One step of "straight" following how the phone is held. */
export function settleToward(straight: number, now: number): number {
  "worklet";
  return straight + (now - straight) * TILT_SETTLE;
}

/** How far the phone leans from straight, in degrees, as a tilt. */
export function tiltFromLean(degrees: number): number {
  "worklet";
  return clampTilt(degrees / TILT_LEAN_DEG);
}

/** How strongly a tilt catches the light: 0 flat, 1 at a full lean. */
export function tiltStrength(x: number, y: number): number {
  "worklet";
  return Math.min(1, Math.hypot(x, y));
}

/** The light's spot on the card, as fractions: it follows the tilt. */
export function glareAt(x: number, y: number): { x: number; y: number } {
  "worklet";
  return { x: 0.5 + clampTilt(x) * 0.45, y: 0.5 + clampTilt(y) * 0.45 };
}
