import AsyncStorage from "@react-native-async-storage/async-storage";
import { useEffect, useState } from "react";
import { AppState } from "react-native";

import { getProfile, type Profile } from "./api";
import type { ArtFile } from "./cosmetic-film";

/**
 * Your own face, for the tab bar's Profile button (2026-12-25): your
 * picture and the profile border you wear, animated ones included. The
 * founder: "always make that ur profile pic and if u have an animated
 * profile border", and "make sure it's saved locally ... so that the
 * second the app is opened that is the icon".
 *
 * So it is kept on the phone (AsyncStorage) and read before the first
 * screen draws (App.tsx awaits loadMyFace with the welcome gate), then
 * refreshed from the server whenever your profile is read and whenever
 * the app comes back to the front. The picture itself comes from
 * expo-image's disk cache, so it is there offline too.
 */

export interface MyFace {
  playerId: string;
  displayName: string;
  avatarUrl: string | null;
  frame: string | null;
  ring: string | null;
  ringArt: ArtFile | null;
}

const KEY = "cf_my_face";

let current: MyFace | null = null;
const listeners = new Set<(face: MyFace | null) => void>();

const same = (a: MyFace | null, b: MyFace | null) => JSON.stringify(a) === JSON.stringify(b);

function publish(next: MyFace | null): void {
  if (same(current, next)) return;
  current = next;
  for (const listener of listeners) listener(next);
}

/** Read what this phone last knew, once, before the first screen. */
export async function loadMyFace(): Promise<void> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (raw) publish(JSON.parse(raw) as MyFace);
  } catch {
    /* Nothing kept, or unreadable: the tab draws the plain glyph. */
  }
}

/** What a profile says your face is. */
export function faceOf(profile: Profile): MyFace {
  return {
    playerId: profile.playerId,
    displayName: profile.displayName,
    avatarUrl: profile.avatarUrl,
    frame: profile.equipped?.avatarFrame ?? null,
    ring: profile.wear?.ring ?? null,
    ringArt: profile.wear?.ringArt ?? null,
  };
}

/** Your own profile, read anywhere: keep its face. */
export function rememberMyFace(profile: Profile): void {
  const next = faceOf(profile);
  if (same(current, next)) return;
  publish(next);
  void AsyncStorage.setItem(KEY, JSON.stringify(next)).catch(() => {});
}

/** Signed out: nobody's face. */
export function forgetMyFace(): void {
  publish(null);
  void AsyncStorage.removeItem(KEY).catch(() => {});
}

let refreshing = false;
async function refresh(): Promise<void> {
  if (refreshing) return;
  refreshing = true;
  try {
    const { profile } = await getProfile();
    rememberMyFace(profile);
  } catch {
    /* Offline or signed out: keep what the phone has. */
  } finally {
    refreshing = false;
  }
}

/** Your face, kept current: the saved one at once, the server's after. */
export function useMyFace(): MyFace | null {
  const [face, setFace] = useState<MyFace | null>(current);
  useEffect(() => {
    listeners.add(setFace);
    setFace(current);
    void refresh();
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") void refresh();
    });
    return () => {
      listeners.delete(setFace);
      sub.remove();
    };
  }, []);
  return face;
}
