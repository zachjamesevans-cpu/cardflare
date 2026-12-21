import type { ThreadTradeFailure } from "./thread-trades";

/** The limit the forms and the server share. Here, not in the lib, so a
    client bundle can read it without dragging the server in. */
export const THREAD_TRADE_QUANTITY_MAX = 99;

/** The button above the composer, and the row in the ⋯. One name for it. */
export const WE_TRADED = "We traded";

/** Under the form: what one tap does. No code, no Embers, no waiting. */
export const WE_TRADED_HINT =
  "One tap and it's done. Both binders update and they get a message.";

/**
 * What a refused "We traded" says, in words for the person. Free of
 * server-only imports (a type import carries nothing), so the website's
 * action and the unit tests both read the same sentences.
 */
export function tradeFailureMessage(reason: ThreadTradeFailure): string {
  switch (reason) {
    case "closed":
      return "You can't message this player.";
    case "pending":
      return "One trade at a time. Wait for their answer first.";
    case "already-traded":
      return "That Flare already traded.";
    case "no-card":
      return "Pick a card from the list.";
    case "answered":
      return "That one was already answered.";
    case "not-found":
      return "That trade is not here any more.";
    case "expired":
      return "That code has changed. Scan the one on their screen now.";
    case "own-code":
      return "That's your own code. The other person scans it.";
    default:
      return "Something went wrong. Please try again in a moment.";
  }
}

/** The chat's line once a "We traded" is confirmed (2026-12-02). */
export function tradeDoneLine(cardName: string, quantity: number): string {
  return `✓ Traded ${cardName}${quantity > 1 ? ` ×${quantity}` : ""}`;
}
