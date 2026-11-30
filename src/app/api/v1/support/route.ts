import { z } from "zod";

import { apiPlayer, badRequest, unauthorized } from "@/lib/api/auth";
import { readJsonPayload } from "@/lib/api/payload";
import { tooMany } from "@/lib/api/throttle";
import { SUPPORT_MESSAGE_MAX } from "@/lib/support/support-copy";
import {
  hasSupportAccess,
  myConversations,
  supportUnread,
  writeIn,
} from "@/lib/support/support";

export const dynamic = "force-dynamic";

/**
 * Talking to cardflare, for the app (src/lib/support/support.ts). GET:
 * the player's own conversations, whether they answer for cardflare, and
 * what is unread. POST: Contact us, with a reason and, for a bug, the
 * app's details.
 */

export async function GET(request: Request): Promise<Response> {
  const player = await apiPlayer(request);
  if (!player) return unauthorized();
  const [conversations, access, unread] = await Promise.all([
    myConversations(player.playerId),
    hasSupportAccess(player.playerId),
    supportUnread(player.playerId),
  ]);
  return Response.json({ conversations, access, unread });
}

const contactSchema = z.object({
  reason: z.enum(["suggestion", "bug", "trade", "person", "account", "other"]),
  body: z.string().trim().min(1).max(SUPPORT_MESSAGE_MAX),
  context: z.record(z.string(), z.unknown()).nullable().optional(),
});

export async function POST(request: Request): Promise<Response> {
  const player = await apiPlayer(request);
  if (!player) return unauthorized();
  const limited = tooMany(`support:${player.playerId}`, 20, 10 * 60 * 1000);
  if (limited) return limited;
  const parsed = contactSchema.safeParse(await readJsonPayload(request));
  if (!parsed.success) return badRequest("Pick a reason and say what happened.");
  const result = await writeIn(player.playerId, {
    reason: parsed.data.reason,
    body: parsed.data.body,
    context: parsed.data.context ?? null,
  });
  return result.ok
    ? Response.json(result)
    : Response.json({ error: "unavailable" }, { status: 503 });
}
