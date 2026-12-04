/**
 * A message that carries cards, drawn as one offer card in the chat
 * (founder, build 122: the offer "looks garbage", two loose cards
 * stacked). Both platforms read the same words from here: the
 * website's src/lib/local/offer-message.ts and the app's
 * mobile/src/offer-message.ts are this file byte for byte, and
 * tests/unit/offer-message.test.ts walks both.
 *
 * The server writes these messages in a handful of known shapes
 * (binderOfferBody, offerLine, tradeDoneLine), so the card's title is
 * read off the body rather than stored: an old message gets the new
 * card too.
 */

export type OfferMessageKind =
  | "offer"
  | "have"
  | "trade-offer"
  | "changed"
  | "accepted"
  | "declined"
  | "traded"
  | "cards";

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
  /**
   * "I have it" (2026-12-03): how many of the cards, from the first,
   * answer their Flare or hunt; the rest are the sender's extras, from
   * the "+". Set only on that kind.
   */
  haveCount?: number;
}

const TITLES: Record<OfferMessageKind, string> = {
  offer: "Offer",
  have: "I have it",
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

  if (text.startsWith(HAVE_PREFIX)) {
    const [, note] = split(text, "\n\n");
    const haveCount =
      giveCount !== null && giveCount > 0 && giveCount <= cardCount
        ? giveCount
        : cardCount;
    return { ...view("have", null, note), haveCount };
  }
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
  /* A swap's receipt (2026-12-03): both sides as rows when the server
     wrote them; an older one is the line naming the cards. */
  if (/^✓ Traded /.test(text))
    return sided("traded", null) ?? view("traded", text, null);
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

/**
 * "You give" on your side; "Maya gives" on theirs. A finished trade's
 * receipt says it in the past: "You gave", "Maya gave".
 */
export function offerSideLabel(
  isYou: boolean,
  name: string | null,
  past = false,
): string {
  if (isYou) return past ? "You gave" : "You give";
  return `${name ?? "They"} ${past ? "gave" : "gives"}`;
}

/** Under a receipt's title: "With Maya". */
export function tradedWith(theirName: string | null): string {
  return `With ${theirName ?? "them"}`;
}

/** A side of a two-sided offer with nothing on it. */
export const OFFER_SIDE_EMPTY = "Nothing";

/** The divider between the two sides. */
export const OFFER_SIDES_DIVIDER = "⇄";

/**
 * The two rows of a two-sided offer's card, from the viewer's chair.
 *
 * THEM ON TOP, YOU ON THE BOTTOM, whoever sent it (founder, 2026-12-03:
 * "a little more intuitive to have the trade blocks with 'me' on the
 * bottom and the person im trading with on the top"), like sitting
 * across a table. The message keeps the sender's cards first (its
 * give_count); `start` is where a row's cards begin in that order, so a
 * hold still swipes the offer's cards as stored.
 */
export function offerSides<Card>(
  cards: Card[],
  giveCount: number,
  yours: boolean,
  theirName: string | null,
  /** A finished trade: "gave", not "gives". */
  past = false,
): { label: string; cards: Card[]; start: number }[] {
  const sender = { cards: cards.slice(0, giveCount), start: 0 };
  const other = { cards: cards.slice(giveCount), start: giveCount };
  const [theirs, mine] = yours ? [other, sender] : [sender, other];
  return [
    { label: offerSideLabel(false, theirName, past), ...theirs },
    { label: offerSideLabel(true, theirName, past), ...mine },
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

/* ------------------------------------------------------------------ */
/* "I have it": answering a Flare or a hunt (2026-12-03)               */
/* ------------------------------------------------------------------ */

/*
 * The founder: responding to a Flare or a hunt is "I have it", not an
 * "offer"; a real swap stays an Offer or a Trade offer. These are the
 * words for the first, on both platforms.
 */

const HAVE_PREFIX = "I have it: ";

export const HAVE_IT_COPY = {
  /** The toggle on a card somebody is hunting. */
  button: "I have it",
  /** The same toggle once picked. */
  added: "Added",
  /** Over the cards the "+" added from your binders. */
  alsoHave: "Also have",
  /** The way into the conversation once sent. */
  viewChat: "View chat",
  /** On a card you already said you have. */
  sentTag: "You have it",
} as const;

/** "Luffy", "Luffy and Ace", "Luffy + 2 more". */
export function shortList(names: string[]): string {
  if (names.length <= 1) return names[0] ?? "";
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  return `${names[0]} + ${names.length - 1} more`;
}

/** The way on from picking: "Review · 3 cards". */
export function haveItReview(count: number): string {
  return `Review · ${count} ${count === 1 ? "card" : "cards"}`;
}

/** The sheet's title: "Let Maya know". */
export function haveItTitle(name: string): string {
  return `Let ${name} know`;
}

/** The sheet's send button: "Send to Maya". */
export function haveItSend(name: string): string {
  return `Send to ${name}`;
}

/** Once sent: "Sent to Maya". */
export function haveItSent(name: string): string {
  return `Sent to ${name}`;
}

/**
 * The message an "I have it" writes: the cards that answer it, the
 * sender's extras, and the note. The inbox and the push read these
 * words; the chat draws the "I have it" card.
 */
export function haveItBody(
  asked: string[],
  extras: string[],
  note: string | null,
): string {
  const also = extras.length > 0 ? ` Also: ${shortList(extras)}.` : "";
  const said = note?.trim() ? `\n\n${note.trim()}` : "";
  return `${HAVE_PREFIX}${shortList(asked)}.${also}${said}`;
}

/** Under the card's title: "Maya has your Luffy" or "You told Maya you have Luffy". */
export function haveItSubtitle(
  yours: boolean,
  theirName: string | null,
  asked: string[],
): string {
  const name = theirName ?? "them";
  return yours
    ? `You told ${name} you have ${shortList(asked)}`
    : `${theirName ?? "They"} has your ${shortList(asked)}`;
}

/** The extras line: "Also has: A and B", or "Also: A and B" on your own. */
export function haveItAlso(yours: boolean, extras: string[]): string | null {
  if (extras.length === 0) return null;
  return `${yours ? "Also" : "Also has"}: ${shortList(extras)}`;
}

/**
 * The agreed swap's strip (2026-12-03): "Agreed · You give Luffy",
 * "Agreed · You get Ace", or both sides with the arrows, theirs first.
 */
export function agreedLine(youGet: string[], youGive: string[]): string {
  if (youGet.length === 0 && youGive.length === 0) return "Agreed";
  if (youGet.length === 0) return `Agreed · You give ${shortList(youGive)}`;
  if (youGive.length === 0) return `Agreed · You get ${shortList(youGet)}`;
  /* Theirs first, yours second, as every trade block reads. */
  return `Agreed · You get ${shortList(youGet)} ⇄ You give ${shortList(youGive)}`;
}

/* ------------------------------------------------------------------ */
/* Trade or cash, on a Flare (2026-12-03)                              */
/* ------------------------------------------------------------------ */

/*
 * The founder: "when posting a flare, u have trade cash or either. but
 * that isn't visible anywhere on the flare." Trade only is the
 * composer's default, so it goes unsaid ("Want · Trade" on every post
 * said nothing); cash is what changes whether you answer, so it is
 * named, on the card, in the viewer and in the "Let Maya know" sheet.
 */

/** The pill on a Flare: "Cash only" or "Trade or cash"; null for trade only. */
export function flareTerms(trade: boolean, cash: boolean): string | null {
  if (!cash) return null;
  return trade ? "Trade or cash" : "Cash only";
}

/** The line in the "Let Maya know" sheet, before you send. */
export function flareTermsNote(
  name: string,
  trade: boolean,
  cash: boolean,
): string | null {
  if (!cash) return null;
  return trade ? `${name} is open to trade or cash.` : `${name} wants cash for these.`;
}
