/**
 * Scrydex's account usage (GET /account/v1/usage), shaped for the admin
 * console: how many credits are left this period, how fast they are
 * going, and whether that pace runs out before the period resets.
 *
 * Every card price, price history, catalogue import and card scan
 * spends credits (a scan five, a history about three), so the founder
 * watches one number instead of finding out from a failed request.
 * No server code here, so tests read it.
 */

export interface ScrydexUsage {
  remaining: number;
  used: number;
  overage: number;
  /** The period's last moment, ISO. */
  resets: string;
  /** Credits used on the last full day reported. */
  today: number;
  /** Mean credits a day over the period so far. */
  perDay: number;
  /** At that pace the credits run out before the reset. */
  runsOut: boolean;
}

function count(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) && value >= 0
    ? value
    : null;
}

export function shapeUsage(body: unknown, now = Date.now()): ScrydexUsage | null {
  const data =
    typeof body === "object" && body !== null
      ? ((body as { data?: unknown }).data as Record<string, unknown> | undefined)
      : undefined;
  if (!data || typeof data !== "object") return null;
  /* The docs name it two ways; the live answer says credits_remaining. */
  const remaining = count(data.credits_remaining) ?? count(data.remaining_credits);
  const used = count(data.total_credits_consumed) ?? count(data.used_credits) ?? 0;
  const resets = typeof data.period_end === "string" ? data.period_end : null;
  if (remaining === null || !resets) return null;

  const days = Array.isArray(data.daily_usage)
    ? data.daily_usage
        .map((day) => count((day as { credits_consumed?: unknown })?.credits_consumed))
        .filter((value): value is number => value !== null)
    : [];
  const perDay = days.length > 0 ? days.reduce((a, b) => a + b, 0) / days.length : 0;
  const daysLeft = Math.max(0, (new Date(resets).getTime() - now) / 86_400_000);
  return {
    remaining,
    used,
    overage: count(data.overage_credits_consumed) ?? 0,
    resets,
    today: days.at(-1) ?? 0,
    perDay: Math.round(perDay),
    runsOut: perDay * daysLeft > remaining,
  };
}
