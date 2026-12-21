import "server-only";

import { afterResponse } from "@/lib/after-response";
import {
  SCRYDEX_BASE_URL,
  SCRYDEX_GAMES,
  SCRYDEX_KEY,
} from "@/lib/cards/providers/scrydex/adapter";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase/admin";
import type { GameSlug } from "@/lib/players/games-catalog";

import {
  historyDays,
  HISTORY_DAYS,
  shapeSeries,
  type PriceHistory,
  type PrintingPrices,
} from "./price-shape";
import {
  gapDays,
  HISTORY_CREDITS,
  HISTORY_MAX_AGE_MS,
  HISTORY_PAGE_DAYS,
  mergeSeries,
  trimSeries,
  withToday,
  type Series,
} from "./price-store-rules";
import { countSpend, priceCreditsLeft } from "./scrydex-spend";

/**
 * A card's daily near-mint prices, from Scrydex's price_history, for the
 * chart under the price.
 *
 * Asked for only when a card's price panel is on screen (the panel
 * fetches it; a crawler reading the page never does). It is the dearest
 * thing a card page asks for: three credits a page of a hundred days,
 * two pages for six months, and until 2026-12-21 both were read again
 * for every card every day. Now the days are kept in card_price_history:
 *
 * - the first look reads the newest page, enough for the 7D, 1M and 3M
 *   pills; the older page is read when somebody picks 6M (`full`);
 * - after that only the missing days are read, once a week at most, and
 *   the days in between end on the price we already hold.
 */
export const HISTORY_CACHE_SECONDS = 24 * 60 * 60;

type Kept = { series: Series; full: boolean; fetchedAt: string };

export async function cardPriceHistory(
  cardId: string,
  full = false,
): Promise<PriceHistory> {
  if (!isSupabaseConfigured()) return { state: "unavailable" };
  const key = process.env.SCRYDEX_API_KEY?.trim();
  const team = process.env.SCRYDEX_TEAM_ID?.trim();
  if (!key || !team) return { state: "unavailable" };

  const admin = getSupabaseAdmin();
  const [{ data: card, error }, stored, price] = await Promise.all([
    admin
      .from("cards")
      .select("game, provider_key, provider_external_id")
      .eq("id", cardId)
      .maybeSingle(),
    admin
      .from("card_price_history")
      .select("series, full_length, fetched_at")
      .eq("card_id", cardId)
      .maybeSingle(),
    admin
      .from("card_prices")
      .select("printings, fetched_at")
      .eq("card_id", cardId)
      .maybeSingle(),
  ]);
  if (error) return { state: "unavailable" };
  const segment = card ? SCRYDEX_GAMES[card.game as GameSlug] : undefined;
  if (
    !card ||
    card.provider_key !== SCRYDEX_KEY ||
    !card.provider_external_id ||
    !segment
  ) {
    return { state: "none" };
  }

  const canKeep = !stored.error;
  const kept: Kept | null = stored.data
    ? {
        series: (stored.data.series ?? {}) as Series,
        full: stored.data.full_length,
        fetchedAt: stored.data.fetched_at,
      }
    : null;
  const answer = (series: Series, isFull: boolean): PriceHistory => {
    const shaped = shapeSeries(
      price.data
        ? withToday(
            series,
            (price.data.printings ?? []) as PrintingPrices[],
            price.data.fetched_at,
          )
        : series,
    );
    return shaped.state === "ok" && !isFull ? { ...shaped, partial: true } : shaped;
  };

  /* Which days are missing: the newest page, the older one, or the few
     since the last look. */
  const old = kept && Date.now() - Date.parse(kept.fetchedAt) > HISTORY_MAX_AGE_MS;
  const gap = kept ? gapDays(kept.fetchedAt) : 0;
  const asks: { days: number; page: number }[] = [];
  if (!kept || (old && gap > HISTORY_PAGE_DAYS)) {
    asks.push({ days: HISTORY_DAYS, page: 1 });
  } else if (old) {
    asks.push({ days: gap, page: 1 });
  }
  if (full && !kept?.full) asks.push({ days: HISTORY_DAYS, page: 2 });
  if (kept && asks.length === 0) return answer(kept.series, kept.full);

  if ((await priceCreditsLeft()) < asks.length * HISTORY_CREDITS) {
    return kept ? answer(kept.series, kept.full) : { state: "unavailable" };
  }

  const externalId: string = card.provider_external_id;
  try {
    const pages = await Promise.all(
      asks.map(async ({ days, page }) => {
        const response = await fetch(
          `${SCRYDEX_BASE_URL}/${segment}/v1/cards/${encodeURIComponent(
            externalId,
          )}/price_history?days=${days}&condition=NM&page=${page}&page_size=${HISTORY_PAGE_DAYS}`,
          {
            headers: {
              "x-api-key": key,
              "x-team-id": team,
              accept: "application/json",
            },
            /* Kept by us, or by Next where we cannot (prices.ts). */
            ...(canKeep
              ? { cache: "no-store" as const }
              : {
                  next: {
                    revalidate: HISTORY_CACHE_SECONDS,
                    tags: [`card-price-history:${cardId}`],
                  },
                }),
            signal: AbortSignal.timeout(10_000),
          },
        );
        if (!response.ok) throw new Error(`price history ${response.status}`);
        if (canKeep) countSpend("history", HISTORY_CREDITS);
        return (await response.json()) as unknown;
      }),
    );
    const series = trimSeries(
      mergeSeries(kept?.series ?? {}, historyDays(pages)),
      HISTORY_DAYS + 1,
    );
    const isFull = full || kept?.full === true;
    if (canKeep) {
      /* Only a read of the newest days makes the chart new again. */
      const newest = asks.some((ask) => ask.page === 1);
      afterResponse(async () => {
        const { error: keepError } = await admin.from("card_price_history").upsert(
          {
            card_id: cardId,
            series,
            full_length: isFull,
            fetched_at: newest || !kept ? new Date().toISOString() : kept.fetchedAt,
          },
          { onConflict: "card_id" },
        );
        if (keepError) console.error("Could not keep a chart", keepError.message);
      });
    }
    return answer(series, isFull);
  } catch {
    return kept ? answer(kept.series, kept.full) : { state: "unavailable" };
  }
}
