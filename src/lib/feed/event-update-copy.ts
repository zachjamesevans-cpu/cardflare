/**
 * A changed night's words, for the Feed (2026-11-29: "the feed should
 * show stores events updated"). Free of imports so the app carries a
 * word-for-word twin (mobile/src/event-update-copy.ts).
 */

/** The headline: "Cancelled: OP-12 Prerelease" or "Updated: OP-12 Prerelease". */
export function eventUpdateTitle(cancelled: boolean, eventName: string): string {
  return `${cancelled ? "Cancelled" : "Updated"}: ${eventName}`;
}

/** What is true now: "Now Saturday, Dec 6 at 7:00 PM", nothing when cancelled. */
export function eventUpdateWhen(
  cancelled: boolean,
  startsAt: string,
  timeZone: string,
): string | null {
  if (cancelled) return null;
  const when = new Intl.DateTimeFormat("en-US", {
    weekday: "long",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone,
  }).format(new Date(startsAt));
  return `Now ${when}`;
}

export const SEE_EVENT = "See the event";
