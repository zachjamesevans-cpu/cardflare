import { z } from "zod";

import { apiPlayer, badRequest, unauthorized } from "@/lib/api/auth";
import { readJsonPayload } from "@/lib/api/payload";
import { answerTradeBinders, tradeBinderAnswer } from "@/lib/trades/trade-binders";

export const dynamic = "force-dynamic";

/**
 * After a confirmed trade, for the app: put back what came out of your
 * binder, keep it out, or put what you got into a binder. The same lib
 * the website's answerTradeBindersAction calls.
 */
const schema = z.object({ tradeId: z.guid(), answer: tradeBinderAnswer });

export async function POST(
  request: Request,
  { params }: { params: Promise<{ threadId: string }> },
): Promise<Response> {
  const player = await apiPlayer(request);
  if (!player) return unauthorized();
  const parsed = schema.safeParse(await readJsonPayload(request));
  if (!parsed.success) return badRequest("Could not read the answer");
  await params;
  const done = await answerTradeBinders(
    parsed.data.tradeId,
    player.playerId,
    parsed.data.answer,
  );
  return done
    ? Response.json({ ok: true })
    : Response.json({ ok: false }, { status: 409 });
}
