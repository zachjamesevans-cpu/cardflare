import { apiPlayer } from "@/lib/api/auth";
import { inviteHandle } from "@/lib/players/referral-rules";
import { inviteView } from "@/lib/players/referrals";
import { siteUrl } from "@/lib/site";

export const dynamic = "force-dynamic";

/**
 * What an invite link shows in the app (screens/invite.tsx): who
 * invited you and, when signed in, whether they can be added as your
 * inviter. Signed out is allowed: the card shows before sign-up. The
 * website's /i/<handle> reads the same function.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ handle: string }> },
): Promise<Response> {
  const handle = inviteHandle((await params).handle);
  if (!handle) return Response.json({ inviter: null, viewer: null });
  const player = await apiPlayer(request);
  const view = await inviteView(handle, player?.playerId ?? null);
  return Response.json({
    inviter: view.inviter
      ? {
          ...view.inviter,
          avatarUrl: view.inviter.avatarUrl?.startsWith("/")
            ? `${siteUrl()}${view.inviter.avatarUrl}`
            : view.inviter.avatarUrl,
        }
      : null,
    viewer: view.viewer,
  });
}
