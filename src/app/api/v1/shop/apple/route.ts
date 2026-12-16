import { z } from "zod";

import { apiPlayer, badRequest, unauthorized } from "@/lib/api/auth";
import { readJsonPayload } from "@/lib/api/payload";
import { appleEnvironmentHint } from "@/lib/billing/apple";
import { confirmAppleCosmetic } from "@/lib/shop/cosmetic-purchases";

export const dynamic = "force-dynamic";

/**
 * The app finished (or restored) a StoreKit purchase. A POKE: the
 * server asks Apple what was bought and paid before handing anything
 * over (src/lib/shop/cosmetic-purchases.ts). A set's own product needs
 * no target (Restore sends none); a legacy price point names one.
 */
const slug = z.string().min(1).max(80);
/* StoreKit's environment ("Production", "Sandbox", "Xcode"): a hint for
   which of Apple's hosts to ask first, never a reason to believe more.
   Older builds do not send it. */
const environment = z.string().max(32).optional();
const transactionId = z.string().min(1).max(64);
const schema = z.union([
  z.object({ transactionId, slug, environment }),
  z.object({ transactionId, bundle: slug, environment }),
  z.object({ transactionId, environment }),
]);

export async function POST(request: Request): Promise<Response> {
  const player = await apiPlayer(request);
  if (!player) return unauthorized();
  const parsed = schema.safeParse(await readJsonPayload(request));
  if (!parsed.success) return badRequest("Could not read the purchase");
  const { transactionId, environment: hint, ...rest } = parsed.data;
  const target =
    "slug" in rest
      ? { slug: rest.slug }
      : "bundle" in rest
        ? { bundle: rest.bundle }
        : null;
  const outcome = await confirmAppleCosmetic(
    player.playerId,
    transactionId,
    target,
    appleEnvironmentHint(hint),
  );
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
