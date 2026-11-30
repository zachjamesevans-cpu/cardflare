import { z } from "zod";

import { apiPlayer, unauthorized } from "@/lib/api/auth";
import { staffQueue } from "@/lib/support/support";

export const dynamic = "force-dynamic";

/** A queue for staff: ?queue=support|suggestions&status=open|resolved. */
export async function GET(request: Request): Promise<Response> {
  const player = await apiPlayer(request);
  if (!player) return unauthorized();
  const url = new URL(request.url);
  const queue = z
    .enum(["support", "suggestions"])
    .safeParse(url.searchParams.get("queue"));
  const status = z
    .enum(["open", "resolved"])
    .catch("open")
    .parse(url.searchParams.get("status"));
  if (!queue.success) return Response.json({ error: "bad-queue" }, { status: 400 });
  const rows = await staffQueue(player.playerId, queue.data, status);
  return rows === null
    ? Response.json({ error: "forbidden" }, { status: 403 })
    : Response.json({ rows });
}
