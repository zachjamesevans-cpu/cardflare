import "server-only";

import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase/admin";

/**
 * A player's home store (2026-12-24): the one shop they call home, apart
 * from the stores they follow. Private: only the player reads their own.
 *
 * Until 20261224090000_player_home_store.sql has run, the table is not
 * there; every read then answers "no home store" and a write says it
 * could not be saved, so nothing else on a page breaks.
 */

/** The store id this player calls home, or null. */
export async function homeStoreOf(playerId: string): Promise<string | null> {
  if (!isSupabaseConfigured()) return null;
  const { data, error } = await getSupabaseAdmin()
    .from("player_home_store")
    .select("store_id")
    .eq("player_id", playerId)
    .maybeSingle();
  if (error) return null;
  return (data as { store_id: string } | null)?.store_id ?? null;
}

/** Makes this store home, replacing any other. True when saved. */
export async function setHomeStore(
  playerId: string,
  storeId: string,
): Promise<boolean> {
  if (!isSupabaseConfigured()) return false;
  const { error } = await getSupabaseAdmin()
    .from("player_home_store")
    .upsert(
      { player_id: playerId, store_id: storeId, set_at: new Date().toISOString() },
      { onConflict: "player_id" },
    );
  if (error) console.error("Could not save the home store", error);
  return !error;
}

/** No home store any more. True when cleared (or there was none). */
export async function clearHomeStore(playerId: string): Promise<boolean> {
  if (!isSupabaseConfigured()) return false;
  const { error } = await getSupabaseAdmin()
    .from("player_home_store")
    .delete()
    .eq("player_id", playerId);
  if (error) console.error("Could not clear the home store", error);
  return !error;
}
