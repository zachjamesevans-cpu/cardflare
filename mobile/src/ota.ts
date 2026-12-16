import * as Updates from "expo-updates";
import { AppState } from "react-native";

/**
 * Over-the-air updates (EAS Update), quietly.
 *
 * The binary on the phone carries a JavaScript bundle. When the founder
 * publishes a newer one (`eas update --channel production`, see
 * UPDATES.md), this asks for it on launch and whenever the app comes back
 * to the front, downloads it in the background, and leaves it there. It
 * takes over on the NEXT cold start. Nothing here ever calls
 * `Updates.reloadAsync()`: reloading would throw away whatever the player
 * is in the middle of (a half-typed offer, a scan) for a fix they did not
 * ask for.
 *
 * No UI. A failed check or download is silent and is tried again the next
 * time the app comes forward. Does nothing in development (Metro serves the
 * code) or in Expo Go, or when the binary was built without an update URL
 * (`Updates.isEnabled` is false there).
 */

/** At most one check per this long, however often the app is foregrounded. */
const MIN_INTERVAL_MS = 30 * 60 * 1000;

let lastCheck = 0;
let running = false;
let started = false;

export function otaEnabled(): boolean {
  return !__DEV__ && Updates.isEnabled;
}

/** Ask once; download if there is something newer. Never reloads. */
export async function checkForOtaUpdate(now: number = Date.now()): Promise<void> {
  if (!otaEnabled()) return;
  if (running || now - lastCheck < MIN_INTERVAL_MS) return;
  running = true;
  lastCheck = now;
  try {
    const result = await Updates.checkForUpdateAsync();
    if (result.isAvailable) {
      /* Stored on the phone; applied on the next cold start. */
      await Updates.fetchUpdateAsync();
    }
  } catch {
    /* Offline, server hiccup, a check already in flight natively: try
       again on the next foreground. */
  } finally {
    running = false;
  }
}

/** Called once from App.tsx. Safe to call again; it only starts once. */
export function startOtaUpdates(): void {
  if (!otaEnabled() || started) return;
  started = true;
  void checkForOtaUpdate();
  AppState.addEventListener("change", (next) => {
    if (next === "active") void checkForOtaUpdate();
  });
}
