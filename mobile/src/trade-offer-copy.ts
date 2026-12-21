/**
 * Trade offers' words, both platforms (2026-12-02).
 * mobile/src/trade-offer-copy.ts is this file word for word.
 */

/** Cards one side of an offer may hold. */
export const OFFER_MAX_CARDS = 30;

export const OFFER_TITLE = "Trade offer";
export const ATTACH_TITLE = "Trade from your binders";
export const ATTACH_HINT =
  "They can pick what they'd like from these. A binder you keep private is shown to them for this offer only.";
export const YOU_GET = "You get";
export const YOU_GIVE = "You give";
export const PICK_BACK = "Pick what you'd like";
export const CHANGE = "Change";
export const ACCEPT = "Accept";
export const DECLINE = "Decline";
/** Taking your own offer back while they are still deciding. */
export const WITHDRAW = "Withdraw offer";
/** An answer that never reached us: the offer has not moved. */
export const OFFER_DROPPED = "That did not go through. Try again.";
export const SEND_BACK = "Send back";
export const SEND_OFFER = "Send offer";
export const OFFERED_TAG = "Offered";
/*
 * An agreed trade, confirmed once you have met (founder, 2026-12-03:
 * "should just be a confirm trade button on the trade block"). One tap
 * by either side: both binders update and the receipt posts.
 */
export const CONFIRM_TRADE = "Confirm trade";
export const CONFIRM_TRADE_HINT =
  "Swapped in person? Confirm it and both binders update.";
export const TRADE_CONFIRMED = "Traded";
/** The agreed trade card's title, in place of "Trade offer". */
export const TRADE_AGREED = "Trade agreed";

/** The status line on the offer card, from the viewer's side. */
export function offerStatusLine(
  status: "open" | "countered" | "agreed" | "declined",
  yourTurn: boolean,
  theirName: string,
  withdrawnBy?: "you" | "them" | null,
): string {
  if (status === "agreed") return "Trade agreed. Swap at your next meet-up.";
  if (withdrawnBy)
    return withdrawnBy === "you" ? "You withdrew it." : `${theirName} withdrew it.`;
  if (status === "declined") return "Declined.";
  return yourTurn ? "Your move." : `Waiting on ${theirName}.`;
}

/** "Sent to Maya", the bar's word once an offer has gone. */
export function sentToLine(name: string): string {
  return `Sent to ${name}`;
}

/** Plain list: "Shanks", "Shanks and Yamato", "Shanks, Yamato and 2 more". */
export function cardList(names: string[]): string {
  if (names.length === 0) return "";
  if (names.length === 1) return names[0];
  if (names.length <= 3) return `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
  return `${names.slice(0, 2).join(", ")} and ${names.length - 2} more`;
}

/** The line each step leaves in the conversation. */
export function offerLine(
  step: "sent" | "changed" | "agreed" | "declined" | "withdrawn",
  who: string,
  cards: string[],
  note: string | null,
): string {
  const tail = note?.trim() ? `\n${note.trim()}` : "";
  if (step === "sent")
    return `${who} sent a trade offer for ${cardList(cards)}.${tail}`;
  if (step === "changed") {
    return cards.length > 0
      ? `${who} changed the offer: wants ${cardList(cards)}.`
      : `${who} changed the offer.`;
  }
  /* Also the inbox's line while the trade waits on its swap. */
  if (step === "agreed")
    return `${who} accepted the trade. Confirm it once you've swapped.`;
  if (step === "withdrawn") return `${who} withdrew the offer.`;
  return `${who} declined the trade.`;
}

/**
 * The line a two-sided offer's step leaves (2026-12-03). The card in the
 * chat draws both sides as rows, so these words are what the inbox and
 * the push say: "Maya sent a trade offer: Luffy for Shanks."
 */
export function sidedOfferLine(
  step: "sent" | "changed",
  who: string,
  give: string[],
  get: string[],
  note: string | null,
): string {
  if (step === "changed") return `${who} changed the offer.`;
  const tail = note?.trim() ? `\n${note.trim()}` : "";
  const what =
    give.length > 0 && get.length > 0
      ? `${cardList(give)} for ${cardList(get)}`
      : give.length > 0
        ? cardList(give)
        : `asks for ${cardList(get)}`;
  return `${who} sent a trade offer: ${what}.${tail}`;
}

/** The review's title, and each side's Add (2026-12-03). */
export const REVIEW_OFFER = "Review offer";
export const ADD_TO_SIDE = "Add";
/** Under an empty side of the review. */
export const SIDE_EMPTY_GIVE = "Nothing from you yet.";
export const SIDE_EMPTY_GET = "Nothing from them yet.";
/** Why Send is off: neither side holds a card. */
export const OFFER_NEEDS_A_CARD = "Add a card to either side to send it.";
/**
 * The shelf of cards on an offer that no shown binder holds: a card
 * asked for from the catalogue, or one from a private binder (the card
 * goes on the offer, the binder stays private).
 */
export const ASKED_FOR = "On this offer";
/** A card on "You give" that is not in your binders, refused. */
export const GIVE_NOT_YOURS = "Only cards in your own binders can go on You give.";

/** Why an answer to an offer did not go, by the server's reason. */
export function offerProblem(reason: string | null): string {
  switch (reason) {
    case "closed":
      return "This offer is finished.";
    case "not-your-turn":
      return "It's their move.";
    case "blocked":
      return "You can't trade with this player.";
    case "not-found":
      return "That binder or offer isn't there any more.";
    case "empty":
      return "Pick a card first.";
    case "not-yours":
      return GIVE_NOT_YOURS;
    default:
      return OFFER_DROPPED;
  }
}
