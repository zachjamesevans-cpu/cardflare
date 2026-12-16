import "server-only";

import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase/admin";
import type { ShopBundleRow } from "@/lib/supabase/types";

/**
 * The shop's sets (public.shop_bundles), as the console sees them: every
 * row, draft or live, released or not. Not the pack sets of
 * pack-sets.ts; these are the bundles the shop sells whole, for Embers
 * and, with an App Store product, for money.
 *
 * No admin check in here: every caller goes through `requireAdmin` at
 * the action layer first, the same rule as catalog.ts.
 */

export interface ShopSetEntry {
  slug: string;
  name: string;
  tagline: string;
  /** The cosmetic slugs in it, in order. */
  items: string[];
  priceEmbers: number;
  /** Its money price in US cents, or null for Embers only. */
  priceCents: number | null;
  appleProductId: string | null;
  status: "live" | "draft";
  /** When it opens in the shop (UTC), or null for "as soon as live". */
  releaseAt: string | null;
}

/** Every set, in the shop's own order. Empty before the shop migration. */
export async function listShopSets(): Promise<ShopSetEntry[]> {
  if (!isSupabaseConfigured()) return [];
  const { data, error } = await getSupabaseAdmin()
    .from("shop_bundles")
    .select("*")
    .order("position");
  if (error || !data) {
    if (error) console.error("Could not read the shop's sets", error);
    return [];
  }
  return (data as ShopBundleRow[]).map((row) => ({
    slug: row.slug,
    name: row.name,
    tagline: row.tagline,
    items: row.items ?? [],
    priceEmbers: row.price_embers,
    priceCents: row.price_cents ?? null,
    appleProductId: row.apple_product_id ?? null,
    status: row.status,
    releaseAt: row.release_at ?? null,
  }));
}

async function updateSet(
  slug: string,
  patch: Partial<ShopBundleRow>,
): Promise<boolean> {
  if (!isSupabaseConfigured()) return false;
  const { data, error } = await getSupabaseAdmin()
    .from("shop_bundles")
    .update(patch)
    .eq("slug", slug)
    .select("slug");
  if (error) {
    console.error("Could not change the shop set", error);
    return false;
  }
  return (data ?? []).length > 0;
}

/** Live puts it on sale (from its release moment); draft takes it off. */
export function setShopSetStatus(slug: string, status: "live" | "draft") {
  return updateSet(slug, { status });
}

/** Schedules a set's release, or clears it with null for "as soon as live". */
export function setShopSetRelease(slug: string, releaseAt: string | null) {
  return updateSet(slug, { release_at: releaseAt });
}
