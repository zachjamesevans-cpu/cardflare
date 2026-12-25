import { z } from "zod";

import { absoluteAvatars } from "@/lib/api/absolute-avatars";
import { apiPlayer, unauthorized } from "@/lib/api/auth";
import { readJsonPayload } from "@/lib/api/payload";
import { tooMany } from "@/lib/api/throttle";
import { messageableStore, playerStoreThread, writeToStore } from "@/lib/stores/inbox";
import { parseStoreRef } from "@/lib/stores/store-handle";
import { COULD_NOT_SEND, STORE_MESSAGE_MAX } from "@/lib/stores/store-inbox-copy";

export const dynamic = "force-dynamic";

/**
 * The player's conversation with one store (the store inbox,
 * 2026-12-25). GET reads it, oldest first, and marks the store's lines
 * read; POST writes the next line. `canWrite` is false for an unclaimed
 * listing or a vendor: nobody there to answer.
 */

type Params = { params: Promise<{ storeId: string }> };

/* The store's uuid or its @handle (2026-12-25), in any case. Anything
   that can be neither is a 404 without asking the database; the answer
   always carries the real uuid as store.storeId. */
const idSchema = z.string().refine((value) => parseStoreRef(value) !== null);
const bodySchema = z.object({
  body: z.string().trim().min(1).max(STORE_MESSAGE_MAX),
});

export async function GET(request: Request, { params }: Params): Promise<Response> {
  const player = await apiPlayer(request);
  if (!player) return unauthorized();
  const id = idSchema.safeParse((await params).storeId);
  if (!id.success) return Response.json({ error: "not-found" }, { status: 404 });
  const target = await messageableStore(id.data);
  if (!target) return Response.json({ error: "not-found" }, { status: 404 });
  const lines = await playerStoreThread(player.playerId, target.store.storeId);
  return Response.json(
    absoluteAvatars({ store: target.store, canWrite: target.canWrite, lines }),
  );
}

export async function POST(request: Request, { params }: Params): Promise<Response> {
  const player = await apiPlayer(request);
  if (!player) return unauthorized();
  const id = idSchema.safeParse((await params).storeId);
  if (!id.success)
    return Response.json({ ok: false, message: COULD_NOT_SEND }, { status: 404 });
  const limited = tooMany(`store-message:${player.playerId}`, 30, 10 * 60 * 1000);
  if (limited) return limited;
  const parsed = bodySchema.safeParse(await readJsonPayload(request));
  if (!parsed.success) {
    return Response.json(
      {
        ok: false,
        message: `Say something first, up to ${STORE_MESSAGE_MAX} characters.`,
      },
      { status: 400 },
    );
  }
  const result = await writeToStore(player.playerId, id.data, parsed.data.body);
  if (result.ok) return Response.json({ ok: true, line: result.line });
  const status =
    result.reason === "empty" ? 400 : result.reason === "closed" ? 403 : 503;
  return Response.json({ ok: false, message: COULD_NOT_SEND }, { status });
}
