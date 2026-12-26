/**
 * Store days in the app: the words, and the few date helpers the
 * words need. The website's `src/lib/events/store-day-rules.ts`, word
 * for word, and tests/unit/store-days-app.test.ts holds the two
 * together.
 *
 * The founder (2026-10-09): "I miss the simplicity of just getting into
 * a room." The store is the room and a day is the time. No imports, so
 * the website's tests can read this file as it is.
 */

/** What a day room is called. The store's name is beside it everywhere. */
export const DAY_ROOM_NAME = "Open trading";

/** "2026-10-16" plus n days, in the calendar, with no clock involved. */
export function addDays(date: string, days: number): string {
  const [y, m, d] = date.split("-").map(Number);
  const next = new Date(Date.UTC(y, m - 1, d + days));
  return next.toISOString().slice(0, 10);
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const WEEKDAYS_LONG = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

/** 0 for Sunday, the index store hours use. */
function weekdayOf(date: string): number {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/** The chip: "Today", "Tomorrow", then "Fri 17". */
export function dayChipLabel(date: string, today: string): string {
  if (date === today) return "Today";
  if (date === addDays(today, 1)) return "Tomorrow";
  return `${WEEKDAYS[weekdayOf(date)]} ${Number(date.slice(8, 10))}`;
}

/** The same day in a sentence: "today", "tomorrow", "Friday". */
export function dayInWords(date: string, today: string): string {
  if (date === today) return "today";
  if (date === addDays(today, 1)) return "tomorrow";
  return WEEKDAYS_LONG[weekdayOf(date)];
}

/* ---- Words, the same on both platforms ------------------------------ */

export const PLAN_VISIT = "Plan a visit";
export const PLAN_VISIT_HINT =
  "Pick a store and a day. Everyone going that day sees who has what before you get there.";
export const WHICH_DAY = "Which day?";
export const CLOSED_THAT_DAY = "Closed";
export const PICK_A_STORE = "Pick a store";
export const SEARCH_STORES = "Search stores";
export const STORES_NEAR_YOU = "Near you";
export const STORES_YOU_FOLLOW = "Stores you follow";
export const NO_STORES_FOUND = "No stores found. Try the town or part of the name.";

/** The line under a day chip's room: "Friday Night Trades · 6 going". */
export function dayRoomLine(name: string, going: number): string {
  return going > 0 ? `${name} · ${going} going` : name;
}

/** After the tap: "You're going to Mox on Friday." */
export function goingToStoreLine(
  storeName: string,
  date: string,
  today: string,
): string {
  const when = dayInWords(date, today);
  return date === today || date === addDays(today, 1)
    ? `You're going to ${storeName} ${when}.`
    : `You're going to ${storeName} on ${when}.`;
}

export const JOIN_THE_ROOM = "Join the room";
/**
 * The store banner (2026-12-25, the declutter pass): one quiet row that
 * opens the room. The founder (2026-11-29) wanted the banner as "a
 * central point of cf --- seeing the timers in the trade room in app,
 * and the flares of what people are looking for"; the row keeps the
 * clock and the count, and the room has the rest. One name for the
 * room wherever a player sees it: "Trade room".
 */
export const TRADE_ROOM = "Trade room";

/** The banner's clock: "R3 · 31:56", or the clock alone between rounds. */
export function bannerClock(round: number | null, clock: string): string {
  return round !== null ? `R${round} · ${clock}` : clock;
}

/**
 * The banner's second line: "7 players · 22 Flares". Players only when
 * the room told a seated player who is there (null otherwise: no head
 * count for anyone outside it); Flares once the look has landed.
 */
export function bannerMeta(players: number | null, flares: number | null): string {
  const parts: string[] = [];
  if (players !== null && players > 0)
    parts.push(players === 1 ? "1 player" : `${players} players`);
  if (flares !== null) parts.push(flares === 1 ? "1 Flare" : `${flares} Flares`);
  return parts.join(" · ");
}

/** The check-in's brief word on the banner, gone after a few seconds. */
export function bannerCheckedIn(earned: number, started: number): string | null {
  const embers = earned + started;
  if (embers <= 0) return null;
  return `Checked in · +${embers} Ember${embers === 1 ? "" : "s"}`;
}
export const NOT_NOW = "Not now";
export const FIND_MY_STORE = "Find the store I'm in";
export const NO_STORE_HERE =
  "No store found right here. Scan the code on the counter instead.";
export const LOCATION_DENIED =
  "Location is off for cardflare. Scan the code on the counter instead.";

/** The store console's one control for its pin. Web only; kept for the mirror. */
export const SET_STORE_LOCATION = "Use my current location";
export const STORE_LOCATION_HINT =
  "Stand inside the store and tap this once. Players who open cardflare here are offered your room.";
export const STORE_LOCATION_SAVED = "Saved. Players here will see your room.";

/** What the server's refusals say. */
export const PLAN_REFUSALS = {
  "not-found": "That store could not be found.",
  "bad-day": "Pick a day this week.",
  closed: "The store is closed that day.",
  "day-over": "The store has closed for today.",
  "no-open-trading":
    "This store isn't taking open trading days. Check its page for nights.",
  "no-account": "Sign in to say you're going.",
  unavailable: "That didn't save. Try again in a moment.",
} as const;

export type PlanRefusal = keyof typeof PLAN_REFUSALS;

/** A refusal's words, from the code the server answered with. */
export function planRefusal(code: string): string {
  return code in PLAN_REFUSALS
    ? PLAN_REFUSALS[code as PlanRefusal]
    : PLAN_REFUSALS.unavailable;
}
