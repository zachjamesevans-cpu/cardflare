import { z } from "zod";

import { absoluteImageUrls } from "@/lib/api/absolute";
import { apiPlayer, unauthorized } from "@/lib/api/auth";
import { readJsonPayload } from "@/lib/api/payload";
import { offerLineInput } from "@/lib/trades/offer-lines";
import {
  createOffer,
  createOfferTo,
  createThreadOffer,
} from "@/lib/trades/trade-offers";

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
  /* Cards of yours from the sheet's "+" (2026-12-03): your binders only. */
  give: z.array(offerLineInput).max(30).optional(),
  note: z.string().max(500).nullable().optional(),
  nightId: z.guid().nullable().optional(),
});

/*
 * Or, since 2026-12-03, from the conversation itself: both sides, "You
 * give" from the viewer's own binders only (checked again on the
 * server, `checkSides`), "You get" from theirs or the catalogue.
 */
const sided = z.object({
  threadId: z.guid(),
  give: z.array(offerLineInput).max(30),
  get: z.array(offerLineInput).max(30),
  note: z.string().max(500).nullable().optional(),
});

/*
 * Or (2026-12-03) the extra cards an offer sheet's "+" added from your
 * binders, to whoever the sheet is about: a post, a binder or a hunt.
 */
const toWhom = z.object({
  to: z.object({
    kind: z.enum(["post", "binder", "hunt", "player"]),
    id: z.string().min(1).max(80),
  }),
  give: z.array(offerLineInput).max(30),
  get: z.array(offerLineInput).max(30),
  note: z.string().max(500).nullable().optional(),
});

const STATUS: Record<string, number> = {
  unavailable: 503,
  "not-found": 404,
  yours: 400,
  blocked: 403,
  empty: 400,
  "not-yours": 403,
};

export async function POST(request: Request): Promise<Response> {
  const player = await apiPlayer(request);
  if (!player) return unauthorized();
  const payload = await readJsonPayload(request);
  const extra = toWhom.safeParse(payload);
  if (extra.success) {
    const result = await createOfferTo({
      viewerId: player.playerId,
      to: extra.data.to,
      give: extra.data.give,
      get: extra.data.get,
      note: extra.data.note ?? null,
    });
    if (!result.ok) {
      return Response.json(
        { error: result.reason },
        { status: STATUS[result.reason] ?? 400 },
      );
    }
    return Response.json(result);
  }
  const fromThread = sided.safeParse(payload);
  if (fromThread.success) {
    const result = await createThreadOffer({
      viewerId: player.playerId,
      threadId: fromThread.data.threadId,
      give: fromThread.data.give,
      get: fromThread.data.get,
      note: fromThread.data.note ?? null,
    });
    if (!result.ok) {
      return Response.json(
        { error: result.reason },
        { status: STATUS[result.reason] ?? 400 },
      );
    }
    return Response.json(result);
  }
  const parsed = body.safeParse(payload);
  if (!parsed.success) return Response.json({ error: "bad-request" }, { status: 400 });
  const result = await createOffer({
    viewerId: player.playerId,
    binderId: parsed.data.binderId,
    items: parsed.data.items,
    attachBinderIds: parsed.data.attachBinderIds,
    note: parsed.data.note ?? null,
    nightId: parsed.data.nightId ?? null,
    give: parsed.data.give ?? [],
  });
  if (!result.ok) {
    return Response.json(
      { error: result.reason },
      { status: STATUS[result.reason] ?? 400 },
    );
  }
  return Response.json(absoluteImageUrls(result));
}
