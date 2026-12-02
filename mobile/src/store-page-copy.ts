/**
 * A store's page, the words and the small rules both platforms draw
 * (2026-12-01): the founder, "click on dragon's lair ... and see a fully
 * fleshed out page. maybe tabs for events and the feed?". The app's
 * mobile/src/store-page-copy.ts is this file word for word
 * (tests/unit/store-page.test.ts).
 */

export type StoreTab = "events" | "posts" | "about";

export const STORE_TABS: { id: StoreTab; label: string }[] = [
  { id: "events", label: "Events" },
  { id: "posts", label: "Posts" },
  { id: "about", label: "About" },
];

export function isStoreTab(value: unknown): value is StoreTab {
  return value === "events" || value === "posts" || value === "about";
}

/** A number under this is not shown: a new shop never reads "0 trades". */
export const STAT_FLOOR = 10;

export const DIRECTIONS = "Directions";
export const SHARE = "Share";
export const NO_POSTS = "No posts yet.";
export const PAST_EVENTS = "Past events";
export const TRADE_ROOM_OPEN = "Trade room open";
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
