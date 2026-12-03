/**
 * What this browser keeps for the signed-in account, dropped when the
 * account leaves (sign out, sign out to make a new one, delete).
 *
 * The founder, on build 121: a new account "gave me an error ... That
 * flare was on a prior account, so it must be saving some information
 * locally." The refusal itself was the server's (see
 * 20261207090000_board_unique_index_skips_area_flares.sql), but the
 * suspicion was fair on the website: the Flare draft (the cart) sat in
 * localStorage under one key for whoever used the browser next, and
 * the next account opened /flare to the last one's cards.
 *
 * The app does the same on sign-out (mobile/src/api.ts
 * forgetAccountLocals: the composer draft via clearCache, the search
 * game chip, the last room). Recent searches are already one list per
 * account (feed/recent-searches.ts) and are left alone; device choices
 * (the backdrop, the binder hint, the store chip waved off today, the
 * voice switch, the tour notes) belong to the browser, not the person.
 *
 * Client-safe and free of imports, so a sign-out button can call it on
 * submit and a unit test can call it with a stand-in storage.
 */

/** The Flare draft (components/flares/draft.ts DRAFT_KEY). */
export const FLARE_DRAFT_KEY = "flare-draft";
/** The search's game chip (components/cards/card-search.tsx). */
export const SEARCH_GAME_KEY = "cf-search-game";

export const ACCOUNT_LOCAL_KEYS = [FLARE_DRAFT_KEY, SEARCH_GAME_KEY] as const;

/** The event the Flare cart listens for (flare-cart.ts CART_CHANGED). */
const CART_CHANGED = "cf-flare-cart";

export function forgetAccountLocals(
  storage: Pick<Storage, "removeItem"> | null = typeof window === "undefined"
    ? null
    : window.localStorage,
): void {
  if (!storage) return;
  for (const key of ACCOUNT_LOCAL_KEYS) {
    try {
      storage.removeItem(key);
    } catch {
      /* Storage refused: nothing was kept there to leak either. */
    }
  }
  /* The + and its count re-read, so they show the empty cart now. */
  if (typeof window !== "undefined") window.dispatchEvent(new Event(CART_CHANGED));
}
