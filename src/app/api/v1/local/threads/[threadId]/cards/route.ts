import { z } from "zod";

import { apiPlayer, badRequest, unauthorized } from "@/lib/api/auth";
import { readJsonPayload } from "@/lib/api/payload";
import { LIMITS, tooMany } from "@/lib/api/throttle";
import { CHAT_CARDS_MAX } from "@/lib/local/chat-cards-copy";
import { sendFailureMessage } from "@/lib/local/message-refusal";
import { shareCardsInThread } from "@/lib/local/threads";

export const dynamic = "force-dynamic";

/**
 * "Send to chat" from the message box's "+" (2026-12-03), for the app:
 * the picked cards as one message. The website's shareCardsAction calls
 * the same `shareCardsInThread`.
 */
const schema = z.object({
  cards: z
    .array(z.object({ cardId: z.guid(), printingId: z.guid().nullable().optional() }))
    .min(1)
    .max(CHAT_CARDS_MAX),
  note: z.string().max(280).nullable().optional(),
});

const STATUS: Record<string, number> = {
  unavailable: 503,
  "not-found": 404,
  closed: 409,
  empty: 400,
  refused: 409,
};

export async function POST(
  request: Request,
  { params }: { params: Promise<{ threadId: string }> },
): Promise<Response> {
  const player = await apiPlayer(request);
  if (!player) return unauthorized();
  const limited = tooMany(
    `message:${player.playerId}`,
    LIMITS.message.limit,
    LIMITS.message.windowMs,
  );
  if (limited) return limited;
  const parsed = schema.safeParse(await readJsonPayload(request));
  if (!parsed.success) return badRequest("Pick a card first");
  const id = z.guid().safeParse((await params).threadId);
  if (!id.success)
    return Response.json({ ok: false, reason: "not-found" }, { status: 404 });
  const result = await shareCardsInThread(
    id.data,
    player.playerId,
    parsed.data.cards.map((card) => ({
      cardId: card.cardId,
      printingId: card.printingId ?? null,
    })),
    parsed.data.note ?? null,
  );
  if (!result.ok) {
    return Response.json(
      {
        ok: false,
        reason: result.reason,
        message: sendFailureMessage(result.reason),
      },
      { status: STATUS[result.reason] ?? 400 },
    );
  }
  return Response.json({ ok: true, threadId: result.threadId });
}
