import { z } from "zod";

import { absoluteImageUrls } from "@/lib/api/absolute";
import { apiPlayer, unauthorized } from "@/lib/api/auth";
import { withdrawOffer } from "@/lib/trades/trade-offers";

export const dynamic = "force-dynamic";

/**
 * "Withdraw offer", for the app: whoever made the last move takes it back
 * while the other side is still deciding. The website's
 * withdrawTradeOfferAction calls the same `withdrawOffer`.
 */

const STATUS: Record<string, number> = {
  unavailable: 503,
  "not-found": 404,
  "not-your-turn": 409,
  closed: 409,
};

export async function POST(
  request: Request,
  { params }: { params: Promise<{ offerId: string }> },
): Promise<Response> {
  const player = await apiPlayer(request);
  if (!player) return unauthorized();
  const id = z.guid().safeParse((await params).offerId);
  if (!id.success) return Response.json({ error: "not-found" }, { status: 404 });
  const result = await withdrawOffer(id.data, player.playerId);
  if (!result.ok) {
    return Response.json(
      { error: result.reason },
      { status: STATUS[result.reason] ?? 400 },
    );
  }
  return Response.json(absoluteImageUrls({ offer: result.offer }));
}
