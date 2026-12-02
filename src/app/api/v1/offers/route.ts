import { z } from "zod";

import { absoluteImageUrls } from "@/lib/api/absolute";
import { apiPlayer, unauthorized } from "@/lib/api/auth";
import { readJsonPayload } from "@/lib/api/payload";
import { createOffer } from "@/lib/trades/trade-offers";

export const dynamic = "force-dynamic";

/**
 * Start a two-way trade offer from somebody's binder (2026-12-02): the
 * cards picked in it, and the binders of yours they may pick back from
 * (src/lib/trades/trade-offers.ts).
 */

const line = z.object({ entryId: z.guid(), quantity: z.number().int().min(1).max(99) });
const body = z.object({
  binderId: z.guid(),
  items: z.array(line).min(1).max(30),
  attachBinderIds: z.array(z.guid()).max(10).default([]),
  note: z.string().max(500).nullable().optional(),
  nightId: z.guid().nullable().optional(),
});

const STATUS: Record<string, number> = {
  unavailable: 503,
  "not-found": 404,
  yours: 400,
  blocked: 403,
  empty: 400,
};

export async function POST(request: Request): Promise<Response> {
  const player = await apiPlayer(request);
  if (!player) return unauthorized();
  const parsed = body.safeParse(await readJsonPayload(request));
  if (!parsed.success) return Response.json({ error: "bad-request" }, { status: 400 });
  const result = await createOffer({
    viewerId: player.playerId,
    binderId: parsed.data.binderId,
    items: parsed.data.items,
    attachBinderIds: parsed.data.attachBinderIds,
    note: parsed.data.note ?? null,
    nightId: parsed.data.nightId ?? null,
  });
  if (!result.ok) {
    return Response.json(
      { error: result.reason },
      { status: STATUS[result.reason] ?? 400 },
    );
  }
  return Response.json(absoluteImageUrls(result));
}
