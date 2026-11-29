import { apiPlayer, unauthorized } from "@/lib/api/auth";
import { tooMany } from "@/lib/api/throttle";
import { handshakeFor } from "@/lib/trades/thread-trades";

export const dynamic = "force-dynamic";

/**
 * The handshake code for the side who said "We traded", for the app:
 * a fresh code with its countdown while the trade waits, and what it
 * came to once the other side has scanned it. Polled every couple of
 * seconds while the code is on screen, so throttled loosely.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ tradeId: string }> },
): Promise<Response> {
  const player = await apiPlayer(request);
  if (!player) return unauthorized();

  const limited = tooMany(`handshake:${player.playerId}`, 120, 5 * 60 * 1000);
  if (limited) return limited;

  const { tradeId } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(tradeId)) {
    return Response.json({ ok: false, reason: "not-found" }, { status: 404 });
  }
  const outcome = await handshakeFor(tradeId, player.playerId);
  if (!outcome.ok) {
    return Response.json(
      { ok: false, reason: outcome.reason },
      {
        status:
          outcome.reason === "not-found"
            ? 404
            : outcome.reason === "unavailable"
              ? 503
              : 409,
      },
    );
  }
  return Response.json({ ok: true, state: outcome.state });
}
