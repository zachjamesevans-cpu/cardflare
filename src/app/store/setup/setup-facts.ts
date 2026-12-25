import "server-only";

import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase/admin";

/**
 * The two facts about a store the wizard needs that the owner's page
 * row (`storePageFor`) does not carry: whether cardflare has verified
 * it (the preview wears the same mark the public page does) and whether
 * it has a pin on the map yet (the store page step says so).
 *
 * A failed read is "not yet" on both: the preview loses a tick and the
 * pin button still works, which is the gentle way to be wrong.
 */
export async function setupFacts(
  storeId: string,
): Promise<{ verified: boolean; pinned: boolean }> {
  if (!isSupabaseConfigured()) return { verified: false, pinned: false };
  const { data, error } = await getSupabaseAdmin()
    .from("stores")
    .select("verified_at, latitude, longitude")
    .eq("id", storeId)
    .maybeSingle();
  if (error) {
    console.error("Could not read the store's setup facts", error);
    return { verified: false, pinned: false };
  }
  return {
    verified: (data?.verified_at ?? null) !== null,
    pinned: data?.latitude != null && data?.longitude != null,
  };
}
