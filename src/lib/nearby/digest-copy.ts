/**
 * The daily nearby digest's words and clock, free of server-only
 * imports so the unit tests read them directly.
 *
 * The founder (2026-12-25): "i say we just have a daily notification
 * of matches nearby or whatever so people can click the notification
 * then message people from there." One push a day, at six in the
 * evening where the player is, and only when something is new: people
 * near you who want cards you have (side A), and people near you whose
 * public cards you want (side B). Name-led, so it reads like a person,
 * and one tap from a Message button.
 */

import { HAVE_PATH, WANTED_PATH } from "./shared";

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

/** Side A: people near you who want cards you have. Newest first. */
export interface WantersSide {
  names: string[];
  cards: string[];
}

/** Side B: people near you with public cards you want. Most cards first. */
export interface HoldersSide {
  names: string[];
  cards: string[];
  /** How many cards the first person has. */
  leadCards: number;
}

export interface DigestCopy {
  title: string;
  body: string;
  url: string;
}

const TAP = "Tap to message them.";

function cardList(cards: string[]): string {
  if (cards.length === 1) return cards[0];
  if (cards.length === 2) return `${cards[0]} and ${cards[1]}`;
  return `${cards[0]} and ${cards.length - 1} more`;
}

function whoLead(names: string[]): string {
  if (names.length === 1) return names[0];
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  return `${names[0]} and ${names.length - 1} others`;
}

function wantersTitle(side: WantersSide): string {
  const what = side.cards.length === 1 ? `your ${side.cards[0]}` : "your cards";
  return side.names.length === 1
    ? `${side.names[0]} near you wants ${what}`
    : `${whoLead(side.names)} near you want ${what}`;
}

function holdersTitle(side: HoldersSide): string {
  if (side.names.length === 1) {
    return side.leadCards === 1
      ? `${side.names[0]} near you has a card you want`
      : `${side.names[0]} near you has ${side.leadCards} cards you want`;
  }
  return `${whoLead(side.names)} near you have cards you want`;
}

/** The lead side's own line, before the tap. Empty when the title said it all. */
function wantersLine(side: WantersSide): string {
  return side.cards.length > 1 ? `${cardList(side.cards)}.` : "";
}

function holdersLine(side: HoldersSide): string {
  return `${cardList(side.cards)}.`;
}

/** The other side, one short sentence. */
function wantersAside(side: WantersSide): string {
  if (side.names.length > 1) return `${side.names.length} people want your cards.`;
  return side.cards.length === 1
    ? `${side.names[0]} wants your ${side.cards[0]}.`
    : `${side.names[0]} wants ${side.cards.length} of your cards.`;
}

function holdersAside(side: HoldersSide): string {
  if (side.names.length > 1) return `${side.names.length} people have cards you want.`;
  return side.leadCards === 1
    ? `${side.names[0]} has a card you want.`
    : `${side.names[0]} has ${side.leadCards} cards you want.`;
}

const sentence = (...parts: string[]) => parts.filter(Boolean).join(" ");

/**
 * The one push, or null when nothing is new. Both sides: the one with
 * more people leads (side A on a tie, the screen's own first half),
 * the other gets a sentence.
 */
export function digestCopy(
  wanters: WantersSide | null,
  holders: HoldersSide | null,
): DigestCopy | null {
  const a = wanters && wanters.names.length > 0 ? wanters : null;
  const b = holders && holders.names.length > 0 ? holders : null;
  if (!a && !b) return null;

  if (a && !b) {
    return {
      title: wantersTitle(a),
      body: sentence(wantersLine(a), TAP),
      url: WANTED_PATH,
    };
  }
  if (b && !a) {
    return {
      title: holdersTitle(b),
      body: sentence(holdersLine(b), TAP),
      url: HAVE_PATH,
    };
  }
  const both = { a: a as WantersSide, b: b as HoldersSide };
  if (both.a.names.length >= both.b.names.length) {
    return {
      title: wantersTitle(both.a),
      body: sentence(wantersLine(both.a), holdersAside(both.b), TAP),
      url: HAVE_PATH,
    };
  }
  return {
    title: holdersTitle(both.b),
    body: sentence(holdersLine(both.b), wantersAside(both.a), TAP),
    url: HAVE_PATH,
  };
}
