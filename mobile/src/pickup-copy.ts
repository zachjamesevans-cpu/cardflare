/**
 * A pickup's words: the cards a friend put in one binder that day, as a
 * Feed post. The founder (2026-11-29): "chunc added eb05 manga
 * shirahoshi (wont actually say this text itll have a pic of the card)
 * to their PC binder. then friends can comment like 'omg he finally got
 * it'." So the line names the binder ("Added to PC"), and the art
 * does the rest.
 *
 * Free of imports so the app carries a word-for-word twin
 * (mobile/src/pickup-copy.ts).
 */

/** "their PC binder", never "their PC binder binder". */
export function binderPhrase(name: string | null | undefined): string {
  const trimmed = (name ?? "").trim();
  if (!trimmed) return "their binder";
  return /binder$/i.test(trimmed) ? `their ${trimmed}` : `their ${trimmed} binder`;
}

/**
 * "Added to", before the binder's name, which is a link. Short since
 * 2026-12-25: the cards are in the row underneath, so the line names
 * only where they went ("Added to PC").
 */
export const PICKUP_LEAD = "Added to";

/** The binder as the line names it: its own name, as the owner wrote it. */
export function pickupBinderName(name: string | null | undefined): string {
  const trimmed = (name ?? "").trim();
  return trimmed || "a binder";
}

/** "Added to PC". */
export function pickupLine(binderName: string | null | undefined): string {
  return `${PICKUP_LEAD} ${pickupBinderName(binderName)}`;
}

/** "2 you're looking for", in the accent. */
export function lookingForLine(count: number): string {
  return `${count} you're looking for`;
}

/** Cards drawn before the rest are counted on a "+N" tile. */
export const PICKUP_SHOWN = 6;
