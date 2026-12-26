/**
 * Nearby matching's words, free of server-only imports so both the
 * website's client islands and the unit tests can use them.
 */

/**
 * How far away, said coarsely on purpose.
 *
 * A distance is ZIP centroid to ZIP centroid, which is already miles
 * of slack, and it is rounded again here so a number can never be
 * walked back to a street. Under two miles is "nearby" and nothing
 * finer: the founder's rule is approximate location, preserved.
 */
export function milesLabel(miles: number): string {
  if (miles < 2) return "Under 2 mi away";
  return `About ${Math.round(miles)} mi away`;
}

/**
 * The same distance as a number, no finer than the label: 1 for
 * anything under two miles, whole miles past it. This is what leaves
 * the server, so a client can sort by it but cannot work back from it
 * to the other person's ZIP.
 */
export function roundedMiles(miles: number): number {
  return miles < 2 ? 1 : Math.round(miles);
}

/** The first message "I have this" sends, with or without a place to suggest. */
export function haveThisMessage(storeName: string | null): string {
  return storeName
    ? `I have this one. Want to meet at ${storeName}?`
    : "I have this one. Where do you usually play?";
}

/** The first message "Message <name>" sends: a hello, so the box opens on a thread that exists. */
export function messageOpener(): string {
  return "Hi! I saw you are looking for this.";
}

/**
 * WANTED NEAR YOU: the name of the card and the screen behind it. The
 * founder (2026-10-12), of "You can answer a Flare": "sounds kinda
 * weird verbiage and very internal to us."
 */
export const WANTED_HEADING = "Wanted near you";
export const WANTED_PRIVATE_LINE =
  "Only you see this. They hear from you when you message.";

/**
 * A distance as short as a row can say it: "Under 2 mi", "4 mi". Fed
 * the rounded number the server sends (roundedMiles), so it is no finer
 * than the label.
 */
export function shortMiles(miles: number): string {
  return miles < 2 ? "Under 2 mi" : `${Math.round(miles)} mi`;
}

/** The count under the heading: people, not matches. */
export function wantedCountLine(people: number): string {
  return people === 1
    ? "1 person near you wants a card from your binder"
    : `${people} people near you want cards from your binder`;
}

/**
 * The first line already in the box when you message somebody who
 * wants your card. A draft: nothing is sent until Send. The founder:
 * "autofilled with 'I have (card name here). If you're looking to
 * trade for it?' or something along those lines."
 */
export function answerDraft(cardName: string): string {
  return `I have ${cardName}. Are you looking to trade for it?`;
}

/** The website's "new message" page for an ask, beside Messages. */
export function newMessageHref(ask: { kind: "want" | "flare"; id: string }): string {
  return `/local/new?kind=${ask.kind}&id=${encodeURIComponent(ask.id)}`;
}

/** A row whose Flare is gone by the time somebody answers it. */
export const ANSWER_GONE = "They found it or took it down.";

/**
 * "Wanted near you". The phone no longer buzzes per match: one push a
 * day, at six in the evening where the player is, says what is new
 * (src/lib/nearby/digest-copy.ts) and taps through to here.
 */
export const WANTED_PATH = "/feed/wanted";

/**
 * The other way round, on the same screen: people near you whose
 * PUBLIC trade binders or open "I have this" Flares hold cards you
 * want. Only what they already show everybody; a private binder never
 * counts. The daily push about them opens the screen with this section
 * first, so the URL is still /feed/wanted.
 */
export const HAVE_PATH = `${WANTED_PATH}?show=have`;
export const HAVE_HEADING = "Have cards you want";
export const HAVE_LINE = "From their public trade binders and Flares.";

/** Under a person in that section: "2 cards you want". */
export function haveCardsLine(count: number): string {
  return count === 1 ? "1 card you want" : `${count} cards you want`;
}

export type WantedSort = "most" | "closest" | "newest";

export const WANTED_SORTS: { key: WantedSort; label: string }[] = [
  { key: "most", label: "Most wanted" },
  { key: "closest", label: "Closest" },
  { key: "newest", label: "Newest" },
];

export function isWantedSort(value: unknown): value is WantedSort {
  return value === "most" || value === "closest" || value === "newest";
}

/** The least a match has to carry to be grouped. */
export interface GroupableMatch {
  card: { cardId: string };
  wanter: { playerId: string };
  miles: number;
  when: string;
  threadId: string | null;
}

export interface MatchGroup<T extends GroupableMatch> {
  cardId: string;
  people: T[];
  nearest: number;
  newest: string;
}

/**
 * Matches grouped by CARD, not by person. A hundred people in a big
 * city usually want a dozen of your cards, and "which of mine is
 * wanted" is the question; a list of a hundred rows answers nothing.
 * The founder: "in a big city like portland, it's entirely possible
 * that there could be 100+ people looking for those cards."
 *
 * Inside a card: the people not yet messaged first, closest first;
 * those already messaged go to the bottom, so the top is what is left
 * to do. Cards in the order asked for.
 */
export function groupByCard<T extends GroupableMatch>(
  matches: T[],
  sort: WantedSort,
): MatchGroup<T>[] {
  const byCard = new Map<string, T[]>();
  for (const match of matches) {
    const list = byCard.get(match.card.cardId) ?? [];
    list.push(match);
    byCard.set(match.card.cardId, list);
  }

  const groups = [...byCard.entries()].map(([cardId, people]) => {
    const sorted = [...people].sort(
      (a, b) =>
        Number(Boolean(a.threadId)) - Number(Boolean(b.threadId)) ||
        a.miles - b.miles ||
        b.when.localeCompare(a.when),
    );
    return {
      cardId,
      people: sorted,
      nearest: Math.min(...people.map((person) => person.miles)),
      newest: people.reduce((latest, person) =>
        person.when > latest.when ? person : latest,
      ).when,
    };
  });

  return groups.sort((a, b) => {
    if (sort === "closest") {
      return a.nearest - b.nearest || b.people.length - a.people.length;
    }
    if (sort === "newest") return b.newest.localeCompare(a.newest);
    return b.people.length - a.people.length || a.nearest - b.nearest;
  });
}

/** Everybody across the groups, once each. */
export function distinctPeople(matches: GroupableMatch[]): number {
  return new Set(matches.map((match) => match.wanter.playerId)).size;
}

/* "Near you" (2026-12-26, the redesign): one list of people, two tabs.
   The founder: "app needs to be sleek and sexy. unified design language." */
export const NEAR_YOU_TITLE = "Near you";
export const TAB_HAVE = "Have your wants";
export const TAB_WANT = "Want your cards";
export type NearYouTab = "have" | "want";
export const HAVE_EMPTY = "Nobody near you has your wants up yet.";
export const WANT_EMPTY = "Nobody near you is looking for your cards right now.";
export const NOT_TRADING = (card: string) => `Not trading ${card} anymore`;

/** "Luffy, Shanks · 1.2 mi": a person's cards and how far, one line. */
export function personLine(cardNames: string[], miles: number): string {
  const names =
    cardNames.length > 2
      ? `${cardNames.slice(0, 2).join(", ")} and ${cardNames.length - 2} more`
      : cardNames.join(", ");
  return `${names} · ${shortMiles(miles)}`;
}

/** "Have your wants · 3", the tab with its count when there is one. */
export function tabLabel(label: string, count: number): string {
  return count > 0 ? `${label} · ${count}` : label;
}
