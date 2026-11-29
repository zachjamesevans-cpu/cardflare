import "server-only";

import { storeHere } from "@/lib/events/store-days";
import { awardCheckIn, type CheckInResult } from "@/lib/players/embers";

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
  const store = await storeHere(latitude, longitude);
  if (!store) return { store: null };
  const result = await awardCheckIn(playerId, store.storeId);
  return {
    store: { id: store.storeId, name: store.storeName, code: store.code },
    ...result,
  };
}
