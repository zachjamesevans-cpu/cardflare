import { z } from "zod";

import { absoluteImageUrls } from "@/lib/api/absolute";
import { apiPlayer, unauthorized } from "@/lib/api/auth";
import { readJsonPayload } from "@/lib/api/payload";
import { offerLineInput } from "@/lib/trades/offer-lines";
import { answerOffer, readOffer } from "@/lib/trades/trade-offers";

export const dynamic = "force-dynamic";

/** One trade offer, as the viewer sees it; and their move on it. */

type Params = { params: Promise<{ offerId: string }> };

/* An entry, or a catalogue card asked for (offer-lines.ts). */
const line = offerLineInput;
const answer = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("change"),
    get: z.array(line).max(30),
    give: z.array(line).max(30),
  }),
  z.object({ action: z.literal("accept") }),
  z.object({ action: z.literal("decline") }),
]);

const STATUS: Record<string, number> = {
  unavailable: 503,
  "not-found": 404,
  blocked: 403,
  empty: 400,
  "not-your-turn": 409,
  closed: 409,
  "not-yours": 403,
};

export async function GET(request: Request, { params }: Params): Promise<Response> {
  const player = await apiPlayer(request);
  if (!player) return unauthorized();
  const id = z.guid().safeParse((await params).offerId);
  if (!id.success) return Response.json({ error: "not-found" }, { status: 404 });
  const offer = await readOffer(id.data, player.playerId);
  if (!offer) return Response.json({ error: "not-found" }, { status: 404 });
  return Response.json(absoluteImageUrls({ offer }));
}

export async function POST(request: Request, { params }: Params): Promise<Response> {
  const player = await apiPlayer(request);
  if (!player) return unauthorized();
  const id = z.guid().safeParse((await params).offerId);
  if (!id.success) return Response.json({ error: "not-found" }, { status: 404 });
  const parsed = answer.safeParse(await readJsonPayload(request));
  if (!parsed.success) return Response.json({ error: "bad-request" }, { status: 400 });
  const result = await answerOffer(id.data, player.playerId, parsed.data);
  if (!result.ok) {
    return Response.json(
      { error: result.reason },
      { status: STATUS[result.reason] ?? 400 },
    );
  }
  return Response.json(absoluteImageUrls({ offer: result.offer }));
}
