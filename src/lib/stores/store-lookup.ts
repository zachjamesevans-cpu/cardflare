import "server-only";

import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase/admin";
import { parseStoreRef } from "@/lib/stores/store-handle";

const UNIQUE_VIOLATION = "23505";

/**
 * The store's uuid for whatever the address said: a uuid is taken as it
 * is (lowercased, so a link in capitals still finds the row), a handle is
 * looked up. Null when it is neither, or no store holds that handle.
 *
 * Before the handle migration has run there is no column to ask, and a
 * handle simply finds nothing; uuid addresses keep working throughout.
 */
export async function storeIdFor(raw: string): Promise<string | null> {
  const ref = parseStoreRef(raw);
  if (!ref) return null;
  if (ref.kind === "id") return ref.id;
  if (!isSupabaseConfigured()) return null;

  const { data, error } = await getSupabaseAdmin()
    .from("stores")
    .select("id")
    .eq("handle", ref.handle)
    .maybeSingle();
  if (error) {
    if (error.code !== "42703")
      console.error("Could not look up a store handle", error);
    return null;
  }
  return data?.id ?? null;
}

/**
 * A store's handle, or its id while it has none (before the migration).
 * `storeHandleLabel` and `storePath` both know an id is not a handle.
 */
export async function storeHandleOf(storeId: string): Promise<string> {
  if (!isSupabaseConfigured()) return storeId;
  const { data, error } = await getSupabaseAdmin()
    .from("stores")
    .select("handle")
    .eq("id", storeId)
    .maybeSingle();
  if (error && error.code !== "42703") {
    console.error("Could not read a store handle", error);
  }
  return data?.handle ?? storeId;
}

/**
 * Whether a STORE may take this handle: the shared pool, asked from the
 * store's side. Taken when any player holds it, or any other store; the
 * store's own current handle is not "taken" from itself.
 *
 * Advisory, the same as the player check: the triggers in
 * 20261225100000_store_handles.sql are the gate, and a failed read says
 * yes and lets them decide rather than blocking a free handle.
 */
export async function isStoreHandleFree(
  handle: string,
  exceptStoreId: string,
): Promise<boolean> {
  if (!isSupabaseConfigured()) return true;
  const wanted = handle.trim().toLowerCase();
  const admin = getSupabaseAdmin();

  const [players, stores] = await Promise.all([
    admin.from("players").select("id").eq("handle", wanted).limit(1),
    admin
      .from("stores")
      .select("id")
      .eq("handle", wanted)
      .neq("id", exceptStoreId)
      .limit(1),
  ]);

  if (players.error) console.error("Could not check player handles", players.error);
  if (stores.error && stores.error.code !== "42703") {
    console.error("Could not check store handles", stores.error);
  }
  return (players.data ?? []).length === 0 && (stores.data ?? []).length === 0;
}

export type SetStoreHandleResult = "saved" | "taken" | "error";

/**
 * Writes a store's handle. A 23505 is "taken", whichever table had it:
 * the unique index (another store) and the shared-pool trigger (a
 * player) raise the same code on purpose.
 */
export async function setStoreHandle(
  storeId: string,
  handle: string,
): Promise<SetStoreHandleResult> {
  if (!isSupabaseConfigured()) return "error";
  const { error } = await getSupabaseAdmin()
    .from("stores")
    .update({ handle })
    .eq("id", storeId);
  if (!error) return "saved";
  if (error.code === UNIQUE_VIOLATION) return "taken";
  console.error("Could not save the store handle", error);
  return "error";
}
