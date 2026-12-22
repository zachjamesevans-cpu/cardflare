import { z } from "zod";

import { absoluteImageUrls } from "@/lib/api/absolute";
import { apiPlayer, badRequest, unauthorized } from "@/lib/api/auth";
import { readJsonPayload } from "@/lib/api/payload";
import { getViewer } from "@/lib/auth/session";
import { sendFailureMessage } from "@/lib/local/message-refusal";
import { MESSAGE_MAX_LENGTH } from "@/lib/local/shared";
import { closeThread, readThread, sendThreadMessage } from "@/lib/local/threads";
import { offersForThread } from "@/lib/trades/trade-offers";
import { LIMITS, tooMany } from "@/lib/api/throttle";
import { playerForUser } from "@/lib/players/accounts";

export const dynamic = "force-dynamic";

/**
 * Who is reading: the app by its token, the website by its session
 * cookie. The website's open chat asks here every few seconds; a Server
 * Action would queue behind, and hold up, whatever else the page is
 * doing. Reading only: writing stays with the token.
 */
async function reader(
  request: Request,
): Promise<{ playerId: string; website: boolean } | null> {
  const player = await apiPlayer(request);
  if (player) return { playerId: player.playerId, website: false };
  /* A token that did not hold up is a no, never a reason to look further. */
  if (request.headers.has("authorization") || request.headers.has("x-cf-access-token"))
    return null;
  const viewer = await getViewer();
  if (viewer.kind === "anonymous") return null;
  const playerId =
    viewer.kind === "player"
      ? viewer.playerId
      : ((await playerForUser(viewer.user.id))?.id ?? null);
  return playerId ? { playerId, website: true } : null;
}

/**
 * One conversation. Reading it IS the read receipt: the other side's
 * unread messages get their timestamp and the inbox notice clears, so
 * the next message can ring again.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ threadId: string }> },
): Promise<Response> {
  const player = await reader(request);
  if (!player) return unauthorized();

  const { threadId } = await params;
  /* "Load older": only messages before this time. Anything that is not
     a date is ignored, and the newest page comes back. */
  const before = new URL(request.url).searchParams.get("before");
  const cursor = before && !Number.isNaN(Date.parse(before)) ? before : null;
  const thread = await readThread(threadId, player.playerId, cursor);
  if (!thread.ok) return Response.json({ ok: false }, { status: 404 });
  /* Two-way trade offers in this chat (2026-12-02), newest first. Only
     with the newest page: "Load older" needs no offer card. */
  const offers =
    !cursor && thread.threadId
      ? await offersForThread(thread.threadId, player.playerId)
      : [];

  const answer = { ...thread, offers };
  /* The website draws its own paths; a phone needs them whole. */
  return Response.json(player.website ? answer : absoluteImageUrls(answer));
}

const sendSchema = z.object({
  body: z.string().trim().min(1).max(MESSAGE_MAX_LENGTH),
  /* Card mentions: any shape here, cleaned against the text in the lib. */
  mentions: z.unknown().optional(),
});

export async function POST(
  request: Request,
  { params }: { params: Promise<{ threadId: string }> },
): Promise<Response> {
  const player = await apiPlayer(request);
  if (!player) return unauthorized();

  const limited = tooMany(
    `message:${player.playerId}`,
    LIMITS.message.limit,
    LIMITS.message.windowMs,
  );
  if (limited) return limited;

  const parsed = sendSchema.safeParse(await readJsonPayload(request));
  if (!parsed.success) return badRequest("a message is needed");

  const { threadId } = await params;
  const outcome = await sendThreadMessage(
    threadId,
    player.playerId,
    parsed.data.body,
    parsed.data.mentions ?? null,
  );

  if (!outcome.ok) {
    const status =
      outcome.reason === "closed" || outcome.reason === "refused" ? 409 : 404;
    return Response.json(
      {
        ok: false,
        reason: outcome.reason,
        message: sendFailureMessage(outcome.reason),
      },
      { status },
    );
  }

  return Response.json({ ok: true });
}

/** Ends the conversation, from either chair. Final on purpose. */
export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ threadId: string }> },
): Promise<Response> {
  const player = await apiPlayer(request);
  if (!player) return unauthorized();

  const { threadId } = await params;
  const outcome = await closeThread(threadId, player.playerId);

  if (!outcome.ok) return Response.json({ ok: false }, { status: 404 });
  return Response.json({ ok: true });
}
