import "server-only";

import { isGameSlug } from "@/lib/players/games-catalog";
import { parseCardQuery } from "./query";
import { cardQuerySchema } from "./query-schema";
import { floatAskedVariants, type CardResult } from "./schema";
import { catalogueIsEmpty, searchCards, type CardSearchFilters } from "./search";

export interface CardSearchRun {
  /** Whatever actually ran, once words like "leader" were read out of it. */
  query: string;
  results: CardResult[];
  /** No card is loaded at all: a setup task, not a miss. */
  poolEmpty: boolean;
}

/**
 * One card search over the local catalogue, as a person typed it.
 *
 * It never contacts the provider: the runtime path is Supabase only. A
 * query too short or too long to run is null. It throws when the catalogue
 * could not be asked, so a caller can tell that from nothing matching.
 */
export async function runCardSearch(
  rawQuery: string,
  filters: CardSearchFilters = {},
): Promise<CardSearchRun | null> {
  const parsed = cardQuerySchema.safeParse(rawQuery);
  if (!parsed.success) return null;

  /*
   * Words like "leader" or "red" become filters, and the rest stays as
   * the name to match. The catalog's search has taken these three
   * arguments since it was built; nothing was passing them.
   */
  const typed = parseCardQuery(parsed.data);

  /*
   * Filters are passed through as given. They are only ever compared against
   * columns inside a parameterised SQL function, never interpolated, so a
   * client-supplied value cannot widen the query beyond narrowing it.
   *
   * An explicit filter from the caller beats one read out of the text:
   * a UI control is a decision, a typed word is a guess.
   */
  /* The room's game rides every branch below: it is a scan's decision,
     not a guess read out of prose, so the no-results fallback must not
     drop it. Shaped, because it arrives from a URL. */
  const game = isGameSlug(filters.game ?? "") ? filters.game : null;

  let query = typed.text;
  let results = await searchCards(query, {
    setCode: filters.setCode ?? typed.filters.setCode,
    cardType: filters.cardType ?? typed.filters.cardType,
    color: filters.color ?? typed.filters.color,
    game,
  });

  /*
   * The guard that makes this safe to ship. Reading filters out of
   * prose is guesswork (a card whose name contains "black", a set code
   * the catalog spells differently) and a guess must never cost
   * somebody results they would have had. If narrowing found nothing,
   * the original query runs exactly as it did before.
   */
  if (results.length === 0 && typed.narrowed) {
    query = parsed.data;
    results = await searchCards(query, {
      setCode: filters.setCode ?? null,
      cardType: filters.cardType ?? null,
      color: filters.color ?? null,
      game,
    });
  }

  // Only asked when nothing matched, so the common path is still one query.
  const poolEmpty = results.length === 0 ? await catalogueIsEmpty() : false;

  /* "Zoro sp": the cards that have an SP lead the page. The rows
     themselves read the same word out of the query to front that
     version's art. */
  return {
    query,
    results: floatAskedVariants(results, typed.filters.variant),
    poolEmpty,
  };
}
