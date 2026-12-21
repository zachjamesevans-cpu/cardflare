import { instantToLocal } from "@/lib/time/zone";

/**
 * Which day something at a store is, in the store's own zone, as a
 * notice says it: "today", "tomorrow", or "on Friday" for anything
 * further out. The daily jobs look a day ahead, so a run at 11am covers
 * tomorrow morning's tournament as well as tonight's locals, and calling
 * both "today" sent people out on the wrong day.
 */
export function nightDay(
  startsAt: string | number,
  timeZone: string,
  now: number = Date.now(),
): string {
  const start = new Date(startsAt);
  const dayOf = (instant: Date) =>
    Date.parse(`${instantToLocal(instant, timeZone).slice(0, 10)}T00:00:00Z`);
  const days = Math.round((dayOf(start) - dayOf(new Date(now))) / 86_400_000);
  if (days <= 0) return "today";
  if (days === 1) return "tomorrow";
  return `on ${new Intl.DateTimeFormat("en-US", { weekday: "long", timeZone }).format(start)}`;
}
