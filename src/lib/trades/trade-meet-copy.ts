/**
 * Where to meet, on an agreed trade that is not done yet (2026-12-21):
 * "You both go to Card Cavern. Next night: Friday." One line on the
 * trade's card and nowhere else. The block that offered this in every
 * chat was taken out on purpose; this is said once, when there is
 * something to hand over, and only for a store both of them saved.
 *
 * Pure, and twinned at mobile/src/trade-meet-copy.ts
 * (tests/unit/trade-meet-copy.test.ts).
 */
export interface MeetAt {
  storeName: string;
  nextEventAt: string | null;
  timeZone: string;
  /** Both people have the store saved. */
  shared: boolean;
}

const DAY = 24 * 60 * 60 * 1000;

export function meetAtLine(
  meet: MeetAt | null | undefined,
  now = Date.now(),
): string | null {
  if (!meet?.shared) return null;
  const both = `You both go to ${meet.storeName}.`;
  const at = meet.nextEventAt ? Date.parse(meet.nextEventAt) : Number.NaN;
  if (!Number.isFinite(at) || at < now) return both;
  try {
    /* A weekday means this week; past that it needs its date. */
    const day = new Intl.DateTimeFormat("en-US", {
      timeZone: meet.timeZone,
      weekday: at - now < 6 * DAY ? "long" : "short",
      ...(at - now < 6 * DAY ? {} : { month: "short", day: "numeric" }),
    }).format(at);
    return `${both} Next night: ${day}.`;
  } catch {
    return both;
  }
}
