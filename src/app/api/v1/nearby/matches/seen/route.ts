import { apiPlayer, unauthorized } from "@/lib/api/auth";
import { markMatchesSeen } from "@/lib/nearby/matches";

export const dynamic = "force-dynamic";

/**
 * The player opened Nearby matches: everything on it is Earlier from
 * now. `ok` is false until the seen column's migration has run, when
 * New stays the last 24 hours.
 */
export async function POST(request: Request): Promise<Response> {
  const player = await apiPlayer(request);
  if (!player) return unauthorized();
  return Response.json({ ok: await markMatchesSeen(player.playerId) });
}
