/**
 * Whether a store post's title only repeats the event it carries. A
 * store writes "OP-12 Prerelease, Saturday" over a card that already
 * says "OP-12 Prerelease", and the founder saw the name twice
 * (2026-12-25). When the title is the event's name, or starts with it
 * as a whole word, the title is not drawn and the event card carries
 * the name; the words under it stay.
 *
 * Twinned byte for byte: src/lib/feed/post-title.ts (the website's
 * store-post-card.tsx) and mobile/src/post-title.ts (the app's).
 * tests/unit/filter-chip.test.ts fails if the two drift.
 */
export function titleRepeatsEvent(
  title: string,
  eventName: string | null | undefined,
): boolean {
  if (!eventName) return false;
  const tidy = (text: string) => text.trim().replace(/\s+/g, " ").toLowerCase();
  const said = tidy(title);
  const name = tidy(eventName);
  if (!name) return false;
  if (said === name) return true;
  if (!said.startsWith(name)) return false;
  /* "OP-12 Prerelease, Saturday" repeats "OP-12 Prerelease"; "Openers
     night" does not repeat "Open". */
  return !/[\p{L}\p{N}]/u.test(said.charAt(name.length));
}
