import { LIMITS, tooMany } from "@/lib/api/throttle";
import { getViewer, type Viewer } from "@/lib/auth/session";
import { runCardSearch } from "@/lib/cards/run-search";
import { MAX_QUERY_LENGTH } from "@/lib/cards/schema";
import { playerForUser } from "@/lib/players/accounts";
import { searchPlayersByName } from "@/lib/players/search";
import { getPlayerSession } from "@/lib/players/session";
import { clientKey } from "@/lib/request-context";
import type { SearchAnswer } from "@/lib/search/ask";
import { searchStores } from "@/lib/stores/search";

export const dynamic = "force-dynamic";

const NOTHING: SearchAnswer = { cards: [], players: [], stores: [], poolEmpty: false };

/**
 * The website's search: cards, players and stores, asked for together and
 * read together (src/lib/search/ask.ts is the browser's side). The app has
 * its own three routes under /api/v1.
 *
 * Cards and stores are public. Players are not an open directory, so they
 * keep the rule of /api/players/search: a signed-in account or a guest in
 * a room, and nobody blocked either way.
 *
 * A kind that could not be read is null, never an empty list, so the page
 * does not say "nothing matched" about a search that did not happen.
 */
export async function GET(request: Request): Promise<Response> {
  const params = new URL(request.url).searchParams;
  const text = (params.get("q") ?? "").trim().slice(0, MAX_QUERY_LENGTH);
  const kinds = new Set((params.get("kinds") ?? "").split(","));
  if (text.length < 2) return Response.json(NOTHING);

  const viewer = await getViewer();
  /* Counted per person where there is one: a whole store shares one
     network, and one busy phone there must not turn the others away. */
  const limited = tooMany(
    viewer.kind === "anonymous"
      ? `search:${await clientKey()}`
      : `search:user:${viewer.user.id}`,
    LIMITS.search.limit,
    LIMITS.search.windowMs,
  );
  if (limited) return limited;

  const [cards, players, stores] = await Promise.all([
    kinds.has("cards")
      ? orNull(runCardSearch(text, { game: params.get("game") }))
      : { results: [], poolEmpty: false },
    kinds.has("players") ? orNull(findPlayers(text, viewer)) : [],
    kinds.has("stores") ? orNull(searchStores(text)) : [],
  ]);

  return Response.json({
    cards: cards?.results ?? null,
    players,
    stores,
    poolEmpty: cards?.poolEmpty ?? false,
  } satisfies SearchAnswer);
}

async function findPlayers(text: string, viewer: Viewer) {
  if (viewer.kind === "anonymous") {
    return (await getPlayerSession()) ? searchPlayersByName(text) : [];
  }
  const me =
    viewer.kind === "player"
      ? viewer.playerId
      : ((await playerForUser(viewer.user.id))?.id ?? null);
  return searchPlayersByName(text, me);
}

/** Each kind on its own: one failing must not empty the others. */
async function orNull<T>(ask: Promise<T>): Promise<T | null> {
  try {
    return await ask;
  } catch (error) {
    // Logged, never returned: the message can carry database internals.
    console.error("Search failed", error);
    return null;
  }
}
