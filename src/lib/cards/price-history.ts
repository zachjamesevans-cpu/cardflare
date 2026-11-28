import "server-only";

import {
  SCRYDEX_BASE_URL,
  SCRYDEX_GAMES,
  SCRYDEX_KEY,
} from "@/lib/cards/providers/scrydex/adapter";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase/admin";
import type { GameSlug } from "@/lib/players/games-catalog";

import { HISTORY_DAYS, shapeHistory, type PriceHistory } from "./price-shape";

/**
 * A card's daily near-mint prices over six months, from Scrydex's
 * price_history, for the chart under the price.
 *
 * Asked for only when a card's price panel is on screen (the panel
 * fetches it; a crawler reading the page never does), and kept a day
 * in Next's data cache: Scrydex adds one day at a time, and a history
 * request costs more than a card (two pages of a hundred days).
 */
export const HISTORY_CACHE_SECONDS = 24 * 60 * 60;

/** Scrydex pages its history a hundred days at a time. */
const PAGE_SIZE = 100;

export async function cardPriceHistory(cardId: string): Promise<PriceHistory> {
  if (!isSupabaseConfigured()) return { state: "unavailable" };
  const key = process.env.SCRYDEX_API_KEY?.trim();
  const team = process.env.SCRYDEX_TEAM_ID?.trim();
  if (!key || !team) return { state: "unavailable" };

  const { data: card, error } = await getSupabaseAdmin()
    .from("cards")
    .select("game, provider_key, provider_external_id")
    .eq("id", cardId)
    .maybeSingle();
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

  const externalId: string = card.provider_external_id;
  const url = (page: number) =>
    `${SCRYDEX_BASE_URL}/${segment}/v1/cards/${encodeURIComponent(
      externalId,
    )}/price_history?days=${HISTORY_DAYS}&condition=NM&page=${page}&page_size=${PAGE_SIZE}`;
  const pages = Math.ceil((HISTORY_DAYS + 1) / PAGE_SIZE);

  try {
    const bodies = await Promise.all(
      Array.from({ length: pages }, async (_, index) => {
        const response = await fetch(url(index + 1), {
          headers: { "x-api-key": key, "x-team-id": team, accept: "application/json" },
          next: {
            revalidate: HISTORY_CACHE_SECONDS,
            tags: [`card-price-history:${cardId}`],
          },
          signal: AbortSignal.timeout(10_000),
        });
        if (!response.ok) throw new Error(`price history ${response.status}`);
        return (await response.json()) as unknown;
      }),
    );
    return shapeHistory(bodies);
  } catch {
    return { state: "unavailable" };
  }
}
