import { z } from "zod";

import { absoluteAvatars } from "@/lib/api/absolute-avatars";
import { apiPlayer, badRequest, unauthorized } from "@/lib/api/auth";
import { listComments, mayDeleteComment, postOwnerId } from "@/lib/feed/posts";

/**
 * A post's comments and nothing else, for the app's comments sheet
 * (mobile/src/screens/comments.tsx): the thread, and for each line
 * whether it is yours and whether you may delete it.
 *
 * The post screen's GET /api/v1/posts/:id reads the whole post (about
 * twenty-five queries) to draw a thread the Feed already has the post
 * for. This reads the thread in three rounds, so the sheet fills as it
 * opens. The founder (2026-11-28): "it takes 7 seconds just to load ...
 * it should just swipe up from bottom to show comments, like instagram".
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ postId: string }> },
): Promise<Response> {
  const player = await apiPlayer(request);
  if (!player) return unauthorized();

  const { postId } = await params;
  if (!z.guid().safeParse(postId).success) return badRequest("postId is required");

  const [thread, owner] = await Promise.all([
    listComments(postId, player.playerId),
    postOwnerId(postId),
  ]);
  const comments = thread.map((comment) => ({
    ...comment,
    mine: comment.playerId === player.playerId,
    deletable: mayDeleteComment(player.playerId, comment.playerId, owner),
  }));
  return Response.json(absoluteAvatars({ comments }));
}
