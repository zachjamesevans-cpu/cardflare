import { z } from "zod";

import { apiPlayer, badRequest, unauthorized } from "@/lib/api/auth";
import { readJsonPayload } from "@/lib/api/payload";
import { markWelcomeNoteSeen } from "@/lib/players/welcome-notes";

export const dynamic = "force-dynamic";

/**
 * A new player's two once-only notes, closed (welcome-notes.ts): the
 * shop's welcome popup and the Feed's founder note. Whether either is
 * owed rides on the shop's GET (`welcome`) and /me (`founderNote`).
 */
const schema = z.object({ seen: z.enum(["shop", "founder-note"]) });

export async function POST(request: Request): Promise<Response> {
  const player = await apiPlayer(request);
  if (!player) return unauthorized();
  const parsed = schema.safeParse(await readJsonPayload(request));
  if (!parsed.success) return badRequest("Could not read that");
  await markWelcomeNoteSeen(player.playerId, parsed.data.seen);
  return Response.json({ ok: true });
}
