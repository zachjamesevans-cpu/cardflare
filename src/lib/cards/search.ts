import "server-only";

import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase/admin";
import { compactCardNumber } from "./domain";
import type { CardPrinting, CardResult } from "./schema";

export const SEARCH_LIMIT = 20;

/**
 * A search that IS a card number answers with that card and nothing else.
 *
 * The founder (2026-11-25): "when i type in op12-034, it pulls up a bunch
 * of other cards? should really only show the exact card when I search
 * for it for all tcg's." The search ranks the exact card first, then
 * fills the list with near numbers (OP10-034, SV1-10, BLB-100). When the
 * whole query matches a card's number exactly - spacing, case and dashes
 * aside, so "op12034" counts - only those cards are kept. A partial
 * number ("OP12") or a name still gets the full ranked list.
 */
export function exactNumberOnly<T extends { canonical_card_number: string }>(
  query: string,
  rows: readonly T[],
): T[] {
  const asked = compactCardNumber(query);
  if (!/\d/.test(asked) || asked.length < 3) return [...rows];
  const exact = rows.filter(
    (row) => compactCardNumber(row.canonical_card_number) === asked,
  );
  return exact.length > 0 ? exact : [...rows];
}

/** Optional narrowing. These filter a search; they never identify a card. */
export interface CardSearchFilters {
  setCode?: string | null;
  cardType?: string | null;
  color?: string | null;
  /** The room's TCG, when a scan said which one. Never parsed from text. */
  game?: string | null;
}

interface SearchRow {
  id: string;
  canonical_card_number: string;
  exact_name: string;
  card_type: string | null;
  colors: string[];
  traits: string[];
  cost: number | null;
  power: number | null;
  counter: number | null;
  life: number | null;
  rarity: string | null;
  effect_text: string | null;
  trigger_text: string | null;
  score: number;
}

/**
 * Ranked search over the local catalog.
 *
 * Never touches the provider. The runtime path is Supabase only — a free API
 * must not be queried on every keystroke, and a mid-event dependency on
 * someone else's uptime is the same mistake as hot-linking their images.
 *
 * Calls `search_cards` rather than composing filters, because the ranking is
 * the feature and trigram similarity cannot be expressed through PostgREST.
 */
export async function searchCards(
  query: string,
  filters: CardSearchFilters = {},
): Promise<CardResult[]> {
  if (!isSupabaseConfigured()) {
    console.error("Card search rejected: Supabase is not configured.");
    return [];
  }

  const admin = getSupabaseAdmin();

  const { data, error } = await admin.rpc("search_cards", {
    search_query: query,
    result_limit: SEARCH_LIMIT,
    filter_set_code: filters.setCode ?? null,
    filter_card_type: filters.cardType ?? null,
    filter_color: filters.color ?? null,
    filter_game: filters.game ?? null,
  });

  if (error) {
    /* Thrown, not []: "nothing matched" is only said when it is true. */
    throw new Error(`Card search failed: ${error.message}`);
  }

  const rows = exactNumberOnly(query, (data ?? []) as unknown as SearchRow[]);
  if (rows.length === 0) return [];

  const [printings, games] = await Promise.all([
    printingsFor(rows.map((row) => row.id)),
    gamesFor(rows.map((row) => row.id)),
  ]);

  return rows.map((row) => ({
    id: row.id,
    game: games.get(row.id) ?? null,
    exactName: row.exact_name,
    canonicalCardNumber: row.canonical_card_number,
    cardType: row.card_type,
    colors: row.colors ?? [],
    traits: row.traits ?? [],
    cost: row.cost,
    power: row.power,
    counter: row.counter,
    life: row.life,
    rarity: row.rarity,
    effectText: row.effect_text,
    triggerText: row.trigger_text,
    printings: printings.get(row.id) ?? [],
  }));
}

/**
 * Which game each result belongs to, in one query. The search function
 * ranks across the catalogue and does not say, and a search from the
 * Feed mixes games, so a row has to.
 */
async function gamesFor(cardIds: string[]): Promise<Map<string, string>> {
  if (cardIds.length === 0) return new Map();
  const { data, error } = await getSupabaseAdmin()
    .from("cards")
    .select("id, game")
    .in("id", cardIds);
  if (error) {
    console.error("Could not read the results' games", error);
    return new Map();
  }
  return new Map((data ?? []).map((row) => [row.id, row.game as string]));
}

/**
 * Loads printings for the whole result page in one query.
 *
 * Twenty results would otherwise be twenty round trips, which is the
 * difference between search feeling instant and feeling broken on store wifi.
 */
async function printingsFor(cardIds: string[]): Promise<Map<string, CardPrinting[]>> {
  const grouped = new Map<string, CardPrinting[]>();

  const { data, error } = await getSupabaseAdmin()
    .from("card_printings")
    .select(
      "id, card_id, set_code, set_name, printing_label, variant_type, rarity, printing_name, is_promo, image_url",
    )
    .in("card_id", cardIds)
    .order("set_code");

  if (error) {
    // A card without its printings is still findable, which is the job.
    console.error("Could not load card printings", error);
    return grouped;
  }

  for (const row of data ?? []) {
    const list = grouped.get(row.card_id) ?? [];
    list.push({
      id: row.id,
      setCode: row.set_code,
      setName: row.set_name,
      printingLabel: row.printing_label,
      variantType: row.variant_type,
      rarity: row.rarity,
      printingName: row.printing_name,
      isPromo: row.is_promo,
      imageUrl: row.image_url,
    });
    grouped.set(row.card_id, list);
  }

  return grouped;
}

/**
 * How many printings exist, and how many carry a provider image URL.
 *
 * "Why are there no pictures" has three unrelated answers — the display flag
 * is off, the provider returned no URL, or the URL is on a host that is not
 * allow-listed — and from the outside they look identical. This separates the
 * first two, which is the difference between changing a setting and changing
 * the provider.
 */
export async function countPrintingImages(): Promise<{
  total: number;
  withImage: number;
}> {
  if (!isSupabaseConfigured()) return { total: 0, withImage: 0 };

  const admin = getSupabaseAdmin();
  const base = () =>
    admin.from("card_printings").select("id", { count: "exact", head: true });

  const [all, withUrl] = await Promise.all([
    base(),
    base().not("image_url", "is", null),
  ]);

  if (all.error || withUrl.error) {
    console.error("Could not count printing images", all.error ?? withUrl.error);
    return { total: 0, withImage: 0 };
  }

  return { total: all.count ?? 0, withImage: withUrl.count ?? 0 };
}

/**
 * Whether the catalogue has anything in it at all.
 *
 * Asked only when a search found nothing, to tell "no card matches"
 * from "no cards are loaded". That question needs one row, not a
 * count: counting a catalogue of six games walks every row of it,
 * and a miss must not cost more than a hit.
 */
export async function catalogueIsEmpty(): Promise<boolean> {
  if (!isSupabaseConfigured()) return true;

  const { data, error } = await getSupabaseAdmin().from("cards").select("id").limit(1);

  if (error) {
    console.error("Could not check whether the catalogue is empty", error);
    return false;
  }

  return (data ?? []).length === 0;
}

/**
 * How many cards are loaded, for the admin console's health card.
 *
 * A full count, so it is not what a search asks; `catalogueIsEmpty`
 * answers that without walking the table.
 */
export async function countCards(): Promise<number> {
  if (!isSupabaseConfigured()) return 0;

  const { count, error } = await getSupabaseAdmin()
    .from("cards")
    .select("id", { count: "exact", head: true });

  if (error) {
    console.error("Could not count cards", error);
    return 0;
  }

  return count ?? 0;
}

/**
 * One card, shaped the way a search result is, for a composer opened
 * on a card ("Post a Flare for it" on the card page). Null when there
 * is no such card.
 */
export async function cardResultById(cardId: string): Promise<CardResult | null> {
  if (!isSupabaseConfigured()) return null;
  const { data: row, error } = await getSupabaseAdmin()
    .from("cards")
    .select(
      "id, game, exact_name, canonical_card_number, card_type, colors, traits, cost, power, counter, life, rarity, effect_text, trigger_text",
    )
    .eq("id", cardId)
    .maybeSingle();
  if (error || !row) return null;
  const printings = await printingsFor([row.id]);
  return {
    id: row.id,
    game: row.game,
    exactName: row.exact_name,
    canonicalCardNumber: row.canonical_card_number,
    cardType: row.card_type,
    colors: row.colors ?? [],
    traits: row.traits ?? [],
    cost: row.cost,
    power: row.power,
    counter: row.counter,
    life: row.life,
    rarity: row.rarity,
    effectText: row.effect_text,
    triggerText: row.trigger_text,
    printings: printings.get(row.id) ?? [],
  };
}

/**
 * Several cards, shaped the way search results are, in the order the
 * ids were given: a scan's best guesses, best first. Two queries for
 * the lot, whatever the count.
 */
export async function cardResultsByIds(cardIds: string[]): Promise<CardResult[]> {
  if (!isSupabaseConfigured() || cardIds.length === 0) return [];
  const { data: rows, error } = await getSupabaseAdmin()
    .from("cards")
    .select(
      "id, game, exact_name, canonical_card_number, card_type, colors, traits, cost, power, counter, life, rarity, effect_text, trigger_text",
    )
    .in("id", cardIds);
  if (error || !rows) return [];
  const printings = await printingsFor(rows.map((row) => row.id));
  const byId = new Map(rows.map((row) => [row.id, row]));
  return cardIds.flatMap((id) => {
    const row = byId.get(id);
    if (!row) return [];
    return [
      {
        id: row.id,
        game: row.game,
        exactName: row.exact_name,
        canonicalCardNumber: row.canonical_card_number,
        cardType: row.card_type,
        colors: row.colors ?? [],
        traits: row.traits ?? [],
        cost: row.cost,
        power: row.power,
        counter: row.counter,
        life: row.life,
        rarity: row.rarity,
        effectText: row.effect_text,
        triggerText: row.trigger_text,
        printings: printings.get(row.id) ?? [],
      },
    ];
  });
}

/**
 * Card ids for a list of printed numbers, keyed by compact number.
 *
 * One query for a whole deck list rather than one per line: a pasted
 * deck is fifty cards, and fifty round trips inside a Server Action is
 * how a paste turns into a timeout.
 *
 * Matched on `compact_card_number`, so a list written "OP17001" finds
 * the same card as one written "OP17-001" — deck builders disagree about
 * the dash and a player pasting one should never have to care.
 */
export async function findCardsByNumbers(
  numbers: string[],
): Promise<Map<string, string>> {
  const found = new Map<string, string>();

  const compact = [
    ...new Set(numbers.map((n) => n.replace(/[^A-Za-z0-9]/g, "").toUpperCase())),
  ];
  if (!isSupabaseConfigured() || compact.length === 0) return found;

  const { data, error } = await getSupabaseAdmin()
    .from("cards")
    .select("id, compact_card_number")
    .in("compact_card_number", compact);

  if (error) {
    console.error("Could not resolve the deck list's card numbers", error);
    return found;
  }

  for (const row of data ?? []) found.set(row.compact_card_number, row.id);

  return found;
}
