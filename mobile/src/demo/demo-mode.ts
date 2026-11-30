import AsyncStorage from "@react-native-async-storage/async-storage";

/**
 * DEMO MODE: the app answers itself, for screenshots and screen
 * recordings, and nothing it does reaches the server.
 *
 * The founder (2026-10-11): "we need a test environment though - and
 * the previous way ... made me do a whole new supabase project... surely
 * there is an 'inspect element' way of doing this so that the changes
 * don't actually hit a server", then "go, use made up people. make sure
 * they have profile pictures though. app needs to look activated on all
 * fronts. can use my own profile for some of the things such as showing
 * off trade binders and such."
 *
 * Every request the app makes goes through `call` in api.ts, and with
 * this on, `call` asks src/demo/demo-server.ts first. The screens in the
 * shot list are scripted with made-up people; every write is answered
 * on the phone and never sent; a read nobody scripted (your own
 * profile, your binders, the card catalogue) still goes to the server,
 * because reading changes nothing.
 *
 * DEVELOPMENT BUILDS AND ADMINS ONLY. In a TestFlight or App Store
 * build `demoOn()` is false whatever is stored unless the server's /me
 * said this account is a cardflare admin (the founder, 2026-11-30: "i
 * should be able to show off our app in person on my phone just like
 * demo mode works in the sim"). The switch in Settings sits behind the
 * same check, and signing out forgets both (tests/unit/app-demo-mode.test.ts).
 * It only ever changes what this phone shows: the server never trusts
 * it, and every write in it stays on the phone.
 */

const KEY = "cardflare.demoMode";
/* "yes" once a real /me said this account is an admin; gone on sign-out. */
const ADMIN_KEY = "cardflare.demoAdmin";

let on = false;
let admin = false;
let loaded: Promise<void> | null = null;

/* A development build. Read as false where there is no __DEV__ at all
   (the unit tests' Node), so nothing outside the app can switch it on. */
const DEV = typeof __DEV__ !== "undefined" && __DEV__;

/** May this phone run demo mode: a development build, or an admin. */
export function demoAllowed(): boolean {
  return DEV || admin;
}

/** Read the stored switch once; every call waits on the same read. */
export function demoReady(): Promise<void> {
  if (!loaded) {
    loaded = Promise.all([AsyncStorage.getItem(KEY), AsyncStorage.getItem(ADMIN_KEY)])
      .then(([stored, isAdmin]) => {
        on = stored === "on";
        admin = isAdmin === "yes";
      })
      .catch(() => {
        on = false;
        admin = false;
      });
  }
  return loaded;
}

/** True only where demo mode is allowed and the switch is on. */
export function demoOn(): boolean {
  return demoAllowed() && on;
}

/**
 * What a real /me said about this account (api.ts). An account that is
 * no longer an admin loses demo mode on the next redraw.
 */
export function noteAdmin(isAdmin: boolean): void {
  if (isAdmin === admin) return;
  admin = isAdmin;
  if (isAdmin) void AsyncStorage.setItem(ADMIN_KEY, "yes").catch(() => {});
  else void AsyncStorage.multiRemove([ADMIN_KEY, KEY]).catch(() => {});
}

/** Signing out: demo mode and the admin's right to it go with the account. */
export async function forgetDemo(): Promise<void> {
  on = false;
  admin = false;
  await AsyncStorage.multiRemove([KEY, ADMIN_KEY]).catch(() => {});
}

const SHOT_KEY = "cardflare.demoShot";

/**
 * A shot queued for the next launch: its number in the shot list,
 * counting from 1, read once and cleared. How a screen is reached
 * without a tap - for whoever is shooting from the Mac side.
 */
export async function takeQueuedShot(): Promise<number | null> {
  await demoReady();
  if (!demoOn()) return null;
  try {
    const value = await AsyncStorage.getItem(SHOT_KEY);
    if (value === null) return null;
    await AsyncStorage.removeItem(SHOT_KEY);
    const index = Number(value) - 1;
    return Number.isInteger(index) && index >= 0 ? index : null;
  } catch {
    return null;
  }
}

/**
 * Turn it on or off and reload, so no screen keeps data from the other
 * side of the switch.
 */
export async function setDemoMode(next: boolean): Promise<void> {
  if (!demoAllowed()) return;
  await AsyncStorage.setItem(KEY, next ? "on" : "off");
  on = next;
  /* A development build reloads the bundle, which also empties every
     module's memory. A TestFlight build cannot, so it redraws the whole
     app from the root, the way a backdrop change does (index.ts). Both
     are required here rather than at the top, so the modules that load
     api.ts in Node (the unit tests) never load React Native. */
  if (DEV) {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { DevSettings } = require("react-native") as typeof import("react-native");
    DevSettings.reload();
    return;
  }
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { redrawApp } = require("../backdrop") as typeof import("../backdrop");
  redrawApp();
}
