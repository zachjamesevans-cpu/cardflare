/**
 * The compare screen's words, "Trade with Maya" once there is a match.
 * mobile/src/trade-compare-copy.ts is this file word for word.
 */
import { cardList, OFFER_MAX_CARDS } from "./trade-offer-copy";

export const COMPARE_TITLE = "Trade possibilities";
export const COMPARE_FAILED = "Could not load this trade.";
export const COMPARE_RETRY = "Try again";

/** Their cards one offer may hold, and yours: what starts chosen. */
export const COMPARE_MAX = OFFER_MAX_CARDS;

/** "Maya" from "Maya Chen". */
export function firstNameOf(name: string): string {
  return name.trim().split(/\s+/)[0] || name;
}

export const youGetFrom = (first: string) => `You get from ${first}`;
export const youGive = (first: string) => `You give ${first}`;
export const nothingToGet = (first: string) =>
  `${first} has nothing on your Flares right now.`;
export const nothingToGive = (first: string) =>
  `You have nothing on ${first}'s Flares right now.`;
export const compareCount = (get: number, give: number) =>
  `${get} to get · ${give} to give`;
export const messageThem = (first: string) => `Message ${first}`;

/**
 * Cards of yours they want that are on your list of cards for trade but
 * in no binder: an offer moves binder cards, so it goes without them.
 */
export function leftOffLine(names: string[]): string | null {
  if (names.length === 0) return null;
  const one = names.length === 1;
  return `${cardList(names)} ${one ? "is" : "are"} not in your binders, so ${
    one ? "it" : "they"
  } won't be on the offer. Add ${one ? "it" : "them"} to a binder first.`;
}

/** The words the chat opens with after "Message": never sent on their own. */
export function compareDraft(first: string, get: string[], give: string[]): string {
  const parts = [`Hi ${first}, up for a trade?`];
  if (get.length > 0) parts.push(`I'm after your ${cardList(get)}.`);
  if (give.length > 0) parts.push(`I have the ${cardList(give)} you're looking for.`);
  return parts.join(" ");
}
