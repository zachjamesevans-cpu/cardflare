import { z } from "zod";

import { apiPlayer, badRequest, unauthorized } from "@/lib/api/auth";
import { readJsonPayload } from "@/lib/api/payload";
import { confirmAppleCosmetic } from "@/lib/shop/cosmetic-purchases";

export const dynamic = "force-dynamic";

/**
 * The app finished a StoreKit purchase of a price point for a cosmetic
 * or a bundle. A POKE: the server asks Apple what was paid before
 * handing anything over (src/lib/shop/cosmetic-purchases.ts).
 */
const slug = z.string().min(1).max(80);
const schema = z.union([
  z.object({ transactionId: z.string().min(1).max(64), slug }),
  z.object({ transactionId: z.string().min(1).max(64), bundle: slug }),
]);

export async function POST(request: Request): Promise<Response> {
  const player = await apiPlayer(request);
  if (!player) return unauthorized();
  const parsed = schema.safeParse(await readJsonPayload(request));
  if (!parsed.success) return badRequest("Could not read the purchase");
  const { transactionId, ...rest } = parsed.data;
  const target = "slug" in rest ? { slug: rest.slug } : { bundle: rest.bundle };
  const outcome = await confirmAppleCosmetic(player.playerId, transactionId, target);
  switch (outcome.kind) {
    case "granted":
    case "already":
      return Response.json({ ok: true, slugs: outcome.slugs });
    case "owned":
      return Response.json({ ok: true, slugs: [] });
    case "not-configured":
      return Response.json({ ok: false, reason: "not-configured" }, { status: 503 });
    case "failed":
      return Response.json({ ok: false, reason: "failed" }, { status: 503 });
    default:
      /* Apple charged but this cannot be honoured as asked: a 4xx tells
         the app to stop retrying; support can refund. */
      return Response.json({ ok: false, reason: outcome.kind }, { status: 400 });
  }
}
