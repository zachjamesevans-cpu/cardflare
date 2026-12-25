/**
 * A store's @handle, and how a store is addressed (2026-12-25).
 *
 * The founder: "shared username pool. thats the cleanest way to do it".
 * A handle names a player OR a store, never both, so a store's handle
 * follows the player rules exactly (`HANDLE_PATTERN`, `handleSchema`)
 * and is checked against both tables. The database enforces the pool
 * (20261225100000_store_handles.sql); this file is the part the browser
 * and the unit tests can read without one.
 */

import { HANDLE_MAX, HANDLE_MIN, HANDLE_PATTERN } from "@/lib/players/handle";

/** Made from a name that leaves too little: obviously wants changing. */
export const STORE_HANDLE_FALLBACK = "store";

/**
 * A store's name as one word, the way a shop spells its own Instagram:
 * "Dragon's Lair" is dragonslair. Mirrors `public.store_handle_from` in
 * the migration, character for character.
 */
export function storeHandleFrom(name: string): string {
  const derived = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "")
    .slice(0, HANDLE_MAX);
  return derived.length >= HANDLE_MIN ? derived : STORE_HANDLE_FALLBACK;
}

/** Any uuid, any case: the shape `z.guid()` accepts. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type StoreRef = { kind: "id"; id: string } | { kind: "handle"; handle: string };

/**
 * What the `[storeId]` in an address means: the store's uuid (as every
 * link before handles was written, and as the app still sends it) or
 * its handle, in any case, with or without the "@". Null for anything
 * that can be neither, which the caller answers with a 404 without
 * asking the database.
 */
export function parseStoreRef(raw: string): StoreRef | null {
  let value = raw.trim();
  try {
    value = decodeURIComponent(value);
  } catch {
    /* Not percent-encoded after all: read it as it is. */
  }
  value = value.trim();
  if (UUID.test(value)) return { kind: "id", id: value.toLowerCase() };
  const handle = value.replace(/^@/, "").toLowerCase();
  return HANDLE_PATTERN.test(handle) ? { kind: "handle", handle } : null;
}

/**
 * The handle to show, or null when there is none worth showing: before
 * the migration has run, a store's `handle` is its id, which is an
 * address and not a name.
 */
export function storeHandleLabel(handle: string | null | undefined): string | null {
  return handle && HANDLE_PATTERN.test(handle) ? `@${handle}` : null;
}

/**
 * Where a store's page lives: /s/<handle>, or /s/<uuid> while a store
 * has no handle yet. Every share link and canonical URL goes through
 * here, so the address people pass around is the one they can read.
 */
export function storePath(store: { storeId: string; handle?: string | null }): string {
  return `/s/${store.handle && HANDLE_PATTERN.test(store.handle) ? store.handle : store.storeId}`;
}
