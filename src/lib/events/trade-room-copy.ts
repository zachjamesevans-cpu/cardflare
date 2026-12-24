/**
 * The trade room's words (2026-12-24, the store and trade room
 * redesign): "Who should I trade with while I'm here?" The room is drawn
 * around the people and their cards. The app's
 * mobile/src/trade-room-copy.ts is this file word for word
 * (tests/unit/trade-room-redesign.test.ts).
 */

export const LOOKING_FOR = "Looking for";
export const OFFERING = "Offering";
export const ALL_FLARES = "All Flares";
export const MATCHES = "Matches";
export const MANAGE = "Manage";
export const DONE = "Done";
export const VIEW_BINDER = "View binder";
export const MESSAGE = "Message";
export const YOU_HAVE = "You have";
export const YOU_WANT_THIS = "You want this";
export const OPEN_TO_TRADES = "Open to trades";
export const JUST_BROWSING = "Just browsing";
export const SEARCH_CARDS = "Search cards or set numbers";
export const ONLY_YOU = "You're the only one here so far.";
export const NO_MATCHES = "No matches here yet.";
export const NO_MATCHES_HINT = "Post what you're looking for and matches show up here.";
export const NO_CARDS_FOUND = "No cards match that.";
export const NOTHING_POSTED = "Nothing posted yet. Yours would be the first one up.";
export const PLAYERS_VIEW = "Players";
export const CARDS_VIEW = "Cards";
export const POST_A_FLARE = "Post a Flare";
export const VIEW_MATCH = "View match";
export const FEWER_CLOCKS = "Fewer clocks";

/** The card filter in the Cards view. */
export type CardFilter = "all" | "want" | "showcase";
export const CARD_FILTERS: { id: CardFilter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "want", label: LOOKING_FOR },
  { id: "showcase", label: OFFERING },
];

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** "6 players here · 22 active Flares", leaving out a zero. */
export function roomPresenceLine(players: number, flares: number): string | null {
  const parts: string[] = [];
  if (players > 0) parts.push(`${plural(players, "player", "players")} here`);
  if (flares > 0) parts.push(plural(flares, "active Flare", "active Flares"));
  return parts.length > 0 ? parts.join(" · ") : null;
}

/** Your own line at the top of the room: what people see about you. */
export function yourStatusLine(open: boolean): string {
  return open ? "You're open to trades" : "You're just browsing";
}

export function activeFlaresLine(count: number): string {
  return count === 0 ? "No Flares up" : plural(count, "active Flare", "active Flares");
}

/** "Looking for · 3", "Offering · 2". */
export function sideLabel(side: "want" | "showcase", count: number): string {
  return `${side === "want" ? LOOKING_FOR : OFFERING} · ${count}`;
}

/** Under a player's cards: how many of the ones they want you hold. */
export function youHoldLine(count: number): string | null {
  if (count <= 0) return null;
  return count === 1 ? "You have 1 of these" : `You have ${count} of these`;
}

/** "Matches · 3" on the switch; just "Matches" at zero. */
export function matchesTab(count: number): string {
  return count > 0 ? `${MATCHES} · ${count}` : MATCHES;
}

/* The match cards' headlines. Never a claim that two cards are worth the
   same: a match says who has what, nothing about value. */
export const mutualHeadline = (name: string) =>
  `You and ${name} have a potential trade`;
export const theyWantHeadline = (name: string, card: string) =>
  `${name} is looking for your ${card}`;
export const theyHaveHeadline = (name: string, fromFlare: boolean) =>
  fromFlare ? `${name} is offering a card you want` : `${name} has a card you want`;
export const theyHaveLabel = (name: string) => `${name} has`;
export const theyWantThis = (name: string) => `${name} wants this`;

/** "2 more clocks" under the first one. */
export function moreClocks(count: number): string {
  return count === 1 ? "1 more clock" : `${count} more clocks`;
}

/** "3 matches" beside a player's name, when they matter to you. */
export function playerMatchLine(count: number): string | null {
  if (count <= 0) return null;
  return count === 1 ? "1 match with you" : `${count} matches with you`;
}

/* Offers on your own Flares, said once above your status, and the
   reason Manage opens by itself when you arrive. */
export function offersHeadline(offerCount: number): string {
  return offerCount === 1
    ? "Someone offered to trade."
    : `${offerCount} offers on your Flares.`;
}
export function takersLine(flareCount: number): string {
  return flareCount === 1
    ? "One of your Flares has a taker."
    : `${flareCount} of your Flares have takers.`;
}
export const SEE_WHO = "See who";
