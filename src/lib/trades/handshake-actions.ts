"use server";

import { revalidatePath } from "next/cache";

import { getViewer } from "@/lib/auth/session";
import { checkRateLimit } from "@/lib/rate-limit";
import { playerForUser } from "@/lib/players/accounts";
import { checkInHere, type CheckIn } from "@/lib/stores/check-in";
import { tradeFailureMessage } from "./thread-trade-copy";
import {
  handshakeFor,
  redeemHandshake,
  type HandshakeState,
  type TradeConfirmed,
} from "./thread-trades";

/**
 * The website's handshake and check-in: the same lib the app's API
 * calls, with the player re-established from the session each time
 * (a Server Action is a public POST endpoint).
 */

const SIGN_IN = "Sign in first.";
const TOO_MANY = "Slow down a moment, then try again.";

async function viewerPlayerId(): Promise<string | null> {
  const viewer = await getViewer();
  if (viewer.kind === "player") return viewer.playerId;
  if (viewer.kind === "anonymous") return null;
  return (await playerForUser(viewer.user.id))?.id ?? null;
}

/** The code to show, or what it came to once scanned. Polled while open. */
export async function handshakeAction(
  tradeId: string,
): Promise<{ ok: true; state: HandshakeState } | { ok: false; message: string }> {
  const playerId = await viewerPlayerId();
  if (!playerId) return { ok: false, message: SIGN_IN };
  if (!checkRateLimit(`handshake:${playerId}`, 120, 5 * 60 * 1000).allowed) {
    return { ok: false, message: TOO_MANY };
  }
  const outcome = await handshakeFor(tradeId, playerId);
  return outcome.ok
    ? { ok: true, state: outcome.state }
    : { ok: false, message: tradeFailureMessage(outcome.reason) };
}

/** Scanning the other side's code: confirmed, face to face. */
export async function redeemHandshakeAction(
  token: string,
): Promise<{ ok: true; trade: TradeConfirmed } | { ok: false; message: string }> {
  const playerId = await viewerPlayerId();
  if (!playerId) return { ok: false, message: SIGN_IN };
  if (!checkRateLimit(`handshake-scan:${playerId}`, 30, 5 * 60 * 1000).allowed) {
    return { ok: false, message: TOO_MANY };
  }
  const outcome = await redeemHandshake(token, playerId);
  if (!outcome.ok) return { ok: false, message: tradeFailureMessage(outcome.reason) };
  revalidatePath("/local");
  return { ok: true, trade: outcome.trade };
}

/** Checking in at the store the browser says it is standing in. */
export async function checkInAction(
  latitude: number,
  longitude: number,
): Promise<{ ok: true; checkIn: CheckIn } | { ok: false; message: string }> {
  const playerId = await viewerPlayerId();
  if (!playerId) return { ok: false, message: SIGN_IN };
  if (
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude) ||
    Math.abs(latitude) > 90 ||
    Math.abs(longitude) > 180
  ) {
    return { ok: false, message: "Could not read where you are." };
  }
  if (!checkRateLimit(`check-in:${playerId}`, 10, 10 * 60 * 1000).allowed) {
    return { ok: false, message: TOO_MANY };
  }
  return { ok: true, checkIn: await checkInHere(playerId, latitude, longitude) };
}
