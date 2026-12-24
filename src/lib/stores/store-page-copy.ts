/**
 * A store's page, the words and the small rules both platforms draw
 * (2026-12-01): the founder, "click on dragon's lair ... and see a fully
 * fleshed out page. maybe tabs for events and the feed?". The app's
 * mobile/src/store-page-copy.ts is this file word for word
 * (tests/unit/store-page.test.ts).
 */

export type StoreTab = "posts" | "events" | "showcase" | "about";

/* Posts | Events | Showcase | About (2026-12-24): the case became its
   own tab, a store's digital display case, instead of a strip in About. */
/* Showcase is off the strip for now (2026-12-24, the minimal pass):
   its pane, its data and /store/case all stay, and it comes back when
   this is true. */
export const SHOWCASE_TAB_ENABLED = false;

export const STORE_TABS: { id: StoreTab; label: string }[] = [
  { id: "posts", label: "Posts" },
  { id: "events", label: "Events" },
  ...(SHOWCASE_TAB_ENABLED ? [{ id: "showcase" as const, label: "Showcase" }] : []),
  { id: "about", label: "About" },
];

/** Posts first, unless the store has never posted: then Events. */
export function firstStoreTab(postCount: number): StoreTab {
  return postCount > 0 ? "posts" : "events";
}

export function isStoreTab(value: unknown): value is StoreTab {
  return (
    value === "events" || value === "posts" || value === "showcase" || value === "about"
  );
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
  showcase: "albums-outline",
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

/**
 * "Kaito, Maya Chen and 82 others call this their local" (2026-12-24).
 * Names are only ever people the viewer follows; everyone else is a
 * number.
 */
export function regularsLine(names: string[], total: number): string | null {
  if (total <= 0) return null;
  const shown = names.slice(0, 2);
  const others = Math.max(0, total - shown.length);
  if (shown.length === 0) {
    return `${total} ${total === 1 ? "player calls" : "players call"} this their local`;
  }
  if (others === 0) {
    const who = shown.join(" and ");
    return `${who} ${shown.length === 1 ? "calls" : "call"} this their local`;
  }
  return `${shown.join(", ")} and ${others} ${others === 1 ? "other" : "others"} call this their local`;
}

/**
 * The header's numbers (2026-12-24): big figure, small label, only the
 * ones worth saying. "Locals" is everyone who follows it as their shop.
 */
export function statItems(stats: {
  followers: number;
  trades: number;
  locals?: number;
}): { value: string; label: string }[] {
  const items: { value: string; label: string }[] = [];
  if (stats.followers >= STAT_FLOOR)
    items.push({ value: compact(stats.followers), label: "Followers" });
  if (stats.trades >= STAT_FLOOR)
    items.push({ value: compact(stats.trades), label: "Trades" });
  if ((stats.locals ?? 0) >= STAT_FLOOR)
    items.push({ value: compact(stats.locals ?? 0), label: "Locals" });
  return items;
}

/** "2.4 mi away", "Under 1 mi away": only ever from a real position. */
export function milesAway(miles: number | null | undefined): string | null {
  if (miles === null || miles === undefined || !Number.isFinite(miles)) return null;
  if (miles < 1) return "Under 1 mi away";
  return `${miles < 10 ? miles.toFixed(1).replace(/\.0$/, "") : Math.round(miles)} mi away`;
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

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/**
 * Whether the store is open right now and the one line that says so,
 * in the store's own zone: THE source for the header and About alike
 * (2026-12-24: they used to disagree, one asking the phone and one the
 * server). Hours are Sunday first, "HH:MM", null for a closed day. A
 * close at or before its open runs past midnight ("18:00" to "02:00"),
 * and the night before is checked for one still running. "00:00" to
 * "00:00" is open all day.
 *
 * "Open until 9 pm", "Closed · opens 12 pm", "Closed · opens tomorrow
 * 12 pm", "Closed · opens Fri 12 pm".
 */
export function openStatus(
  hours: ({ open: string; close: string } | null)[] | null | undefined,
  timeZone: string,
  now: Date = new Date(),
): { open: boolean; line: string } | null {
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
  const day = WEEKDAYS.indexOf(parts.weekday);
  if (day < 0) return null;
  const at = `${parts.hour === "24" ? "00" : parts.hour}:${parts.minute}`;
  const overnight = (entry: { open: string; close: string }) =>
    entry.close <= entry.open;
  const allDay = (entry: { open: string; close: string }) =>
    entry.open === "00:00" && entry.close === "00:00";

  /* Last night's hours, still running. */
  const yesterday = hours[(day + 6) % 7];
  if (yesterday && overnight(yesterday) && !allDay(yesterday) && at < yesterday.close) {
    return { open: true, line: `Open until ${clock(yesterday.close)}` };
  }
  const today = hours[day];
  if (today) {
    if (allDay(today)) return { open: true, line: "Open 24 hours" };
    if (at >= today.open && (overnight(today) || at < today.close)) {
      return { open: true, line: `Open until ${clock(today.close)}` };
    }
    if (at < today.open)
      return { open: false, line: `Closed · opens ${clock(today.open)}` };
  }
  for (let ahead = 1; ahead <= 7; ahead += 1) {
    const next = hours[(day + ahead) % 7];
    if (!next) continue;
    const when = ahead === 1 ? "tomorrow" : WEEKDAYS[(day + ahead) % 7];
    return { open: false, line: `Closed · opens ${when} ${clock(next.open)}` };
  }
  return { open: false, line: "Closed" };
}

/** The line alone, for the places that only print it. */
export function openLine(
  hours: ({ open: string; close: string } | null)[] | null | undefined,
  timeZone: string,
  now: Date = new Date(),
): string | null {
  return openStatus(hours, timeZone, now)?.line ?? null;
}

/* ------------------------------------------------------------------ */
/* The live room on a store's page (2026-12-24)                        */
/* ------------------------------------------------------------------ */

export const LIVE_AT = (store: string) => `Live at ${store}`;
export const PLAYERS_LOOKING_FOR = "Players are looking for";
export const ENTER_TRADE_ROOM = "Enter trade room";
/* From away: the cards, never the people (2026-12-01). */
export const CHECK_IN_TO_SEE = "Check in at the store to see who's here.";
export const ROOM_QUIET = "Quiet right now";
export const ROOM_QUIET_HINT = "Post a Flare and be the first one people see.";
export const NO_FLARES_YET = "No Flares up yet.";
export const STORE_CLOSED_ROOM = "The room opens when the store does.";

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** "5 players here · 14 active Flares", leaving out a zero. */
export function presenceLine(players: number | null, flares: number): string | null {
  const parts: string[] = [];
  if (players !== null && players > 0)
    parts.push(`${plural(players, "player", "players")} here`);
  if (flares > 0) parts.push(plural(flares, "active Flare", "active Flares"));
  return parts.length > 0 ? parts.join(" · ") : null;
}

/**
 * The one personal line worth saying about a room, most useful first:
 * a trade both ways, then cards of yours somebody wants, then cards you
 * want somebody has, then friends here. Null when nothing is true.
 */
export function matchInsight(counts: {
  mutual: number;
  theyWantYours: number;
  theyHaveYourWants: number;
  friendsHere: number;
}): string | null {
  if (counts.mutual > 0)
    return `You have ${plural(counts.mutual, "potential trade", "potential trades")} here`;
  if (counts.theyWantYours > 0)
    return `You have ${plural(counts.theyWantYours, "card", "cards")} players here want`;
  if (counts.theyHaveYourWants > 0)
    return `${plural(counts.theyHaveYourWants, "card", "cards")} you want ${counts.theyHaveYourWants === 1 ? "is" : "are"} here`;
  if (counts.friendsHere > 0)
    return `${plural(counts.friendsHere, "person", "people")} you follow ${counts.friendsHere === 1 ? "is" : "are"} here`;
  return null;
}

/* Events (2026-12-24). */
export const ILL_BE_THERE = "I'll be there";
export const GOING = "Going";
export const NO_SHOWCASE = "Nothing in the case yet.";
export const SHOWCASE_HINT = "Cards the store is featuring this week.";
export const NOTHING_LISTED = "Nothing listed yet.";

/* Home store (2026-12-24): the one shop you call home, apart from the
   stores you follow. Only you see it. */
export const HOME_STORE = "Your home store";
export const MAKE_HOME_STORE = "Make this my home store";
export const VERIFIED_EXPLAINER =
  "cardflare Verified means cardflare has confirmed that this profile is controlled by the listed business. It is not an endorsement or guarantee of the business.";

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

/* The minimal pass (2026-12-24): an Instagram-shaped profile. */
export const LIVE_TRADE_ROOM = "Live trade room";
export const SHARE_PROFILE = "Share profile";
export const REMOVE_HOME_STORE = "Remove home store";
export const MORE = "more";
export const MORE_ACTIONS = "More";

/** "6 players" in the room, said only to someone checked in there. */
export function playersCount(n: number): string {
  return n === 1 ? "1 player" : `${n} players`;
}

/** "22 Flares": what the room says from away, where nobody is counted. */
export function flaresCount(n: number): string {
  return n === 1 ? "1 Flare" : `${n} Flares`;
}

/** "2 matches" beside the room's heading; nothing when there are none. */
export function matchCountLine(n: number): string | null {
  if (n <= 0) return null;
  return n === 1 ? "1 match" : `${n} matches`;
}

/**
 * The locals line in pieces, names marked, so a page can set them a
 * shade brighter: "**Kaito**, **Maya Chen** and 82 others call this
 * their local". Nothing without a name: a bare count is filler.
 */
export function regularsParts(
  names: string[],
  total: number,
): { text: string; name: boolean }[] | null {
  const shown = names.slice(0, 2);
  if (total <= 0 || shown.length === 0) return null;
  const others = Math.max(0, total - shown.length);
  const parts: { text: string; name: boolean }[] = [];
  shown.forEach((name, index) => {
    if (index > 0) parts.push({ text: others > 0 ? ", " : " and ", name: false });
    parts.push({ text: name, name: true });
  });
  if (others > 0) {
    parts.push({
      text: ` and ${others} ${others === 1 ? "other" : "others"} call this their local`,
      name: false,
    });
  } else {
    parts.push({
      text: shown.length === 1 ? " calls this their local" : " call this their local",
      name: false,
    });
  }
  return parts;
}
