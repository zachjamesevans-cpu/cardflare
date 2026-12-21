import "server-only";

import { afterResponse } from "@/lib/after-response";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase/admin";

import { dailyPriceCredits } from "./price-store-rules";

/**
 * The credits we ask Scrydex for, counted by what they were for
 * (20261221090000_card_prices.sql). Scrydex reports one total; this says
 * whether prices, charts or scans are spending it, and holds prices and
 * charts to a daily ceiling so a crawler or a busy day cannot empty the
 * month.
 */
export type SpendKind = "price" | "set" | "history" | "scan";

/** Never fails the request it is counted from. */
export function countSpend(kind: SpendKind, credits: number): void {
  if (credits <= 0 || !isSupabaseConfigured()) return;
  afterResponse(async () => {
    try {
      await getSupabaseAdmin().rpc("count_scrydex", {
        p_kind: kind,
        p_credits: credits,
      });
    } catch {
      /* Before the migration, or a blip: the count misses a few. */
    }
  });
}

/** Today's credits by kind. Null when they could not be read. */
export async function spentToday(): Promise<Record<SpendKind, number> | null> {
  if (!isSupabaseConfigured()) return null;
  const { data, error } = await getSupabaseAdmin()
    .from("scrydex_spend")
    .select("kind, credits")
    .eq("day", new Date().toISOString().slice(0, 10));
  if (error) return null;
  const spent: Record<SpendKind, number> = { price: 0, set: 0, history: 0, scan: 0 };
  for (const row of data ?? []) spent[row.kind as SpendKind] = row.credits;
  return spent;
}

/**
 * Credits left today for prices and charts. A count that cannot be read
 * does not stop prices: before the migration that is every read.
 */
export async function priceCreditsLeft(): Promise<number> {
  const limit = dailyPriceCredits(process.env.SCRYDEX_DAILY_PRICE_CREDITS);
  const spent = await spentToday();
  return spent ? Math.max(0, limit - spent.price - spent.set - spent.history) : limit;
}
