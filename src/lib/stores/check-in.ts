import "server-only";

import { storeHere } from "@/lib/events/store-days";
import {
  awardCheckIn,
  awardRoomStarted,
  type CheckInResult,
} from "@/lib/players/embers";
import { enterStoreRoom } from "@/lib/stores/enter-store-room";
import { leaveRoomsAway } from "@/lib/stores/leave-away";

/**
 * Checking in at the game store the phone is standing in: the founder
 * (2026-11-29), "even just checking in at a game store should give
 * embers, even if there's no tournament." The position is compared
 * with the stores' pins once (storeHere) and never written; only a
 * store whose pin is within a store's width counts.
 */
export type CheckIn =
  | { store: null }
  | ({ store: { id: string; name: string; code: string } } & CheckInResult);

export async function checkInHere(
  playerId: string,
  latitude: number,
  longitude: number,
): Promise<CheckIn> {
  /* The same look takes you out of rooms you have walked away from
     (leave-away.ts), whether or not you are at another store now. */
  const [store] = await Promise.all([
    storeHere(latitude, longitude),
    leaveRoomsAway(playerId, latitude, longitude),
  ]);
  if (!store) return { store: null };
  /* Being there also puts you in the store's trade room (2026-11-29),
     and the one who walks into an empty room gets the first-in bonus. */
  const [result, room] = await Promise.all([
    awardCheckIn(playerId, store.storeId),
    enterStoreRoom(playerId, store.code),
  ]);
  const started = room?.started ? await awardRoomStarted(playerId, store.storeName) : 0;
  return {
    store: { id: store.storeId, name: store.storeName, code: store.code },
    ...result,
    started,
    /* Seated by being here; false with "Automatically join trade rooms"
       off, when the banner says Join trade room instead of Open. */
    inRoom: room !== null,
  };
}
