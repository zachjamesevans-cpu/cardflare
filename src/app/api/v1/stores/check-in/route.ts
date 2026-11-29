import { z } from "zod";

import { apiPlayer, badRequest, unauthorized } from "@/lib/api/auth";
import { readJsonPayload } from "@/lib/api/payload";
import { tooMany } from "@/lib/api/throttle";
import { checkInHere } from "@/lib/stores/check-in";

export const dynamic = "force-dynamic";

/**
 * "Check in" at the store the phone is standing in, for the app. One
 * paid check-in a day: 1 Ember, 5 at a CardFlare Ultra store. The
 * position rides this one request and is never stored. Throttled, so
 * nobody walks a grid of positions to map the stores' pins.
 */

const schema = z.object({
  latitude: z.number().finite().min(-90).max(90),
  longitude: z.number().finite().min(-180).max(180),
});

export async function POST(request: Request): Promise<Response> {
  const player = await apiPlayer(request);
  if (!player) return unauthorized();

  const limited = tooMany(`check-in:${player.playerId}`, 10, 10 * 60 * 1000);
  if (limited) return limited;

  const parsed = schema.safeParse(await readJsonPayload(request));
  if (!parsed.success) return badRequest("Could not read the position");

  return Response.json(
    await checkInHere(player.playerId, parsed.data.latitude, parsed.data.longitude),
  );
}
