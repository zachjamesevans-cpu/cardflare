/**
 * Checking in at a game store: the words. The founder (2026-11-29):
 * "even just checking in at a game store should give embers, even if
 * there's no tournament ... 1 ember per check in, then 5 for cardflare
 * ultra stores ... once per day."
 *
 * Free of imports so the app carries a word-for-word twin
 * (mobile/src/check-in-copy.ts).
 */

/**
 * Being there is the check-in (2026-11-29): "if you're there and you
 * open the app, it should just give you the embers." What the banner's
 * chip says once it has: "+1 Ember", "+5 Embers", then "Checked in".
 */
export const CHECKED_IN = "Checked in";
export function checkedInChip(earned: number): string {
  return earned > 0 ? `+${earned} Ember${earned === 1 ? "" : "s"}` : CHECKED_IN;
}

/** The first-in bonus, under the store's name: "+2 for starting the room". */
export function roomStartedLine(started: number): string {
  return `+${started} Embers for starting the room`;
}
