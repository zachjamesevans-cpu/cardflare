import { z } from "zod";

import { apiPlayer } from "@/lib/api/auth";
import { tooMany } from "@/lib/api/throttle";
import { yourGames } from "@/lib/players/game-mix";
import { clientKey } from "@/lib/request-context";
import { storePeek } from "@/lib/stores/store-peek";

export const dynamic = "force-dynamic";

/**
 * The store banner's look into the trade room: the cards people are
 * looking for and the tournament clocks. By the store and
 * its counter code, which the banner already has; polled while the
 * banner is on screen, so throttled loosely.
 */

const query = z.object({
  store: z.guid(),
  code: z.string().min(1).max(32),
});

export async function GET(request: Request): Promise<Response> {
  const limited = tooMany(`store-peek:${await clientKey()}`, 120, 10 * 60 * 1000);
  if (limited) return limited;

  const url = new URL(request.url);
  const parsed = query.safeParse({
    store: url.searchParams.get("store"),
    code: url.searchParams.get("code"),
  });
  if (!parsed.success) return Response.json({ error: "bad-store" }, { status: 400 });

  const viewer = await apiPlayer(request);
  const yours = viewer ? await yourGames(viewer.playerId) : [];
  return Response.json(await storePeek(parsed.data.store, parsed.data.code, yours));
}
