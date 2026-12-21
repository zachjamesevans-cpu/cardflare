import type { CardResult } from "@/lib/cards/schema";
import type { FoundPlayer } from "@/lib/players/search";
import type { FoundStore } from "@/lib/stores/search";

/**
 * Asking the website's search (src/app/api/search/route.ts) from the
 * browser: any of the three kinds, in one request.
 *
 * A plain GET and not a Server Action, because a browser sends its Server
 * Actions one at a time: each keystroke's search waited for the one before
 * it, and for anything else the page was saving. A GET can also be called
 * off, so a search nobody is waiting for any more is dropped.
 */

export type SearchKind = "players" | "cards" | "stores";

/** The rows of each kind asked for. Null: it could not be asked. */
export interface SearchAnswer {
  cards: CardResult[] | null;
  players: FoundPlayer[] | null;
  stores: FoundStore[] | null;
  /** No card is loaded at all, which is not the same as none matching. */
  poolEmpty: boolean;
}

/** The app's words for a search that could not be asked (its search.tsx). */
export const SEARCH_FAILED = "Could not search.";
export const SEARCH_FAILED_HINT = "Check your connection and try again.";

/** Throws when the search did not happen: no signal, or turned away. */
export async function askSearch(
  text: string,
  kinds: readonly SearchKind[],
  { game = null, signal }: { game?: string | null; signal?: AbortSignal } = {},
): Promise<SearchAnswer> {
  const params = new URLSearchParams({ q: text, kinds: kinds.join(",") });
  if (game) params.set("game", game);
  const response = await fetch(`/api/search?${params}`, { cache: "no-store", signal });
  if (!response.ok) throw new Error(`Search answered ${response.status}`);
  return (await response.json()) as SearchAnswer;
}
