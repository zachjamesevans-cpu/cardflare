/**
 * The "+" in a conversation's message box (2026-12-03), both platforms'
 * words. mobile/src/chat-cards-copy.ts is this file byte for byte, and
 * tests/unit/chat-cards.test.ts holds them together.
 *
 * The founder: a "+" left of the message box, Instagram's, that bubbles
 * open two choices, Binders and Search for a card. Cards picked from
 * either pile up in one tray; then "Send to chat" talks about them, or
 * "Offer" starts a trade with them. A card from the whole catalogue can
 * be talked about or asked for, never given: only cards in your own
 * binders go on "You give".
 */

/** Cards one share or one tray may hold. */
export const CHAT_CARDS_MAX = 20;

export const CHAT_CARDS_COPY = {
  /** The "+" button, for a screen reader. */
  plus: "Add cards",
  /** The menu's two choices. */
  binders: "Binders",
  search: "Search for a card",
  /** The picker's titles. */
  yourBinders: "Your binders",
  theirBinders: "Their binders",
  theirFlares: "Their Flares",
  searchTitle: "Search for a card",
  /** A binder with nothing in it. */
  emptyBinder: "Nothing in this binder yet.",
  noBinders: "No binders to pick from.",
  /** The card page's button, in the picker. */
  addThis: "Add to your picks",
  added: "In your picks",
  /** The tray's two ways on. */
  sendToChat: "Send to chat",
  offer: "Offer",
  /** The tray's button when the picker is filling one side of an offer. */
  done: "Done",
  clear: "Clear",
  /** An offer sheet's "+" tile, for a screen reader (2026-12-03). */
  addFromBinders: "Add cards from your binders",
  /** Said when a catalogue card cannot be given. */
  catalogueNote: "Cards from search can be talked about or asked for.",
} as const;

/** "3 picked", the tray's count. */
export function pickedCount(count: number): string {
  return `${count} picked`;
}
