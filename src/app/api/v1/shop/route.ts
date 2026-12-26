import { z } from "zod";

import { apiPlayer, badRequest, unauthorized } from "@/lib/api/auth";
import { readJsonPayload } from "@/lib/api/payload";
import { LIMITS, tooMany } from "@/lib/api/throttle";
import { checkMilestones } from "@/lib/players/milestones";
import {
  buyShopBundle,
  buyShopItem,
  giftShopItem,
  markGiftsSeen,
  setWished,
  shopFront,
  wearBundle,
  wearShopItem,
} from "@/lib/shop/shop";
import { SHOP_KINDS } from "@/lib/shop/shop-rules";

export const dynamic = "force-dynamic";

/**
 * The shop, for the app (2026-12-03). GET is the floor; POST is every
 * move on it. The same lib the website's actions call.
 */
export async function GET(request: Request): Promise<Response> {
  const player = await apiPlayer(request);
  if (!player) return unauthorized();
  /*
   * ?settle=1, the app's opening read (2026-12-25): milestones newly
   * reached are paid before the balance is read, as the website's /shop
   * and the profile's GET already do. Without it the app's shop could
   * read the balance a beat before a payout the profile counted, and the
   * two screens disagreed. A refresh after a buy leaves it off and stays
   * quick.
   */
  if (new URL(request.url).searchParams.get("settle") === "1") {
    await checkMilestones(player.playerId).catch(() => null);
  }
  return Response.json({ ok: true, shop: await shopFront(player.playerId) });
}

const slug = z.string().min(1).max(80);
const schema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("buy"), slug }),
  z.object({ action: z.literal("buy-bundle"), bundle: slug }),
  z.object({ action: z.literal("wish"), slug, wished: z.boolean() }),
  z.object({
    action: z.literal("gift"),
    slug,
    to: z.guid(),
    note: z.string().max(140).nullish(),
  }),
  z.object({
    action: z.literal("wear"),
    kind: z.enum(SHOP_KINDS),
    slug: slug.nullable(),
  }),
  z.object({ action: z.literal("wear-bundle"), bundle: slug }),
  z.object({ action: z.literal("gifts-seen"), id: z.guid().optional() }),
]);

export async function POST(request: Request): Promise<Response> {
  const player = await apiPlayer(request);
  if (!player) return unauthorized();
  const limited = tooMany(
    `shop:${player.playerId}`,
    LIMITS.message.limit,
    LIMITS.message.windowMs,
  );
  if (limited) return limited;
  const parsed = schema.safeParse(await readJsonPayload(request));
  if (!parsed.success) return badRequest("Could not read that");
  const id = player.playerId;
  const input = parsed.data;

  switch (input.action) {
    case "buy":
      return Response.json({ ok: true, outcome: await buyShopItem(id, input.slug) });
    case "buy-bundle":
      return Response.json({
        ok: true,
        outcome: await buyShopBundle(id, input.bundle),
      });
    case "wish":
      return Response.json({
        ok: true,
        wished: await setWished(id, input.slug, input.wished),
      });
    case "gift":
      return Response.json({
        ok: true,
        outcome: await giftShopItem(id, input.to, input.slug, input.note ?? null),
      });
    case "wear":
      return Response.json({ ok: await wearShopItem(id, input.kind, input.slug) });
    case "wear-bundle":
      return Response.json({ ok: await wearBundle(id, input.bundle) });
    case "gifts-seen":
      await markGiftsSeen(id, input.id);
      return Response.json({ ok: true });
  }
}
