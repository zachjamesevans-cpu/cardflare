import { z } from "zod";

import { apiPlayer, badRequest, unauthorized } from "@/lib/api/auth";
import { readJsonPayload } from "@/lib/api/payload";
import { tooMany } from "@/lib/api/throttle";
import { SUPPORT_MESSAGE_MAX } from "@/lib/support/support-copy";
import { playerThread, writeIn } from "@/lib/support/support";

export const dynamic = "force-dynamic";

/** A player's own conversation in one queue: read it, or answer in it. */

type Params = { params: Promise<{ queue: string }> };
const queueSchema = z.enum(["support", "suggestions"]);

export async function GET(request: Request, { params }: Params): Promise<Response> {
  const player = await apiPlayer(request);
  if (!player) return unauthorized();
  const queue = queueSchema.safeParse((await params).queue);
  if (!queue.success) return Response.json({ error: "not-found" }, { status: 404 });
  const view = await playerThread(player.playerId, queue.data);
  return Response.json({ thread: view });
}

const replySchema = z.object({
  body: z.string().trim().min(1).max(SUPPORT_MESSAGE_MAX),
});

export async function POST(request: Request, { params }: Params): Promise<Response> {
  const player = await apiPlayer(request);
  if (!player) return unauthorized();
  const queue = queueSchema.safeParse((await params).queue);
  if (!queue.success) return Response.json({ error: "not-found" }, { status: 404 });
  const limited = tooMany(`support:${player.playerId}`, 20, 10 * 60 * 1000);
  if (limited) return limited;
  const parsed = replySchema.safeParse(await readJsonPayload(request));
  if (!parsed.success) return badRequest("Say something first.");
  const result = await writeIn(player.playerId, {
    body: parsed.data.body,
    queue: queue.data,
  });
  return result.ok
    ? Response.json(result)
    : Response.json({ error: "unavailable" }, { status: 503 });
}
