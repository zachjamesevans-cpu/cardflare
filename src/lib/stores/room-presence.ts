import "server-only";

import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase/admin";

/**
 * "Show me in rooms when I'm at a store" (2026-11-29). Being at a store
 * seats you in its room (enter-store-room.ts); this is the account's way
 * to say no. The room shows who is physically there and the Feed shows
 * what people just picked up, which together say a lot about where
 * someone and their cards are right now. Off, the check-in still pays.
 */

export async function showInRoomsFor(playerId: string): Promise<boolean> {
  if (!isSupabaseConfigured()) return true;
  const { data, error } = await getSupabaseAdmin()
    .from("players")
    .select("show_in_rooms")
    .eq("id", playerId)
    .maybeSingle();
  if (error) {
    /* 42703: before the migration, everyone is shown, as before. */
    if (error.code !== "42703") console.error("Could not read show_in_rooms", error);
    return true;
  }
  return data?.show_in_rooms !== false;
}

export async function setShowInRooms(
  playerId: string,
  on: boolean,
): Promise<{ ok: boolean }> {
  if (!isSupabaseConfigured()) return { ok: false };
  const { error } = await getSupabaseAdmin()
    .from("players")
    .update({ show_in_rooms: on })
    .eq("id", playerId);
  if (error) {
    console.error("Could not set show_in_rooms", error);
    return { ok: false };
  }
  return { ok: true };
}
