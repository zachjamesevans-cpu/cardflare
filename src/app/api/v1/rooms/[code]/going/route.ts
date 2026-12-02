import { absoluteAvatars } from "@/lib/api/absolute-avatars";
import { apiPlayer } from "@/lib/api/auth";
import { goingList } from "@/lib/events/going-list";

export const dynamic = "force-dynamic";

/**
 * Who's going to a night, for the app (going-list.ts): everyone going,
 * their picture and the binder they're bringing. Signed in only: a
 * guest gets 401 and the screen asks them to sign in.
 */

type Params = { params: Promise<{ code: string }> };

export async function GET(request: Request, { params }: Params): Promise<Response> {
  const code = (await params).code;
  if (!/^[A-Za-z0-9-]{3,32}$/.test(code)) {
    return Response.json({ error: "not-found" }, { status: 404 });
  }
  const account = await apiPlayer(request);
  if (!account) return Response.json({ error: "sign-in" }, { status: 401 });

  const list = await goingList(code, account.playerId);
  if (!list) return Response.json({ error: "not-found" }, { status: 404 });
  /* Faces and card art are site-relative paths; a phone needs the origin. */
  return Response.json(absoluteAvatars(list));
}
