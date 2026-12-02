/**
 * A store's page, the words and the small rules both platforms draw
 * (2026-12-01): the founder, "click on dragon's lair ... and see a fully
 * fleshed out page. maybe tabs for events and the feed?". The app's
 * mobile/src/store-page-copy.ts is this file word for word
 * (tests/unit/store-page.test.ts).
 */

export type StoreTab = "events" | "posts" | "about";

export const STORE_TABS: { id: StoreTab; label: string }[] = [
  { id: "posts", label: "Posts" },
  { id: "events", label: "Events" },
  { id: "about", label: "About" },
];

/** Posts first, unless the store has never posted: then Events. */
export function firstStoreTab(postCount: number): StoreTab {
  return postCount > 0 ? "posts" : "events";
}

export function isStoreTab(value: unknown): value is StoreTab {
  return value === "events" || value === "posts" || value === "about";
}

/** A number under this is not shown: a new shop never reads "0 trades". */
export const STAT_FLOOR = 10;

export const DIRECTIONS = "Directions";
export const SHARE = "Share";
export const NO_POSTS = "No posts yet.";
export const TRADE_ROOM_OPEN = "Trade room open";
/* The tabs, posts first (2026-12-01). */
export const STORE_TAB_ICONS = {
  posts: "megaphone-outline",
  events: "calendar-outline",
  about: "information-circle-outline",
} as const;
/* From away, the room shows only what people want (2026-12-01): who is
   there and what they carry stays inside the shop. */
export const ROOM_AT_THE_STORE = "Open the room from the app when you're at the store.";
export const OPEN_TRADE_ROOM = "Open trade room";

function compact(n: number): string {
  if (n >= 1000) return `${(Math.round(n / 100) / 10).toString().replace(/\.0$/, "")}k`;
  return String(n);
}

/** "1.2k followers · 312 trades here · 48 nights", only the numbers worth saying. */
export function statsLine(stats: {
  followers: number;
  trades: number;
  nights: number;
}): string | null {
  const parts: string[] = [];
  if (stats.followers >= STAT_FLOOR)
    parts.push(`${compact(stats.followers)} followers`);
  if (stats.trades >= STAT_FLOOR) parts.push(`${compact(stats.trades)} trades here`);
  if (stats.nights >= STAT_FLOOR) parts.push(`${compact(stats.nights)} nights`);
  return parts.length > 0 ? parts.join(" · ") : null;
}

/** "Kaito, Maya + 40 others call this their local". */
export function regularsLine(names: string[], total: number): string | null {
  if (total <= 0) return null;
  const shown = names.slice(0, 2);
  const others = Math.max(0, total - shown.length);
  if (shown.length === 0) {
    return `${total} ${total === 1 ? "player calls" : "players call"} this their local`;
  }
  const who = shown.join(", ");
  if (others === 0)
    return `${who} ${shown.length === 1 ? "calls" : "call"} this their local`;
  return `${who} + ${others} ${others === 1 ? "other" : "others"} call this their local`;
}

/** Maps, from the address alone: a store's coordinates never leave the server. */
export function directionsUrl(address: string, apple: boolean): string {
  const q = encodeURIComponent(address);
  return apple
    ? `https://maps.apple.com/?q=${q}`
    : `https://www.google.com/maps/search/?api=1&query=${q}`;
}

/**
 * Weekly nights drawn once (2026-12-01): "Friday Locals" on the calendar
 * four Fridays running is one row, "Every Friday", showing the next.
 * A name seen once stays a dated row. Order is the soonest first.
 */
export function groupNights<T extends { name: string; startsAt: string }>(
  nights: T[],
  timeZone: string,
): { night: T; every: string | null }[] {
  const weekday = (iso: string) =>
    new Intl.DateTimeFormat("en-US", { weekday: "long", timeZone }).format(
      new Date(iso),
    );
  const byName = new Map<string, T[]>();
  for (const night of nights)
    byName.set(night.name, [...(byName.get(night.name) ?? []), night]);
  const out: { night: T; every: string | null }[] = [];
  const seen = new Set<string>();
  for (const night of nights) {
    if (seen.has(night.name)) continue;
    seen.add(night.name);
    const same = byName.get(night.name) ?? [night];
    const days = new Set(same.map((entry) => weekday(entry.startsAt)));
    out.push({
      night,
      every:
        same.length > 1 && days.size === 1 ? `Every ${weekday(night.startsAt)}` : null,
    });
  }
  return out;
}

/** "9 pm", "9:30 pm": the way a sign on the door says it. */
function clock(time: string): string {
  const [h, m] = time.split(":").map(Number);
  const suffix = h >= 12 ? "pm" : "am";
  const hour = h % 12 === 0 ? 12 : h % 12;
  return m === 0
    ? `${hour} ${suffix}`
    : `${hour}:${String(m).padStart(2, "0")} ${suffix}`;
}

/**
 * "Open now · closes 9 pm", "Closed · opens 12 pm", "Closed today", in
 * the store's own zone, for the header (2026-12-01). Hours are Sunday
 * first, "HH:MM", null for a closed day.
 */
export function openLine(
  hours: ({ open: string; close: string } | null)[] | null | undefined,
  timeZone: string,
  now: Date = new Date(),
): string | null {
  if (!hours || hours.length !== 7) return null;
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      weekday: "short",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
      timeZone,
    })
      .formatToParts(now)
      .map((part) => [part.type, part.value]),
  );
  const day = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(parts.weekday);
  const today = day >= 0 ? hours[day] : null;
  if (!today) return "Closed today";
  const at = `${parts.hour}:${parts.minute}`;
  if (at < today.open) return `Closed · opens ${clock(today.open)}`;
  if (at < today.close) return `Open now · closes ${clock(today.close)}`;
  return "Closed now";
}

/*
 * The ⓘ beside "cardflare Ultra store" (2026-12-01): what it means for a
 * player, quickly. The founder: "a super quick explanation of wat that
 * even means such as more embers and how much, etc. and cardflare ultra
 * gets them flarecast". Player-facing: no price, no trial. The Embers
 * are ember-rules.ts's EMBERS_CHECK_IN and EMBERS_CHECK_IN_ULTRA.
 */
export const ULTRA_HELP_LABEL = "What is cardflare Ultra?";
export const ULTRA_HELP_TITLE = "cardflare Ultra";
export const ULTRA_HELP_LINES = [
  "This store runs on cardflare's top plan.",
  "5 Embers for checking in here, instead of 1.",
  "FlareCast on the store's TV: the tournament clocks and what people in the room are looking for, on the wall.",
  "The store's singles are matched to everyone's Flares in the room.",
  "The store can post updates to its followers.",
] as const;
