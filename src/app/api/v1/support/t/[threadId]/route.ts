import { z } from "zod";

import { apiPlayer, badRequest, unauthorized } from "@/lib/api/auth";
import { readJsonPayload } from "@/lib/api/payload";
import { SUPPORT_MESSAGE_MAX } from "@/lib/support/support-copy";
import { setResolved, staffReply, staffThread } from "@/lib/support/support";

export const dynamic = "force-dynamic";

/** One conversation, for staff: read it, answer as cardflare, resolve it. */

type Params = { params: Promise<{ threadId: string }> };

export async function GET(request: Request, { params }: Params): Promise<Response> {
  const player = await apiPlayer(request);
  if (!player) return unauthorized();
  const id = z.guid().safeParse((await params).threadId);
  if (!id.success) return Response.json({ error: "not-found" }, { status: 404 });
  const view = await staffThread(player.playerId, id.data);
  return view
    ? Response.json({ thread: view })
    : Response.json({ error: "forbidden" }, { status: 403 });
}

const actionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("reply"),
    body: z.string().trim().min(1).max(SUPPORT_MESSAGE_MAX),
  }),
  z.object({ action: z.literal("resolve"), resolved: z.boolean() }),
]);

export async function POST(request: Request, { params }: Params): Promise<Response> {
  const player = await apiPlayer(request);
  if (!player) return unauthorized();
  const id = z.guid().safeParse((await params).threadId);
  if (!id.success) return Response.json({ error: "not-found" }, { status: 404 });
  const parsed = actionSchema.safeParse(await readJsonPayload(request));
  if (!parsed.success) return badRequest("Unrecognised action");
  const result =
    parsed.data.action === "reply"
      ? await staffReply(player.playerId, id.data, parsed.data.body)
      : await setResolved(player.playerId, id.data, parsed.data.resolved);
  return result.ok
    ? Response.json({ ok: true })
    : Response.json({ error: "forbidden" }, { status: 403 });
}
