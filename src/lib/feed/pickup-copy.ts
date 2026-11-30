/**
 * A pickup's words: the cards a friend put in one binder that day, as a
 * Feed post. The founder (2026-11-29): "chunc added eb05 manga
 * shirahoshi (wont actually say this text itll have a pic of the card)
 * to their PC binder. then friends can comment like 'omg he finally got
 * it'." So the line names the binder and the count, and the art does
 * the rest.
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

/** "added 3 cards to", before the binder's name, which is a link. */
export function pickupLead(total: number): string {
  return `added ${total === 1 ? "a card" : `${total} cards`} to`;
}

/** "added 3 cards to their PC binder". */
export function pickupLine(
  total: number,
  binderName: string | null | undefined,
): string {
  return `${pickupLead(total)} ${binderPhrase(binderName)}`;
}

/** The binder tile's door, at the head of a pickup's row. */
export const OPEN_BINDER = "Open";

/** "2 you're looking for", in the accent. */
export function lookingForLine(count: number): string {
  return `${count} you're looking for`;
}

/** Cards drawn before the rest are counted on a "+N" tile. */
export const PICKUP_SHOWN = 6;
