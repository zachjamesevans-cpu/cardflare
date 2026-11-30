import "server-only";

import type { LocalStore } from "@/lib/players/locals";
import { getSupabaseAdmin } from "@/lib/supabase/admin";

/**
 * A night a store you follow has just changed: moved, renamed or
 * cancelled. The founder (2026-11-29): "the feed should show stores
 * events updated." The database notes the change itself
 * (events.changed_at, 20261129140000), so the night comes back up in the
 * Following stream at the moment it changed, saying what is true now.
 */
export interface EventUpdateItem {
  kind: "eventUpdate";
  eventId: string;
  storeId: string;
  storeName: string;
  eventName: string;
  code: string | null;
  startsAt: string;
  timeZone: string;
  cancelled: boolean;
  /** When it changed: where it sits in the stream. */
  postedAt: string;
}

/** How long a change stays news. */
const UPDATE_DAYS = 3;

export async function eventUpdateItems(
  locals: LocalStore[],
): Promise<EventUpdateItem[]> {
  if (locals.length === 0) return [];
  const byStore = new Map(locals.map((local) => [local.storeId, local]));
  const since = new Date(Date.now() - UPDATE_DAYS * 86_400_000).toISOString();
  /* A night that has already happened is not worth a change notice. */
  const notOver = new Date(Date.now() - 6 * 3_600_000).toISOString();

  const { data, error } = await getSupabaseAdmin()
    .from("events")
    .select("id, store_id, name, join_code, starts_at, cancelled_at, changed_at")
    .in("store_id", [...byStore.keys()])
    .eq("kind", "scheduled")
    .gt("changed_at", since)
    .gt("starts_at", notOver)
    .order("changed_at", { ascending: false })
    .limit(10);
  if (error) {
    /* 42703: the column is not there yet. */
    if (error.code !== "42703") console.error("Could not read event updates", error);
    return [];
  }

  return (data ?? []).flatMap((row): EventUpdateItem[] => {
    const local = byStore.get(row.store_id);
    if (!local || !row.changed_at) return [];
    return [
      {
        kind: "eventUpdate",
        eventId: row.id,
        storeId: row.store_id,
        storeName: local.name,
        eventName: row.name,
        code: row.join_code,
        startsAt: row.starts_at,
        timeZone: local.timeZone,
        cancelled: row.cancelled_at !== null,
        postedAt: row.changed_at,
      },
    ];
  });
}
