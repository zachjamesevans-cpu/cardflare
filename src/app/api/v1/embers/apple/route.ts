import { z } from "zod";

import { apiPlayer, badRequest, unauthorized } from "@/lib/api/auth";
import { readJsonPayload } from "@/lib/api/payload";
import { confirmAppleEmbers } from "@/lib/shop/ember-purchases";

export const dynamic = "force-dynamic";

/**
 * The app finished buying Embers through StoreKit. A POKE: the server
 * asks Apple what the transaction really is before crediting anything
 * (src/lib/shop/ember-purchases.ts).
 */
const schema = z.object({ transactionId: z.string().min(1).max(64) });

export async function POST(request: Request): Promise<Response> {
  const player = await apiPlayer(request);
  if (!player) return unauthorized();
  const parsed = schema.safeParse(await readJsonPayload(request));
  if (!parsed.success) return badRequest("Could not read the purchase");
  const outcome = await confirmAppleEmbers(player.playerId, parsed.data.transactionId);
  switch (outcome.kind) {
    case "credited":
    case "already":
      return Response.json({ ok: true, embers: outcome.embers });
    case "not-configured":
      return Response.json({ ok: false, reason: "not-configured" }, { status: 503 });
    case "invalid":
      return Response.json({ ok: false, reason: "invalid" }, { status: 400 });
    default:
      return Response.json({ ok: false, reason: "failed" }, { status: 503 });
  }
}
