import AsyncStorage from "@react-native-async-storage/async-storage";
import { useSyncExternalStore } from "react";

/**
 * EXPERIMENT SWITCHES (UX v2 sandbox, 2026-12-17).
 *
 * One switch per experimental feature group, so the founder can compare
 * the original experience with the new one, screen by screen, on a
 * simulator or a development build. Settings → "Experiments" flips them
 * (screens/experiments.tsx).
 *
 * DEVELOPMENT BUILDS ONLY. In a TestFlight or App Store build `labFlag`
 * is false for every switch whatever is stored, and the screen that
 * flips them has no route (App.tsx registers it under __DEV__, like the
 * Design lab). Every experiment defaults to OFF, so a fresh install is
 * the original app until somebody turns something on.
 *
 * Matches are computed from data the app already reads, and the trade
 * proposal and What to bring ticks stay on the phone. The one write is
 * the existing one: a Message / Let them know button opens the direct
 * conversation (POST /api/v1/local/threads) with an unsent draft. Demo
 * mode answers that on the phone too.
 */

export const LAB_FLAGS = [
  { key: "binders", label: "Enhanced binders", line: "Header, search, matches only, multi-select, grid view" },
  { key: "feed", label: "Enhanced feed", line: "Match actions under Flares, live room strip, post labels" },
  { key: "mutual", label: "Mutual matching", line: "Who has what you want and wants what you have" },
  { key: "nearby", label: "Enhanced Nearby", line: "Sections ordered by who you should trade with" },
  { key: "events", label: "Enhanced events", line: "Match counts on events, Who's going ordered by match" },
  { key: "bring", label: "What to bring", line: "Your cards that people at an event are hunting" },
  { key: "profiles", label: "Enhanced profiles", line: "Match actions and public binders on profiles" },
  { key: "proposals", label: "Structured trade proposals", line: "Offer, counter, accept, on this phone only" },
  { key: "cosmetics", label: "Cosmetic improvements", line: "Effect intensity, hold a card to see its art" },
  { key: "polish", label: "UI polish", line: "Spacing, contrast and touch target fixes" },
] as const;

export type LabFlag = (typeof LAB_FLAGS)[number]["key"];

const KEY = "cardflare.labFlags";

/* A development build. False where there is no __DEV__ (the unit tests'
   Node), so nothing outside a dev build can switch an experiment on. */
const DEV = typeof __DEV__ !== "undefined" && __DEV__;

let state: Partial<Record<LabFlag, boolean>> = {};
let loaded = false;
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

/** Read the stored switches once, at start. */
export function loadLabFlags(): Promise<void> {
  if (!DEV || loaded) return Promise.resolve();
  return AsyncStorage.getItem(KEY)
    .then((raw) => {
      loaded = true;
      try {
        const parsed = raw ? (JSON.parse(raw) as Partial<Record<LabFlag, boolean>>) : {};
        state = parsed && typeof parsed === "object" ? parsed : {};
      } catch {
        state = {};
      }
      emit();
    })
    .catch(() => {
      loaded = true;
    });
}

function save() {
  void AsyncStorage.setItem(KEY, JSON.stringify(state)).catch(() => {});
}

/** Is this experiment on. Always false outside a development build. */
export function labFlag(flag: LabFlag): boolean {
  return DEV && state[flag] === true;
}

export function setLabFlag(flag: LabFlag, on: boolean) {
  if (!DEV) return;
  state = { ...state, [flag]: on };
  save();
  emit();
}

/** Every experiment on, or every one off (the original app). */
export function setAllLabFlags(on: boolean) {
  if (!DEV) return;
  state = Object.fromEntries(LAB_FLAGS.map((f) => [f.key, on]));
  save();
  emit();
}

/** Forget every stored switch: the original experience. */
export function resetLabFlags() {
  if (!DEV) return;
  state = {};
  void AsyncStorage.removeItem(KEY).catch(() => {});
  emit();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

let snapshotKey = "";
let snapshotValue: Partial<Record<LabFlag, boolean>> = {};
function snapshot() {
  const next = JSON.stringify(state);
  if (next !== snapshotKey) {
    snapshotKey = next;
    snapshotValue = state;
  }
  return snapshotValue;
}

/** Re-renders when any switch changes. */
export function useLabFlag(flag: LabFlag): boolean {
  const all = useSyncExternalStore(subscribe, snapshot, snapshot);
  return DEV && all[flag] === true;
}

export function useLabFlags(): Partial<Record<LabFlag, boolean>> {
  const all = useSyncExternalStore(subscribe, snapshot, snapshot);
  return DEV ? all : {};
}

/*
 * COSMETIC INTENSITY (experiment "cosmetics"): how strongly the worn
 * card effects draw over the art, 0.25 to 1. Read as 1 whenever the
 * experiment is off, so the original look is untouched.
 */
const INTENSITY_KEY = "cardflare.labCosmeticIntensity";
export const INTENSITY_STEPS = [0.25, 0.5, 0.75, 1] as const;
let intensity = 1;
const intensityListeners = new Set<() => void>();

export function loadLabIntensity(): Promise<void> {
  if (!DEV) return Promise.resolve();
  return AsyncStorage.getItem(INTENSITY_KEY)
    .then((raw) => {
      const value = Number(raw);
      if (raw && value >= 0.25 && value <= 1) {
        intensity = value;
        for (const listener of intensityListeners) listener();
      }
    })
    .catch(() => {});
}

export function setLabIntensity(value: number) {
  if (!DEV) return;
  intensity = Math.max(0.25, Math.min(1, value));
  void AsyncStorage.setItem(INTENSITY_KEY, String(intensity)).catch(() => {});
  for (const listener of intensityListeners) listener();
}

function subscribeIntensity(listener: () => void) {
  intensityListeners.add(listener);
  return () => intensityListeners.delete(listener);
}

/** The stored step, for the Experiments screen. */
export function useLabIntensitySetting(): number {
  return useSyncExternalStore(subscribeIntensity, () => intensity, () => intensity);
}

/** What a card draws with: the step while "cosmetics" is on, else 1. */
export function useLabIntensity(): number {
  const on = useLabFlag("cosmetics");
  const value = useLabIntensitySetting();
  return on ? value : 1;
}
