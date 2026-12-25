/**
 * The words on the way in for a store (2026-12-25, the store signup
 * pass): one door, "I run a shop", whether the shop is already in the
 * directory (claim it) or not (add it). Free to set up; Ultra is offered
 * once the store is on. Plain on purpose: `mobile/src/store-start-copy.ts`
 * is the app's copy, byte for byte, held by tests/unit/store-start.test.ts.
 */

/** Where the door is, on the website. The app opens it there. */
export const STORE_START_PATH = "/stores/start";

/** The row in the app's Settings and the website's footer. */
export const RUN_A_STORE = "Run a store?";
export const GET_SET_UP = "Get your shop on cardflare. Free to set up.";

/** On an unclaimed store page. */
export const IS_THIS_YOURS = "Is this your shop?";
export const CLAIM_IT = "Claim it";

/** The flow itself. */
export const START_TITLE = "Get your shop on cardflare";
export const START_LEDE =
  "Find your shop, claim it or add it, and be live tonight. Free to set up.";
export const FIND_YOUR_SHOP = "Find your shop";
export const SEARCH_PLACEHOLDER = "Shop name or city";
export const NOT_LISTED = "Not listed? Add your shop";
export const ADD_YOUR_SHOP = "Add your shop";
export const CLAIM_THIS_SHOP = "This is my shop";
export const ALREADY_CLAIMED = "Already on cardflare";

/** After a claim. */
export const CLAIM_SENT_TITLE = "We have your claim";
export const CLAIM_SENT_BODY =
  "A person at cardflare checks it, usually within a day. We'll email you the moment it's yours.";
export const CLAIM_APPROVED_TITLE = "It's yours";
export const CLAIM_APPROVED_BODY = "Your shop is on cardflare. Let's set it up.";

/** The finish line of setup. */
export const YOURE_LIVE = "You're live";
export const PRINT_COUNTER_CODE = "Print your counter code";
export const SHARE_YOUR_PAGE = "Share your page";
export const POST_FIRST_UPDATE = "Post your first update";
