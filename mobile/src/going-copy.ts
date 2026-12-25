/**
 * The words around Going, the app's copy of the website's
 * src/lib/events/going-copy.ts, word for word, and
 * tests/unit/nights-parity.test.ts holds the two together.
 *
 * The founder (2026-10-03): "What if, you just say you're going to an
 * event. Or a tournament night. That room stays 'open' and anyone can
 * go into there and see who is looking for which cards before the
 * tournament or event starts."
 */

export const GOING = "Going";
export const YOURE_GOING = "You're going";
export const PRE_START_PITCH =
  "See who's going and what they're hunting. Say you're going and your Flares and trade binders join the board.";
export const YOURE_ON_THE_BOARD = "You're going. Your Flares are on the board.";
export const NO_NIGHTS =
  "No nights near you yet. Follow a store to see its nights here.";
export const SCAN_OR_CODE = "Scan or enter a code";

/** "Nobody going yet", "1 going", "12 going". */
export function goingLine(n: number): string {
  if (n <= 0) return "Nobody going yet";
  return `${n} going`;
}

/* Who's going (2026-12-01): tap "{n} going" for everyone going, their
   picture and the binder they're bringing, their trade binder unless
   they picked one for the night. */
export const WHOS_GOING = "Who's going";
export const NO_TRADE_BINDER = "No trade binder";
export const SIGN_IN_TO_SEE_GOING = "Sign in to see who's going and what they're bringing.";
export const NOBODY_GOING_YET = "Nobody's said they're going yet.";

/** "Has 3 you're looking for", or nothing. */
export function hasLine(n: number): string | null {
  return n > 0 ? `Has ${n} you're looking for` : null;
}

/** "+1 more" beside the binder shown, for a second trade binder. */
export function moreBindersLine(n: number): string | null {
  return n > 0 ? `+${n} more` : null;
}

/* Who's going is for the people going (2026-12-01). */
/* Short, with the button right under it (2026-12-24): say you're going
   and the list opens on the spot. */
export const GOING_LOCKED = "Only people going can see who else is.";
