import "server-only";

import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase/admin";

/**
 * A published store's name and nothing else, for the link preview: the page
 * below it reads the rest once. A listing that is not published is not
 * there, the same answer `publicStore` gives.
 */
export async function publicStoreName(storeId: string): Promise<string | null> {
  if (!isSupabaseConfigured()) return null;

  const { data, error } = await getSupabaseAdmin()
    .from("stores")
    .select("name, listing_state")
    .eq("id", storeId)
    .maybeSingle();

  if (error || !data || data.listing_state !== "published") return null;
  return data.name;
}
