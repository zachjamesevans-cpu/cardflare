"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { getViewer } from "@/lib/auth/session";
import { PLAN_REFUSALS } from "@/lib/events/store-day-rules";
import {
  planVisit,
  storeDays,
  storeHere,
  storePicker,
  type StoreDays,
  type StoreHere,
  type StorePicker,
} from "@/lib/events/store-days";
import { accountIdentity } from "@/lib/players/account-identity";
import { getPlayerSession, setPlayerCookie } from "@/lib/players/session";
import { checkRateLimit } from "@/lib/rate-limit";
import { clientKey } from "@/lib/request-context";
import { EMPTY_PEEK, storePeek, type StorePeek } from "@/lib/stores/store-peek";
import { isValidJoinCode, normalizeJoinCode } from "@/lib/events/join-code";
import {
  countParticipants,
  findParticipation,
  sessionInEventForPlayer,
} from "@/lib/events/participants";
import { resolveCode } from "@/lib/events/rooms";
import { yourGames } from "@/lib/players/game-mix";

/**
 * Store days, the website's server half. A Server Action is a public
 * POST endpoint, so the player comes from the cookie and every rule is
 * store-days.ts's, the same the app's routes apply.
 */

const storeIdSchema = z.guid();
const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const coordinate = z.number().finite();

export async function storeDaysAction(storeId: string): Promise<StoreDays | null> {
  const id = storeIdSchema.safeParse(storeId);
  if (!id.success) return null;
  const account = await accountIdentity(await getViewer());
  return storeDays(id.data, account?.playerId ?? null);
}

export async function planVisitAction(
  storeId: string,
  date: string,
): Promise<
  | { ok: true; eventId: string; code: string | null; goingCount: number }
  | { ok: false; message: string }
> {
  const id = storeIdSchema.safeParse(storeId);
  const day = dateSchema.safeParse(date);
  if (!id.success || !day.success)
    return { ok: false, message: PLAN_REFUSALS["bad-day"] };

  const account = await accountIdentity(await getViewer());
  if (!account) return { ok: false, message: PLAN_REFUSALS["no-account"] };

  const rate = checkRateLimit(`going:${await clientKey()}`, 40, 10 * 60 * 1000);
  if (!rate.allowed) {
    return { ok: false, message: "Too many taps just now. Please wait a moment." };
  }

  const result = await planVisit(
    id.data,
    day.data,
    account.playerId,
    account.displayName,
    await getPlayerSession(),
  );
  if (!result.ok) return { ok: false, message: PLAN_REFUSALS[result.reason] };
  if (result.freshToken) await setPlayerCookie(result.freshToken);

  revalidatePath("/nights");
  revalidatePath("/feed");
  revalidatePath(`/s/${id.data}`);
  if (result.code) revalidatePath(`/e/${result.code}`);
  return {
    ok: true,
    eventId: result.eventId,
    code: result.code,
    goingCount: result.goingCount,
  };
}

/** "Find the store I'm in", from the browser's position, used once. */
export async function storeHereAction(
  latitude: number,
  longitude: number,
): Promise<StoreHere | null> {
  const lat = coordinate.min(-90).max(90).safeParse(latitude);
  const lng = coordinate.min(-180).max(180).safeParse(longitude);
  if (!lat.success || !lng.success) return null;
  const rate = checkRateLimit(`store-here:${await clientKey()}`, 30, 10 * 60 * 1000);
  if (!rate.allowed) return null;
  return storeHere(lat.data, lng.data);
}

/** The plan-a-visit picker's stores: the ones you follow, then the ones near you. */
export async function storePickerAction(): Promise<StorePicker> {
  const account = await accountIdentity(await getViewer());
  return storePicker(account?.playerId ?? null, null);
}

/**
 * The store banner's look into the trade room: the cards people are
 * looking for and the tournament clocks. Public, the same board
 * the room's own page shows anyone; polled while the banner is up.
 */
export async function storePeekAction(
  storeId: string,
  code: string,
): Promise<StorePeek> {
  const id = storeIdSchema.safeParse(storeId);
  if (!id.success || typeof code !== "string" || code.length > 32) return EMPTY_PEEK;
  const rate = checkRateLimit(`store-peek:${await clientKey()}`, 120, 10 * 60 * 1000);
  if (!rate.allowed) return EMPTY_PEEK;
  const account = await accountIdentity(await getViewer());
  return storePeek(id.data, code, account ? await yourGames(account.playerId) : []);
}

/**
 * How many players are in a store's room right now, for the store
 * banner's "7 players · 22 Flares" (2026-12-25). Only for a viewer with
 * a seat in that room, by this browser's cookie or by the account from
 * any device: who is there is for the people in the room (2026-12-01),
 * so anyone else gets null and the banner says only the Flares. The
 * app's banner reads the same count off the room's own answer.
 */
export async function storeRoomPlayersAction(code: string): Promise<number | null> {
  if (typeof code !== "string" || code.length > 32) return null;
  const normalized = normalizeJoinCode(code);
  if (!isValidJoinCode(normalized)) return null;
  const rate = checkRateLimit(
    `store-room-players:${await clientKey()}`,
    120,
    10 * 60 * 1000,
  );
  if (!rate.allowed) return null;

  const resolved = await resolveCode(normalized).catch(() => null);
  if (resolved?.outcome !== "room") return null;
  const roomId = resolved.room.id;

  const [cookie, account] = await Promise.all([
    getPlayerSession(),
    accountIdentity(await getViewer()),
  ]);
  const seated =
    (cookie && (await findParticipation(roomId, cookie.id))) ||
    (account && (await sessionInEventForPlayer(account.playerId, roomId)));
  if (!seated) return null;

  const counts = await countParticipants([roomId]);
  return counts.get(roomId)?.present ?? 0;
}
