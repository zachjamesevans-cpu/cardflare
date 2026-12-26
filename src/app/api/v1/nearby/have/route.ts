import { absoluteImageUrls } from "@/lib/api/absolute";
import { apiPlayer, unauthorized } from "@/lib/api/auth";
import { haveNearYou } from "@/lib/nearby/have-near-you";

export const dynamic = "force-dynamic";

/**
 * "Have cards you want", for the app's "Wanted near you": people near
 * the player whose public trade binders or open Flares hold cards they
 * want. Public cards only; see src/lib/nearby/have-near-you.ts.
 */
export async function GET(request: Request): Promise<Response> {
  const player = await apiPlayer(request);
  if (!player) return unauthorized();
  return Response.json(
    absoluteImageUrls({ people: await haveNearYou(player.playerId) }),
  );
}
