/**
 * The words around messaging a store (2026-12-25, the store inbox):
 * a player writes to a store from its page and the store's staff answer
 * from the store console, as the store. Plain on purpose, no server
 * import: `mobile/src/store-inbox-copy.ts` is the app's copy, byte for
 * byte, and tests/unit/store-inbox.test.ts holds the two together.
 */

export const MESSAGE = "Message";
export const MESSAGES = "Messages";
export const SEND = "Send";

/** The composer's placeholder: "Message Dragon's Lair". */
export const messagePlaceholder = (store: string) => `Message ${store}`;

/** An empty conversation, before the first line. */
export const STORE_CHAT_EMPTY = "Ask about stock, events or trades.";
export const storeChatEmptyHint = (store: string) => `${store} replies here.`;

export const SIGN_IN_TO_MESSAGE = "Sign in to message this store.";
export const COULD_NOT_SEND = "Could not send that. Try again.";

/** The console's inbox. */
export const INBOX_EMPTY = "No messages yet.";
export const INBOX_EMPTY_HINT =
  "When a player messages your store from its page, it lands here.";
export const replyPlaceholder = (player: string) => `Reply to ${player}`;
/** Who the player sees answering: always the store, never the person. */
export const REPLYING_AS = (store: string) => `Replying as ${store}`;

/** The upper bound on one message, both sides. */
export const STORE_MESSAGE_MAX = 2000;
