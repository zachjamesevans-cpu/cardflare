import "server-only";

import { notifyStoreReply } from "@/lib/notifications/notify";
import { avatarSrc } from "@/lib/players/profile-image";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase/admin";
import { storeIdFor } from "@/lib/stores/store-lookup";

import { STORE_MESSAGE_MAX } from "./store-inbox-copy";

/**
 * The store inbox, server side (2026-12-25). A player writes to a store
 * from its page; the store's staff (its store_members, owners and
 * organizers alike) answer from the store console, as the store. The
 * same shape as the Support inbox (src/lib/support/support.ts): one
 * conversation per player per store, the answering side under one name.
 *
 * Every read and write takes the asking account and checks it: a player
 * only ever reaches their own conversations, and staff only the store
 * they are a member of, checked against store_members before anything
 * is read.
 *
 * Until 20261225090000_store_inbox.sql has run the tables are not there;
 * every read then answers "nothing yet" and a write says it could not
 * be sent, so the store page and the console keep working.
 */

/** One line, as either side sees it. */
export type StoreLine = {
  id: string;
  createdAt: string;
  fromStore: boolean;
  body: string;
};

/** Who the player is talking to. */
export type StoreHeader = {
  storeId: string;
  name: string;
  logoUrl: string | null;
  verified: boolean;
};

/** One of the player's conversations with a store, for their Messages. */
export type StoreConversation = {
  storeId: string;
  storeName: string;
  logoUrl: string | null;
  verified: boolean;
  lastBody: string | null;
  lastMessageAt: string;
  /** The store's lines the player has not read. */
  unread: number;
};

export type InboxPlayer = {
  playerId: string;
  displayName: string;
  avatarUrl: string | null;
};

/** One conversation in the store's inbox. */
export type StoreInboxRow = {
  threadId: string;
  player: InboxPlayer;
  lastBody: string | null;
  lastMessageAt: string;
  /** The player's lines nobody at the store has read. */
  unread: number;
};

export type StoreInboxThread = {
  threadId: string;
  player: InboxPlayer;
  lines: StoreLine[];
};

export type WriteResult =
  | { ok: true; line: StoreLine }
  | { ok: false; reason: "empty" | "closed" | "unavailable" };

const clean = (body: string) => body.trim().slice(0, STORE_MESSAGE_MAX);

/**
 * The table is not there yet: Postgres says 42P01, PostgREST's schema
 * cache says PGRST205. Either reads as "nothing yet", quietly.
 */
function missingTable(error: { code?: string } | null | undefined): boolean {
  return error?.code === "42P01" || error?.code === "PGRST205";
}

function logUnlessMissing(what: string, error: { code?: string } | null | undefined) {
  if (error && !missingTable(error)) console.error(what, error);
}

/**
 * Whether a store takes messages: a published listing somebody has
 * claimed, and not a show vendor. An unclaimed listing has nobody to
 * answer (the same `claim_status` test the store page's "unclaimed"
 * uses), and a vendor has no console inbox.
 */
export function storeTakesMessages(row: {
  claim_status: string | null;
  listing_state: string | null;
  kind: string | null;
}): boolean {
  return (
    row.listing_state === "published" &&
    row.claim_status !== "unclaimed" &&
    row.kind !== "vendor"
  );
}

/**
 * The store as the conversation's header, and whether it takes
 * messages. Null for a store that does not exist or is not published.
 */
export async function messageableStore(
  ref: string,
): Promise<{ store: StoreHeader; canWrite: boolean } | null> {
  if (!isSupabaseConfigured()) return null;
  /* The uuid or the @handle (2026-12-25); the answer carries the uuid. */
  const storeId = await storeIdFor(ref);
  if (!storeId) return null;
  const { data, error } = await getSupabaseAdmin()
    .from("stores")
    .select("id, name, logo_image, verified_at, claim_status, listing_state, kind")
    .eq("id", storeId)
    .maybeSingle();
  if (error || !data || data.listing_state !== "published") return null;
  return {
    store: {
      storeId: data.id,
      name: data.name,
      logoUrl: avatarSrc(data.logo_image),
      verified: data.verified_at !== null,
    },
    canWrite: storeTakesMessages(data),
  };
}

/** The player's one conversation with this store, made on first use. */
async function threadFor(storeId: string, playerId: string) {
  const admin = getSupabaseAdmin();
  const { data, error: readError } = await admin
    .from("store_threads")
    .select("id")
    .eq("store_id", storeId)
    .eq("player_id", playerId)
    .maybeSingle();
  if (readError) {
    logUnlessMissing("Could not read the store conversation", readError);
    return null;
  }
  if (data) return data;
  const { data: made, error } = await admin
    .from("store_threads")
    .insert({ store_id: storeId, player_id: playerId })
    .select("id")
    .single();
  if (error) {
    /* Two taps at once: the other one made it. */
    const { data: raced } = await admin
      .from("store_threads")
      .select("id")
      .eq("store_id", storeId)
      .eq("player_id", playerId)
      .maybeSingle();
    return raced;
  }
  return made;
}

function lineOf(row: {
  id: string;
  created_at: string;
  from_store: boolean;
  body: string;
}): StoreLine {
  return {
    id: row.id,
    createdAt: row.created_at,
    fromStore: row.from_store,
    body: row.body,
  };
}

/** A player writes to a store, from its page or their conversation. */
export async function writeToStore(
  playerId: string,
  storeId: string,
  body: string,
): Promise<WriteResult> {
  const text = clean(body);
  if (!text) return { ok: false, reason: "empty" };
  const target = await messageableStore(storeId);
  if (!target) return { ok: false, reason: "unavailable" };
  if (!target.canWrite) return { ok: false, reason: "closed" };
  try {
    const thread = await threadFor(target.store.storeId, playerId);
    if (!thread) return { ok: false, reason: "unavailable" };
    const admin = getSupabaseAdmin();
    const { data: row, error } = await admin
      .from("store_messages")
      .insert({
        thread_id: thread.id,
        from_store: false,
        sender_user_id: null,
        body: text,
      })
      .select("id, created_at, from_store, body")
      .single();
    if (error || !row) {
      logUnlessMissing("Could not write to the store", error);
      return { ok: false, reason: "unavailable" };
    }
    await admin
      .from("store_threads")
      .update({ last_message_at: row.created_at })
      .eq("id", thread.id);
    return { ok: true, line: lineOf(row) };
  } catch (error) {
    console.error("Could not write to the store", error);
    return { ok: false, reason: "unavailable" };
  }
}

async function linesOf(threadId: string): Promise<StoreLine[]> {
  const { data, error } = await getSupabaseAdmin()
    .from("store_messages")
    .select("id, created_at, from_store, body")
    .eq("thread_id", threadId)
    .order("created_at", { ascending: true });
  logUnlessMissing("Could not read the store messages", error);
  return (data ?? []).map(lineOf);
}

/**
 * The player's conversation with one store, oldest first, marking the
 * store's lines read. Empty before the first line.
 */
export async function playerStoreThread(
  playerId: string,
  storeId: string,
): Promise<StoreLine[]> {
  if (!isSupabaseConfigured()) return [];
  const admin = getSupabaseAdmin();
  const { data: thread, error } = await admin
    .from("store_threads")
    .select("id")
    .eq("store_id", storeId)
    .eq("player_id", playerId)
    .maybeSingle();
  if (error || !thread) {
    logUnlessMissing("Could not read the store conversation", error);
    return [];
  }
  await admin
    .from("store_messages")
    .update({ read_at: new Date().toISOString() })
    .eq("thread_id", thread.id)
    .eq("from_store", true)
    .is("read_at", null);
  return linesOf(thread.id);
}

/** The player's conversations with stores, newest first. */
export async function myStoreConversations(
  playerId: string,
): Promise<StoreConversation[]> {
  if (!isSupabaseConfigured()) return [];
  const admin = getSupabaseAdmin();
  const { data: threads, error } = await admin
    .from("store_threads")
    .select("id, store_id, last_message_at")
    .eq("player_id", playerId)
    .order("last_message_at", { ascending: false })
    .limit(100);
  if (error || !threads?.length) {
    logUnlessMissing("Could not read the store conversations", error);
    return [];
  }
  const [{ data: lines }, { data: stores }] = await Promise.all([
    admin
      .from("store_messages")
      .select("thread_id, body, from_store, read_at, created_at")
      .in(
        "thread_id",
        threads.map((thread) => thread.id),
      )
      .order("created_at", { ascending: false }),
    admin
      .from("stores")
      .select("id, name, logo_image, verified_at")
      .in(
        "id",
        threads.map((thread) => thread.store_id),
      ),
  ]);
  const byId = new Map((stores ?? []).map((store) => [store.id, store]));
  return threads.flatMap((thread) => {
    const store = byId.get(thread.store_id);
    if (!store) return [];
    const mine = (lines ?? []).filter((line) => line.thread_id === thread.id);
    return [
      {
        storeId: store.id,
        storeName: store.name,
        logoUrl: avatarSrc(store.logo_image),
        verified: store.verified_at !== null,
        lastBody: mine[0]?.body ?? null,
        lastMessageAt: thread.last_message_at,
        unread: mine.filter((line) => line.from_store && !line.read_at).length,
      },
    ];
  });
}

/**
 * Whether this account answers for this store: any store_members row,
 * owner or organizer. Every staff-side read and write asks this first.
 */
export async function isStoreMember(userId: string, storeId: string): Promise<boolean> {
  if (!isSupabaseConfigured()) return false;
  const { data, error } = await getSupabaseAdmin()
    .from("store_members")
    .select("role")
    .eq("user_id", userId)
    .eq("store_id", storeId)
    .maybeSingle();
  if (error) {
    console.error("Could not read the store membership", error);
    return false;
  }
  return data?.role === "owner" || data?.role === "staff";
}

async function facesOf(playerIds: string[]): Promise<Map<string, InboxPlayer>> {
  if (playerIds.length === 0) return new Map();
  const { data } = await getSupabaseAdmin()
    .from("players")
    .select("id, display_name, avatar_url")
    .in("id", [...new Set(playerIds)]);
  return new Map(
    (data ?? []).map((person) => [
      person.id,
      {
        playerId: person.id,
        displayName: person.display_name,
        avatarUrl: avatarSrc(person.avatar_url ?? null),
      },
    ]),
  );
}

const nobody = (playerId: string): InboxPlayer => ({
  playerId,
  displayName: "A player",
  avatarUrl: null,
});

/**
 * The store's inbox, newest first. Null when the account is not one of
 * the store's members.
 */
export async function storeInbox(
  userId: string,
  storeId: string,
): Promise<StoreInboxRow[] | null> {
  if (!(await isStoreMember(userId, storeId))) return null;
  const admin = getSupabaseAdmin();
  const { data: threads, error } = await admin
    .from("store_threads")
    .select("id, player_id, last_message_at")
    .eq("store_id", storeId)
    .order("last_message_at", { ascending: false })
    .limit(100);
  if (error || !threads?.length) {
    logUnlessMissing("Could not read the store inbox", error);
    return [];
  }
  const [{ data: lines }, faces] = await Promise.all([
    admin
      .from("store_messages")
      .select("thread_id, body, from_store, read_at, created_at")
      .in(
        "thread_id",
        threads.map((thread) => thread.id),
      )
      .order("created_at", { ascending: false }),
    facesOf(threads.map((thread) => thread.player_id)),
  ]);
  return threads.map((thread) => {
    const mine = (lines ?? []).filter((line) => line.thread_id === thread.id);
    return {
      threadId: thread.id,
      player: faces.get(thread.player_id) ?? nobody(thread.player_id),
      lastBody: mine[0]?.body ?? null,
      lastMessageAt: thread.last_message_at,
      unread: mine.filter((line) => !line.from_store && !line.read_at).length,
    };
  });
}

/** This store's thread by id; null when it is another store's. */
async function storeThreadRow(storeId: string, threadId: string) {
  const { data, error } = await getSupabaseAdmin()
    .from("store_threads")
    .select("id, store_id, player_id")
    .eq("id", threadId)
    .eq("store_id", storeId)
    .maybeSingle();
  logUnlessMissing("Could not read the store conversation", error);
  return data ?? null;
}

/**
 * One conversation in the store's inbox, marking the player's lines
 * read. Null when the account is not a member, or the thread is not
 * this store's.
 */
export async function storeInboxThread(
  userId: string,
  storeId: string,
  threadId: string,
): Promise<StoreInboxThread | null> {
  if (!(await isStoreMember(userId, storeId))) return null;
  const thread = await storeThreadRow(storeId, threadId);
  if (!thread) return null;
  await getSupabaseAdmin()
    .from("store_messages")
    .update({ read_at: new Date().toISOString() })
    .eq("thread_id", thread.id)
    .eq("from_store", false)
    .is("read_at", null);
  const [lines, faces] = await Promise.all([
    linesOf(thread.id),
    facesOf([thread.player_id]),
  ]);
  return {
    threadId: thread.id,
    player: faces.get(thread.player_id) ?? nobody(thread.player_id),
    lines,
  };
}

/**
 * Staff answer as the store. The player is told by the store's name;
 * the staff account is kept on the line for the store's own records.
 */
export async function storeReply(
  userId: string,
  storeId: string,
  threadId: string,
  body: string,
): Promise<{ ok: boolean }> {
  if (!(await isStoreMember(userId, storeId))) return { ok: false };
  const text = clean(body);
  if (!text) return { ok: false };
  const thread = await storeThreadRow(storeId, threadId);
  if (!thread) return { ok: false };
  const admin = getSupabaseAdmin();
  const { data: row, error } = await admin
    .from("store_messages")
    .insert({
      thread_id: thread.id,
      from_store: true,
      sender_user_id: userId,
      body: text,
    })
    .select("id, created_at")
    .single();
  if (error || !row) {
    logUnlessMissing("Could not answer as the store", error);
    return { ok: false };
  }
  await admin
    .from("store_threads")
    .update({ last_message_at: row.created_at })
    .eq("id", thread.id);
  const { data: store } = await admin
    .from("stores")
    .select("name")
    .eq("id", storeId)
    .maybeSingle();
  await notifyStoreReply(
    thread.player_id,
    store?.name ?? "A store",
    text,
    storeId,
    row.id,
  );
  return { ok: true };
}

/** The player lines nobody at the store has read, for the console's tab. */
export async function storeInboxUnread(
  userId: string,
  storeId: string,
): Promise<number> {
  const rows = await storeInbox(userId, storeId);
  return (rows ?? []).reduce((sum, row) => sum + row.unread, 0);
}
