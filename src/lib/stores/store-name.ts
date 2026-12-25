import "server-only";

import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase/admin";
import { storeHandleOf, storeIdFor } from "@/lib/stores/store-lookup";
import { storePath } from "@/lib/stores/store-handle";

/**
 * A published store's name and address, for the link preview: the page
 * below it reads the rest once. `ref` is the uuid or the @handle the
 * address carried; `path` is always the handle's (/s/<handle>), so the
 * canonical URL and the preview point at the address people can read.
 * A listing that is not published is not there, the same answer
 * `publicStore` gives.
 */
export async function publicStoreName(
  ref: string,
): Promise<{ name: string; path: string } | null> {
  if (!isSupabaseConfigured()) return null;

  const storeId = await storeIdFor(ref);
  if (!storeId) return null;

  const [{ data, error }, handle] = await Promise.all([
    getSupabaseAdmin()
      .from("stores")
      .select("name, listing_state")
      .eq("id", storeId)
      .maybeSingle(),
    storeHandleOf(storeId),
  ]);

  if (error || !data || data.listing_state !== "published") return null;
  return { name: data.name, path: storePath({ storeId, handle }) };
}
