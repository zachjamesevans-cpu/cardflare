import "server-only";

import { leaveEvent } from "@/lib/events/participants";
import { liveEventIds } from "@/lib/events/rooms";
import { sessionForPlayer } from "@/lib/players/accounts";
import { milesBetween } from "@/lib/stores/nearby";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase/admin";

/**
 * Walking away from the store takes you out of its room. The founder
 * (2026-11-29): "if i walk away from that location and open up
 * cardflare again it should have me leave the room automatically."
 *
 * The other half of enter-store-room.ts, run by the same look the app
 * makes as it opens. Generous on purpose: a phone's fix inside a store
 * wanders, and being thrown out of the room you are standing in is far
 * worse than staying in one a little after you leave. So it takes you
 * out only well beyond the store (LEAVE_RADIUS_METERS, over three times
 * the radius that puts you in), only of a room that has actually
 * started (a night you said Going to is not left from home on the way
 * there), and takes your open Flares off that board with you.
 */
export const LEAVE_RADIUS_METERS = 500;

const METERS_PER_MILE = 1609.344;

export async function leaveRoomsAway(
  playerId: string,
  latitude: number,
  longitude: number,
  now: number = Date.now(),
): Promise<number> {
  if (!isSupabaseConfigured()) return 0;
  try {
    const session = await sessionForPlayer(playerId);
    if (!session) return 0;
    const admin = getSupabaseAdmin();

    const { data: seats } = await admin
      .from("event_participants")
      .select("event_id")
      .eq("player_session_id", session.id);
    const live = await liveEventIds(
      (seats ?? []).map((row) => row.event_id),
      now,
    );
    if (live.size === 0) return 0;

    const { data: rooms } = await admin
      .from("events")
      .select("id, starts_at, stores(latitude, longitude)")
      .in("id", [...live]);

    let left = 0;
    for (const room of rooms ?? []) {
      if (room.starts_at && Date.parse(room.starts_at) > now) continue;
      const store = Array.isArray(room.stores) ? room.stores[0] : room.stores;
      if (store?.latitude == null || store?.longitude == null) continue;
      const meters =
        milesBetween(
          { latitude, longitude },
          { latitude: store.latitude, longitude: store.longitude },
        ) * METERS_PER_MILE;
      if (meters <= LEAVE_RADIUS_METERS) continue;

      await leaveEvent(room.id, session.id);
      await admin
        .from("flares")
        .update({ status: "cancelled", updated_at: new Date(now).toISOString() })
        .eq("event_id", room.id)
        .eq("player_session_id", session.id)
        .eq("status", "open");
      left += 1;
    }
    return left;
  } catch (error) {
    console.error(
      "Could not take the player out of rooms they walked away from",
      error,
    );
    return 0;
  }
}
