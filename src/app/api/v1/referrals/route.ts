import { z } from "zod";

import { apiPlayer, badRequest, unauthorized } from "@/lib/api/auth";
import { readJsonPayload } from "@/lib/api/payload";
import { checkRateLimit } from "@/lib/rate-limit";
import { inviteHandle, inviterRefusalLine } from "@/lib/players/referral-rules";
import {
  addInviter,
  markReferralPopupSeen,
  referralsPage,
  touchReferrals,
  type ReferralPerson,
} from "@/lib/players/referrals";
import { siteUrl } from "@/lib/site";

export const dynamic = "force-dynamic";

/** An avatar path made absolute, for the app (the website draws the path). */
function absolute<T extends Pick<ReferralPerson, "avatarUrl">>(person: T): T {
  return {
    ...person,
    avatarUrl: person.avatarUrl?.startsWith("/")
      ? `${siteUrl()}${person.avatarUrl}`
      : person.avatarUrl,
  };
}

/**
 * Settings -> Referrals in the app (referrals.ts): the link, totals,
 * friends and inviter, with every unpaid referral checked on the way.
 * The website's page reads the same function.
 */
export async function GET(request: Request): Promise<Response> {
  const player = await apiPlayer(request);
  if (!player) return unauthorized();
  touchReferrals(player.playerId);
  const page = await referralsPage(player.playerId);
  if (!page) return Response.json({ error: "unavailable" }, { status: 503 });
  return Response.json({
    ...page,
    friends: page.friends.map(absolute),
    inviter: page.inviter ? absolute(page.inviter) : null,
  });
}

const schema = z.discriminatedUnion("action", [
  /* "Add <name> as my inviter", from Settings or an invite link. */
  z.object({ action: z.literal("add-inviter"), handle: z.string().max(60) }),
  /* The Feed's "Know other collectors?" card, closed for good. */
  z.object({ action: z.literal("popup-seen") }),
]);

export async function POST(request: Request): Promise<Response> {
  const player = await apiPlayer(request);
  if (!player) return unauthorized();
  const parsed = schema.safeParse(await readJsonPayload(request));
  if (!parsed.success) return badRequest("Could not read that");

  if (parsed.data.action === "popup-seen") {
    await markReferralPopupSeen(player.playerId);
    return Response.json({ ok: true });
  }

  const rate = checkRateLimit(`add-inviter:${player.playerId}`, 10, 10 * 60 * 1000);
  if (!rate.allowed) {
    return Response.json({
      ok: false,
      refusal: "failed",
      message: "That is a lot of tries. Wait a few minutes.",
    });
  }
  const typed = parsed.data.handle;
  const outcome = await addInviter(player.playerId, typed, "later");
  if (!outcome.ok) {
    return Response.json({
      ok: false,
      refusal: outcome.refusal,
      message:
        outcome.refusal === "failed"
          ? "Something went wrong. Try again in a moment."
          : inviterRefusalLine(outcome.refusal, inviteHandle(typed) ?? undefined),
    });
  }
  return Response.json({ ok: true, inviter: absolute(outcome.inviter) });
}
