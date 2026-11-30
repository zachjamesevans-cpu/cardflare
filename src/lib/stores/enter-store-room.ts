import "server-only";

import { resolveCode, enterRoomByCode } from "@/lib/events/rooms";
import { countParticipants, joinEvent } from "@/lib/events/participants";
import { boardWritable, roomPhase } from "@/lib/events/schema";
import { postFlaresOnJoin } from "@/lib/events/auto-post";
import { linkSessionToPlayer, sessionForPlayer } from "@/lib/players/accounts";
import { saveLocal } from "@/lib/players/locals";
import { showInRoomsFor } from "@/lib/stores/room-presence";
import {
  accountRoomIdentity,
  nameSessionAfterAccount,
} from "@/lib/players/room-identity";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase/admin";

/**
 * Being at the store puts you in its trade room. The founder
 * (2026-11-29): "if you're at the store, you're already in the trade
 * room automatically - it's redundant to have a join thing."
 *
 * Called by the check-in, whose position the server has just matched
 * to the store's pin, so this is the one join that needs no tap: the
 * same steps as the room's join (a signed-in account's own seat, the
 * store saved as a local, the player's Flares posted as they walk in),
 * by the store's counter code, which opens today's walk-in room when
 * nothing else is running.
 *
 * `started` says the room had nobody in it before this player: the
 * check-in pays the first-in bonus on it.
 */
export type EnteredRoom = { roomId: string; started: boolean };

export async function enterStoreRoom(
  playerId: string,
  storeCode: string,
): Promise<EnteredRoom | null> {
  if (!isSupabaseConfigured()) return null;
  /* "Show me in rooms when I'm at a store", off: the check-in still pays,
     nobody is seated (room-presence.ts). */
  if (!(await showInRoomsFor(playerId))) return null;
  try {
    /* Who was in before, asked before this player's own seat is written. */
    const before = await resolveCode(storeCode);
    const earlier = before.outcome === "room" ? before.room : null;
    const counts = earlier ? await countParticipants([earlier.id]) : null;
    const wasEmpty = !earlier || (counts?.get(earlier.id)?.total ?? 0) === 0;

    const room = await enterRoomByCode(storeCode);
    if (!room || !boardWritable(roomPhase(room, Date.now()))) return null;

    const { data: player } = await getSupabaseAdmin()
      .from("players")
      .select("display_name")
      .eq("id", playerId)
      .maybeSingle();
    if (!player?.display_name) return null;

    /* The account's own seat. Only a first room ever makes one: going
       through accountRoomIdentity with no device would mint a fresh
       token on every check-in for a seat nobody carries. */
    const existing = await sessionForPlayer(playerId);
    const seat =
      existing ??
      (await accountRoomIdentity(playerId, player.display_name, null)).session;
    const session = await nameSessionAfterAccount(seat, player.display_name);
    if (!(await joinEvent(room.id, session.id))) return null;
    if (!session.player_id) await linkSessionToPlayer(session.id, playerId);

    await saveLocal(playerId, room.storeId);
    await postFlaresOnJoin(room.id, session, playerId);

    return { roomId: room.id, started: wasEmpty };
  } catch (error) {
    console.error("Could not put the player in the store's room", error);
    return null;
  }
}
