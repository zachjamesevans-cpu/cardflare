import { z } from "zod";

import { LIMITS, tooMany } from "@/lib/api/throttle";
import { readBinder } from "@/lib/binder/binder";
import { binderValues } from "@/lib/binder/binder-values";
import { clientKey } from "@/lib/request-context";

import { mayLook, viewerPlayerId } from "../../../look";

export const dynamic = "force-dynamic";

/**
 * What a binder's cards are worth: each pocket's market price and the
 * total (src/lib/binder/binder-values.ts). The binder route's own rule
 * decides who may ask, and a private binder is a 404 for everyone but
 * its owner, so no price reveals a binder that is not shown. Throttled
 * like price reads, since an unpriced card costs a Scrydex credit.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ playerId: string; binderId: string }> },
): Promise<Response> {
  const { playerId, binderId } = await params;
  const id = z.guid().safeParse(binderId);
  if (!id.success) return Response.json({ error: "private" }, { status: 404 });
  const [allowed, me] = await Promise.all([mayLook(request), viewerPlayerId(request)]);
  if (!allowed) return Response.json({ error: "Join a room first." }, { status: 401 });
  const limited = tooMany(
    `binder-values:${await clientKey()}`,
    LIMITS.search.limit,
    LIMITS.search.windowMs,
  );
  if (limited) return limited;
  const binder = await readBinder(playerId, me, id.data);
  if (!binder) return Response.json({ error: "private" }, { status: 404 });
  return Response.json(await binderValues(binder));
}
