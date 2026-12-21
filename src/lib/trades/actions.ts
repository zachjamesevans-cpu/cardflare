"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { findParticipation } from "@/lib/events/participants";
import { isValidJoinCode, normalizeJoinCode } from "@/lib/events/join-code";
import { resolveCode } from "@/lib/events/rooms";
import { roomPhase } from "@/lib/events/schema";
import { text } from "@/lib/form-value";
import {
  notifyTradeAcknowledged,
  notifyTradeConfirmed,
} from "@/lib/notifications/notify";
import { getPlayerSession } from "@/lib/players/session";
import { checkRateLimit } from "@/lib/rate-limit";
import { LIMITS } from "@/lib/api/throttle";
import { clearWantForFlare } from "@/lib/players/wants";
import { acknowledgeTrade, confirmTrade } from "./repository";
import { answerTradeBinders, tradeBinderAnswer } from "./trade-binders";

/**
 * Confirming a trade. One action for both shapes: with a partner (tapped
 * from an offer, which is the proof they said "I have this") and without
 * (the trade happened with somebody who never used the app's offer button —
 * still worth the tally).
 *
 * A plain form action, same as offers: the whole chain — session, room,
 * membership — is re-established here because a Server Action is a public
 * POST endpoint, and `confirmTrade` re-checks ownership and the partner's
 * offer server-side.
 */

export async function confirmTradeAction(formData: FormData): Promise<void> {
  const code = normalizeJoinCode(text(formData, "code"));
  if (!isValidJoinCode(code)) return;

  const flareId = text(formData, "flareId");
  if (!flareId) redirect(`/e/${code}`);

  const session = await getPlayerSession();
  if (!session) redirect(`/e/${code}`);

  /* Per room identity, not per network: a shop shares one wifi, and a
     real night confirms a handful of trades, not dozens. */
  const rate = checkRateLimit(
    `trade-confirm:${session.id}`,
    LIMITS.tradeConfirm.limit,
    LIMITS.tradeConfirm.windowMs,
  );
  if (!rate.allowed) redirect(`/e/${code}`);

  // Resolved, never entered: confirming a trade is not a way into a room.
  const resolved = await resolveCode(code);
  if (resolved.outcome !== "room") redirect(`/e/${code}`);

  const participation = await findParticipation(resolved.room.id, session.id);
  if (!participation) redirect(`/e/${code}`);

  /* A night that has ended takes no more trades. */
  if (roomPhase(resolved.room) === "finished") redirect(`/e/${code}`);

  const partner = text(formData, "partnerSessionId");

  const outcome = await confirmTrade(
    flareId,
    resolved.room.id,
    session.id,
    partner || null,
  );

  if (!outcome.ok) {
    // The re-render shows the truthful state; the reason is for the logs.
    console.error(`Trade confirm refused: ${outcome.reason}`);
  } else {
    // A found card leaves the requester's saved wants by itself.
    await clearWantForFlare(flareId);

    // The partner walked back to their table; their account hears about it.
    if (partner) {
      await notifyTradeConfirmed(flareId, partner, session.display_name);
    }
  }

  revalidatePath(`/e/${code}`);
  redirect(`/e/${code}`);
}

/**
 * The partner's "Yes, we traded". The second hand on a trade, and the
 * tap that settles it. Re-establishes the session and the room the
 * same way confirming does; `acknowledgeTrade` scopes the write to the
 * holder's own session.
 */
export async function acknowledgeTradeAction(formData: FormData): Promise<void> {
  const code = normalizeJoinCode(text(formData, "code"));
  if (!isValidJoinCode(code)) return;

  const tradeId = text(formData, "tradeId");
  if (!tradeId) redirect(`/e/${code}`);

  const session = await getPlayerSession();
  if (!session) redirect(`/e/${code}`);

  const resolved = await resolveCode(code);
  if (resolved.outcome !== "room") redirect(`/e/${code}`);

  if (roomPhase(resolved.room) === "finished") redirect(`/e/${code}`);

  const outcome = await acknowledgeTrade(tradeId, session.id);
  /* Who to tell comes from the stored trade, never from the form. */
  if (outcome.ok && outcome.flareId && outcome.requesterSessionId) {
    await notifyTradeAcknowledged(
      outcome.flareId,
      outcome.requesterSessionId,
      session.display_name,
      session.id,
    );
  }

  revalidatePath(`/e/${code}`);
  redirect(`/e/${code}`);
}

/**
 * The viewer's answer about their own binders after a room's trade: Undo,
 * or which binder the card goes in. The same answer the chat takes. The
 * account comes from the session, never the request, and
 * `answerTradeBinders` only touches that account's own lines. Allowed
 * after the night has ended: a card is put away at home.
 */
export async function answerRoomTradeBindersAction(
  code: string,
  tradeId: string,
  answer: unknown,
): Promise<{ ok: boolean }> {
  const joinCode = normalizeJoinCode(String(code));
  const parsed = tradeBinderAnswer.safeParse(answer);
  if (!isValidJoinCode(joinCode) || !parsed.success) return { ok: false };
  if (!/^[0-9a-f-]{36}$/i.test(String(tradeId))) return { ok: false };

  const session = await getPlayerSession();
  if (!session?.player_id) return { ok: false };

  const ok = await answerTradeBinders(tradeId, session.player_id, parsed.data);
  if (ok) revalidatePath(`/e/${joinCode}`);
  return { ok };
}
