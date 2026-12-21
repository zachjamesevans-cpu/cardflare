import { z } from "zod";

import { absoluteImageUrls } from "@/lib/api/absolute";
import { apiPlayer, unauthorized } from "@/lib/api/auth";
import { tradeMatch } from "@/lib/trades/trade-match";

export const dynamic = "force-dynamic";

/**
 * "Trade with Maya", for the app: both sides of a possible trade, each
 * card with the binder card an offer would name. The website's
 * /p/<id>/trade page reads the same `tradeMatch`.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ playerId: string }> },
): Promise<Response> {
  const player = await apiPlayer(request);
  if (!player) return unauthorized();
  const id = z.guid().safeParse((await params).playerId);
  if (!id.success) return Response.json({ error: "not-found" }, { status: 404 });
  const result = await tradeMatch(player.playerId, id.data);
  if (!result.ok) {
    return Response.json(
      { error: result.reason },
      { status: result.reason === "not-found" ? 404 : 503 },
    );
  }
  return Response.json(absoluteImageUrls(result.match));
}
