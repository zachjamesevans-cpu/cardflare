import { z } from "zod";

import { cardPriceHistory } from "@/lib/cards/price-history";
import { LIMITS, tooMany } from "@/lib/api/throttle";
import { clientKey } from "@/lib/request-context";

/**
 * A card's near-mint prices by day (src/lib/cards/price-history.ts), for
 * the chart on the card page and the app's card sheet: the last hundred
 * days, or six months with `?days=180`, which is asked for only when 6M
 * is picked because it costs as much again. Public like the prices,
 * throttled like search, and kept at the edge a day.
 */
type Params = { params: Promise<{ cardId: string }> };

const cardIdSchema = z.guid();

export async function GET(request: Request, { params }: Params): Promise<Response> {
  const id = cardIdSchema.safeParse((await params).cardId);
  if (!id.success) return Response.json({ error: "not-found" }, { status: 404 });

  const limited = tooMany(
    `card-price-history:${await clientKey()}`,
    LIMITS.search.limit,
    LIMITS.search.windowMs,
  );
  if (limited) return limited;

  const history = await cardPriceHistory(
    id.data,
    new URL(request.url).searchParams.get("days") === "180",
  );
  return Response.json(
    { history },
    {
      headers:
        history.state === "unavailable"
          ? { "cache-control": "no-store" }
          : history.state === "none"
            ? { "cache-control": "public, s-maxage=3600" }
            : {
                "cache-control": "public, s-maxage=86400, stale-while-revalidate=86400",
              },
    },
  );
}
