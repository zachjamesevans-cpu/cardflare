import { askAboutAgreedOffers } from "@/lib/notifications/trade-check";
import { isSupabaseConfigured } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * "Did you and Maya trade?", the day after an offer was agreed and never
 * confirmed. See `askAboutAgreedOffers`; each side is asked once per
 * offer, so a rerun asks nobody twice.
 *
 * Runs at 18:30 UTC, early afternoon in New York and mid-morning in Los
 * Angeles. Guarded by CRON_SECRET, and fail-closed.
 */
export async function GET(request: Request): Promise<Response> {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return new Response("Unauthorized", { status: 401 });
  }

  if (!isSupabaseConfigured()) {
    return Response.json({ ok: false, reason: "unconfigured" }, { status: 503 });
  }

  return Response.json({ ok: true, ...(await askAboutAgreedOffers()) });
}
