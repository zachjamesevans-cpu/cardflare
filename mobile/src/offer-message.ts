/**
 * A message that carries cards, drawn as one offer card in the chat
 * (founder, build 122: the offer "looks garbage", two loose cards
 * stacked). Both platforms read the same words from here:
 * src/lib/local/offer-message.ts is this file word for word, and
 * tests/unit/offer-message.test.ts walks both.
 *
 * The server writes these messages in a handful of known shapes
 * (binderOfferBody, offerLine, tradeDoneLine), so the card's title is
 * read off the body rather than stored: an old message gets the new
 * card too.
 */

export type OfferMessageKind =
  "offer" | "trade-offer" | "changed" | "accepted" | "declined" | "traded" | "cards";

export interface OfferMessageView {
  kind: OfferMessageKind;
  /** The card's header word: "Offer", "Trade offer", "Traded". */
  title: string;
  /** The server's line naming the cards, under the row; null when none. */
  summary: string | null;
  /** What the sender wrote with it, as the card's message; null when none. */
  note: string | null;
  /**
   * A two-sided offer (2026-12-03): how many of the cards, from the
   * first, the SENDER gives; the rest are what they get. Absent on an
   * old one-sided offer and on everything else, drawn as one row.
   */
  giveCount?: number;
}

const TITLES: Record<OfferMessageKind, string> = {
  offer: "Offer",
  "trade-offer": "Trade offer",
  changed: "Offer changed",
  accepted: "Trade accepted",
  declined: "Trade declined",
  traded: "Traded",
  cards: "Cards",
};

/** "1 card" / "3 cards", the count in the card's header. */
export function offerCardCount(count: number): string {
  return `${count} ${count === 1 ? "card" : "cards"}`;
}

/** "From Maya", or "You sent" on your own. */
export function offerSender(yours: boolean, theirName: string | null): string {
  return yours ? "You sent" : `From ${theirName ?? "them"}`;
}

/** Split at the first break of `separator`: the server's line, then the note. */
function split(body: string, separator: string): [string, string | null] {
  const at = body.indexOf(separator);
  if (at < 0) return [body.trim(), null];
  const note = body.slice(at + separator.length).trim();
  return [body.slice(0, at).trim(), note.length > 0 ? note : null];
}

/**
 * How a message with cards is drawn, or null when it is drawn the old
 * way: a single card asked about in plain words ("I have this one")
 * stays a card bubble above a text bubble.
 */
export function offerMessageView(
  body: string,
  cardCount: number,
  /** The message's give_count: set on a two-sided offer's steps. */
  giveCount: number | null = null,
): OfferMessageView | null {
  if (cardCount <= 0) return null;
  const text = body.trim();
  const view = (
    kind: OfferMessageKind,
    summary: string | null,
    note: string | null,
  ): OfferMessageView => ({ kind, title: TITLES[kind], summary, note });
  /* Both sides drawn as rows: the line naming them would say it twice. */
  const sided = (
    kind: OfferMessageKind,
    note: string | null,
  ): OfferMessageView | null =>
    giveCount !== null && giveCount >= 0 && giveCount <= cardCount
      ? { ...view(kind, null, note), giveCount }
      : null;

  if (text.startsWith(SHARED_PREFIX)) {
    const [, note] = split(text, "\n\n");
    return view("cards", null, note);
  }
  if (/^Offer on your .+?: /.test(text)) {
    const [summary, note] = split(text, "\n\n");
    return view("offer", summary, note);
  }
  if (/ sent a trade offer( for |: |\.)/.test(text)) {
    const [summary, note] = split(text, "\n");
    return sided("trade-offer", note) ?? view("trade-offer", summary, note);
  }
  if (/ changed the offer/.test(text))
    return sided("changed", null) ?? view("changed", text, null);
  if (/ accepted the trade\.$/.test(text)) return view("accepted", text, null);
  if (/ declined the trade\.$/.test(text)) return view("declined", text, null);
  if (/^✓ Traded /.test(text)) return view("traded", text, null);
  if (cardCount >= 2) return view("cards", null, text.length > 0 ? text : null);
  return null;
}

/** The short line under an emptied review: nothing left to send. */
export const OFFER_EMPTY_LINE = "Your offer is empty. Add a card to send it.";

/** The full card view's button that takes the shown card out. */
export const REMOVE_FROM_OFFER = "Remove from offer";

/* ------------------------------------------------------------------ */
/* Two sides, and cards sent to talk about (2026-12-03)                */
/* ------------------------------------------------------------------ */

/** "You give" on your side; "Maya gives" on theirs. */
export function offerSideLabel(isYou: boolean, name: string | null): string {
  return isYou ? "You give" : `${name ?? "They"} gives`;
}

/** A side of a two-sided offer with nothing on it. */
export const OFFER_SIDE_EMPTY = "Nothing";

/** The divider between the two sides. */
export const OFFER_SIDES_DIVIDER = "⇄";

/**
 * The two rows of a two-sided offer's card, from the viewer's chair:
 * what the sender gives first, then what the other side gives.
 */
export function offerSides<Card>(
  cards: Card[],
  giveCount: number,
  yours: boolean,
  theirName: string | null,
): { label: string; cards: Card[] }[] {
  return [
    { label: offerSideLabel(yours, theirName), cards: cards.slice(0, giveCount) },
    { label: offerSideLabel(!yours, theirName), cards: cards.slice(giveCount) },
  ];
}

const SHARED_PREFIX = "Shared: ";

/** Names as a sentence: "Luffy", "Luffy and Ace", "Luffy, Ace and 2 more". */
function namesLine(names: string[]): string {
  if (names.length <= 1) return names[0] ?? "";
  if (names.length <= 3) return `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
  return `${names.slice(0, 2).join(", ")} and ${names.length - 2} more`;
}

/**
 * The message "Send to chat" writes: the cards named, so the inbox and
 * the push read as something, and what was typed under them. The chat
 * draws it as the "Cards" card, never as these words.
 */
export function sharedCardsBody(names: string[], note: string | null): string {
  const said = note?.trim() ? `\n\n${note.trim()}` : "";
  return `${SHARED_PREFIX}${namesLine(names)}.${said}`;
}
