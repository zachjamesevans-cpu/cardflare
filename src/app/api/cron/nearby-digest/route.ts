import { runNearbyDigest } from "@/lib/notifications/nearby-digest";
import { isSupabaseConfigured } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * The daily nearby digest (src/lib/notifications/nearby-digest.ts).
 *
 * Runs every hour, on the hour, called by Supabase's pg_cron
 * (supabase/migrations/20261226100000_nearby_digest_schedule.sql), not
 * vercel.json: the Hobby plan allows a Vercel cron once a day. Each run
 * sends to the players whose
 * local clock is in the 18:00 hour, so everybody hears at six in the
 * evening wherever they are. Once per player per local day: the
 * notice's dedupe key names the day, and whoever already has it is
 * skipped before any work is done for them.
 *
 * Guarded by CRON_SECRET, and fail-closed.
 */
export async function GET(request: Request): Promise<Response> {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return new Response("Unauthorized", { status: 401 });
  }

  if (!isSupabaseConfigured()) {
    return Response.json({ ok: false, reason: "unconfigured" }, { status: 503 });
  }

  const run = await runNearbyDigest(new Date());
  return Response.json({ ok: true, ...run });
}
