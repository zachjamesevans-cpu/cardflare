import { absoluteAvatars } from "@/lib/api/absolute-avatars";
import { apiPlayer, unauthorized } from "@/lib/api/auth";
import { myStoreConversations } from "@/lib/stores/inbox";

export const dynamic = "force-dynamic";

/**
 * The player's conversations with stores, newest first, for the app's
 * Messages (the store inbox, 2026-12-25).
 */
export async function GET(request: Request): Promise<Response> {
  const player = await apiPlayer(request);
  if (!player) return unauthorized();
  const conversations = await myStoreConversations(player.playerId);
  return Response.json(absoluteAvatars({ conversations }));
}
