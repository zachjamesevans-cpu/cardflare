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

/**
 * A set's Store choice. A set has no owners of its own (its pieces are
 * owned one by one), so hidden is simply draft. A set sells only while
 * every piece is on sale, so putting one on sale opens any piece still
 * hidden at the same moment (a piece already on sale keeps its own
 * timing, unless it would open later than the set). A piece with no
 * Embers price refuses the lot: at 0 it would be everybody's.
 */
export async function setShopSetStore(
  slug: string,
  choice: { mode: "hidden" | "now" | "scheduled"; releaseAt: string },
): Promise<{ ok: true } | { ok: false; unpriced?: string[] }> {
  if (!isSupabaseConfigured()) return { ok: false };
  const releaseAt =
    choice.mode === "scheduled" && choice.releaseAt
      ? new Date(choice.releaseAt).toISOString()
      : null;
  if (choice.mode === "hidden") {
    return (await updateSet(slug, { status: "draft", release_at: null }))
      ? { ok: true }
      : { ok: false };
  }

  const admin = getSupabaseAdmin();
  const { data: set, error: setError } = await admin
    .from("shop_bundles")
    .select("items")
    .eq("slug", slug)
    .maybeSingle();
  if (setError || !set) return { ok: false };
  const { data: pieces, error: piecesError } = await admin
    .from("cosmetics")
    .select("slug, name, status, in_shop, release_at, cost_embers")
    .in("slug", set.items ?? []);
  if (piecesError || !pieces) return { ok: false };

  const unpriced = pieces
    .filter((piece) => piece.cost_embers <= 0)
    .map((piece) => piece.name);
  if (unpriced.length > 0) return { ok: false, unpriced };

  const opensAt = releaseAt ? Date.parse(releaseAt) : -Infinity;
  const toOpen = pieces
    .filter(
      (piece) =>
        piece.status !== "live" ||
        piece.in_shop === false ||
        (piece.release_at !== null &&
          piece.release_at !== undefined &&
          Date.parse(piece.release_at) > opensAt),
    )
    .map((piece) => piece.slug);
  if (toOpen.length > 0) {
    const { error } = await admin
      .from("cosmetics")
      .update({ status: "live", in_shop: true, release_at: releaseAt })
      .in("slug", toOpen);
    if (error) {
      console.error("Could not open the set's pieces", error);
      return { ok: false };
    }
  }
  return (await updateSet(slug, { status: "live", release_at: releaseAt }))
    ? { ok: true }
    : { ok: false };
}
