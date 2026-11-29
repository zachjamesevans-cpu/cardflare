import { z } from "zod";

import { apiPlayer, badRequest, unauthorized } from "@/lib/api/auth";
import { readJsonPayload } from "@/lib/api/payload";
import { tooMany } from "@/lib/api/throttle";
import { redeemHandshake } from "@/lib/trades/thread-trades";

export const dynamic = "force-dynamic";

/**
 * Scanning the other side's handshake code, from the app: the trade is
 * confirmed face to face and pays both at the full rate. The answer is
 * what the celebration says: the card, who with, and what you earned.
 */

const schema = z.object({ token: z.string().min(20).max(80) });

export async function POST(request: Request): Promise<Response> {
  const player = await apiPlayer(request);
  if (!player) return unauthorized();

  const limited = tooMany(`handshake-scan:${player.playerId}`, 30, 5 * 60 * 1000);
  if (limited) return limited;

  const parsed = schema.safeParse(await readJsonPayload(request));
  if (!parsed.success) return badRequest("Could not read the code");

  const outcome = await redeemHandshake(parsed.data.token, player.playerId);
  if (!outcome.ok) {
    return Response.json(
      { ok: false, reason: outcome.reason },
      { status: outcome.reason === "unavailable" ? 503 : 409 },
    );
  }
  return Response.json({ ok: true, trade: outcome.trade });
}
