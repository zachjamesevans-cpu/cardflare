/**
 * The daily nearby digest's words and clock, free of server-only
 * imports so the unit tests read them directly.
 *
 * The founder (2026-12-25): "i say we just have a daily notification
 * of matches nearby or whatever so people can click the notification
 * then message people from there." One push a day, at six in the
 * evening where the player is, and only when something is new on
 * Nearby matches. Name-led and card-led (2026-12-26): "Kaito has the
 * Shanks you want and is looking for your Perona." The tap opens
 * Nearby matches, both directions on one list.
 */

import { WANTED_PATH, type MatchKind } from "./shared";

/** The local hour the digest goes out in: 18:00 to 18:59. */
export const DIGEST_HOUR = 18;

/**
 * Where a player is when nothing says otherwise. CardFlare's players
 * are in the US, and Eastern is where the most of them are; six in
 * the evening there is three in the afternoon on the West Coast, which
 * is early but still daytime, never the middle of the night.
 */
export const FALLBACK_TIME_ZONE = "America/New_York";

/** The notice's dedupe key: one digest per player per local day. */
export function digestKey(playerId: string, localDay: string): string {
  return `nearby-digest:${playerId}:${localDay}`;
}

/** The prefix every one of a player's digest keys starts with. */
export function digestKeyPrefix(playerId: string): string {
  return `nearby-digest:${playerId}:`;
}

function wallClock(now: Date, timeZone: string): { day: string; hour: number } {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
  }).formatToParts(now);
  const at = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? "00";
  return { day: `${at("year")}-${at("month")}-${at("day")}`, hour: Number(at("hour")) };
}

/** A zone this runtime knows, or the fallback. */
export function usableTimeZone(zone: string | null | undefined): string {
  if (!zone || zone === "UTC") return FALLBACK_TIME_ZONE;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: zone });
    return zone;
  } catch {
    return FALLBACK_TIME_ZONE;
  }
}

/** "2026-12-25" in that zone. */
export function localDay(now: Date, timeZone: string): string {
  return wallClock(now, usableTimeZone(timeZone)).day;
}

/** Whether it is the digest's hour there now. */
export function isDigestHour(now: Date, timeZone: string | null | undefined): boolean {
  return wallClock(now, usableTimeZone(timeZone)).hour === DIGEST_HOUR;
}

/**
 * One person in the digest: somebody near you matched since the last
 * digest, from the Nearby matches list itself (src/lib/nearby/matches.ts),
 * so "two-way trade" means exactly what it means on the screen. Card
 * names newest first.
 */
export interface DigestPerson {
  name: string;
  kind: MatchKind;
  /** Cards they have that you want. */
  has: string[];
  /** Cards of yours they want. */
  wants: string[];
}

export interface DigestCopy {
  title: string;
  body: string;
  url: string;
}

const TAP = "Tap to message them.";

const others = (count: number) => (count === 1 ? "1 other" : `${count} others`);

/** The lead sentence for one person. */
function onePerson(person: DigestPerson): string {
  if (person.kind === "mutual") {
    return `${person.name} has the ${person.has[0]} you want and is looking for your ${person.wants[0]}.`;
  }
  if (person.kind === "have") {
    return `${person.name} has your wishlist card, ${person.has[0]}, nearby.`;
  }
  return `${person.name} is looking for your ${person.wants[0]}.`;
}

const sentence = (...parts: string[]) => parts.filter(Boolean).join(" ");

/**
 * The one push, or null when nothing is new. People come ranked the
 * list's way (mutual, have, want; then closest), so the lead is the
 * best trade: a two-way trade over a card you want over a card of
 * yours they want. Everybody who has something you want is one
 * sentence (the title); anybody who only wants yours gets the body's
 * aside. Always to Nearby matches.
 */
export function digestCopy(people: readonly DigestPerson[]): DigestCopy | null {
  const usable = people.filter((person) =>
    person.kind === "want" ? person.wants.length > 0 : person.has.length > 0,
  );
  if (usable.length === 0) return null;

  const holders = usable.filter((person) => person.kind !== "want");
  const wanters = usable.filter((person) => person.kind === "want");

  if (holders.length === 0) {
    const lead = wanters[0];
    const title =
      wanters.length === 1
        ? onePerson(lead)
        : `${lead.name} and ${others(wanters.length - 1)} nearby want your cards, including ${lead.wants[0]}.`;
    return { title, body: TAP, url: WANTED_PATH };
  }

  const lead = holders[0];
  const title =
    holders.length === 1
      ? onePerson(lead)
      : `${lead.name} and ${others(holders.length - 1)} nearby have cards on your wishlist, including ${lead.has[0]}.`;
  const aside =
    wanters.length === 0
      ? ""
      : wanters.length === 1
        ? onePerson(wanters[0])
        : `${wanters.length} people nearby want your cards.`;
  return { title, body: sentence(aside, TAP), url: WANTED_PATH };
}
