import { absoluteImageUrls } from "@/lib/api/absolute";
import { apiPlayer, unauthorized } from "@/lib/api/auth";
import { nearbyMatchesPage } from "@/lib/nearby/matches";

export const dynamic = "force-dynamic";

/**
 * Nearby matches: one ranked list of people near the player who match
 * them, either or both ways (src/lib/nearby/matches.ts). `?summary=1`
 * is the Nearby row's read: real counts and faces, no people.
 */
export async function GET(request: Request): Promise<Response> {
  const player = await apiPlayer(request);
  if (!player) return unauthorized();
  const summary = new URL(request.url).searchParams.get("summary") === "1";
  return Response.json(
    absoluteImageUrls(await nearbyMatchesPage(player.playerId, summary)),
  );
}
