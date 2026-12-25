import "server-only";

import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase/admin";

/**
 * Finding a shop by name, @handle or town, from the search on the Feed.
 *
 * Published listings only, the same rule the directory and the nearby
 * list keep: a draft is an imported candidate nobody approved. Shops
 * and vendors both, because a player at a show types the booth's name
 * the same way they type a store's.
 */

export interface FoundStore {
  storeId: string;
  /** The @handle without the "@" (2026-12-25); its id before the migration. */
  handle: string;
  name: string;
  city: string | null;
  region: string | null;
  verified: boolean;
}

const LIMIT = 8;

/** PostgREST reads a quoted filter value verbatim, commas and dots included. */
function quoteFilterValue(value: string): string {
  return `"${value.replace(/["\\]/g, "\\$&")}"`;
}

export async function searchStores(query: string): Promise<FoundStore[]> {
  /* "@dragonslair" is a handle search: the "@" is how it is written,
     not part of it. */
  const trimmed = query.trim().replace(/^@+/, "").trim();
  if (!isSupabaseConfigured() || trimmed.length < 2) return [];

  const escaped = trimmed.replace(/[\\%_]/g, "\\$&");
  const like = quoteFilterValue(`%${escaped}%`);

  const admin = getSupabaseAdmin();
  let { data, error } = await admin
    .from("stores")
    .select("id, handle, name, city, region, verified_at")
    .eq("listing_state", "published")
    .or(`name.ilike.${like},handle.ilike.${like},city.ilike.${like}`)
    .order("name")
    .limit(LIMIT);

  /* 42703: before the handle migration, by name and town as before. */
  if (error?.code === "42703") {
    const before = await admin
      .from("stores")
      .select("id, name, city, region, verified_at")
      .eq("listing_state", "published")
      .or(`name.ilike.${like},city.ilike.${like}`)
      .order("name")
      .limit(LIMIT);
    data = (before.data ?? []).map((row) => ({ ...row, handle: row.id }));
    error = before.error;
  }

  if (error) {
    /* Thrown, not []: "nothing matched" is only said when it is true. */
    throw new Error(`Could not search stores: ${error.message}`);
  }

  return (data ?? []).map((row) => ({
    storeId: row.id,
    handle: row.handle,
    name: row.name,
    city: row.city,
    region: row.region,
    verified: row.verified_at !== null,
  }));
}
