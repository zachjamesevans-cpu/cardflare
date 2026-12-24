import { z } from "zod";

import { apiPlayer, badRequest, unauthorized } from "@/lib/api/auth";
import { readJsonPayload } from "@/lib/api/payload";
import { clearHomeStore, homeStoreOf, setHomeStore } from "@/lib/players/home-store";

export const dynamic = "force-dynamic";

/**
 * Your home store, from the app (2026-12-24). PUT makes a store home,
 * DELETE clears it, GET reads it. Scoped to the signed-in player; nobody
 * reads or edits anyone else's.
 */

const homeSchema = z.object({ storeId: z.string().uuid() });

export async function GET(request: Request): Promise<Response> {
  const player = await apiPlayer(request);
  if (!player) return unauthorized();
  return Response.json({ storeId: await homeStoreOf(player.playerId) });
}

export async function PUT(request: Request): Promise<Response> {
  const player = await apiPlayer(request);
  if (!player) return unauthorized();
  const parsed = homeSchema.safeParse(await readJsonPayload(request));
  if (!parsed.success) return badRequest("storeId must be a uuid");
  const ok = await setHomeStore(player.playerId, parsed.data.storeId);
  return ok
    ? Response.json({ ok: true, home: true })
    : Response.json(
        { ok: false, message: "Could not save your home store." },
        { status: 503 },
      );
}

export async function DELETE(request: Request): Promise<Response> {
  const player = await apiPlayer(request);
  if (!player) return unauthorized();
  const ok = await clearHomeStore(player.playerId);
  return ok
    ? Response.json({ ok: true, home: false })
    : Response.json(
        { ok: false, message: "Could not clear your home store." },
        { status: 503 },
      );
}
