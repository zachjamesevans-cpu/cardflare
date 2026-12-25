"use server";

import { revalidatePath } from "next/cache";

import { getViewer } from "@/lib/auth/session";
import { playerForUser } from "@/lib/players/accounts";
import { clearHomeStore, setHomeStore } from "@/lib/players/home-store";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Your home store, from the website (2026-12-24): the app's PUT and
 * DELETE /api/v1/home-store. The player comes from the cookie, never
 * from the client.
 */
export async function homeStoreAction(
  storeId: string,
  home: boolean,
): Promise<{ ok: boolean; home: boolean }> {
  if (!UUID.test(storeId)) return { ok: false, home: !home };
  const viewer = await getViewer();
  const playerId =
    viewer.kind === "player"
      ? viewer.playerId
      : viewer.kind === "anonymous"
        ? null
        : ((await playerForUser(viewer.user.id))?.id ?? null);
  if (!playerId) return { ok: false, home: !home };
  const ok = home
    ? await setHomeStore(playerId, storeId)
    : await clearHomeStore(playerId);
  if (ok) revalidatePath(`/s/${storeId}`);
  return { ok, home: ok ? home : !home };
}
