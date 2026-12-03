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
): OfferMessageView | null {
  if (cardCount <= 0) return null;
  const text = body.trim();
  const view = (
    kind: OfferMessageKind,
    summary: string | null,
    note: string | null,
  ): OfferMessageView => ({ kind, title: TITLES[kind], summary, note });

  if (/^Offer on your .+?: /.test(text)) {
    const [summary, note] = split(text, "\n\n");
    return view("offer", summary, note);
  }
  if (/ sent a trade offer for /.test(text)) {
    const [summary, note] = split(text, "\n");
    return view("trade-offer", summary, note);
  }
  if (/ changed the offer/.test(text)) return view("changed", text, null);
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
