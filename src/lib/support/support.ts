import "server-only";

import { notifySupportNew, notifySupportReply } from "@/lib/notifications/notify";
import { avatarSrc } from "@/lib/players/profile-image";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase/admin";

import {
  QUEUE_NAME,
  queueFor,
  SUPPORT_MESSAGE_MAX,
  type SupportQueue,
} from "./support-copy";

/**
 * Talking to cardflare, server side (2026-11-29). A player has at most
 * one conversation per queue (support_threads, one per player and
 * queue); writing again reopens a resolved one. Accounts with
 * support_access read both queues and answer as the queue's name,
 * "CardFlare Support" or "CardFlare Team"; the player never learns who.
 * Every read and write here takes the asking account and checks it.
 */

export interface SupportLine {
  id: string;
  createdAt: string;
  fromStaff: boolean;
  /** The name the reader sees: the queue's to a player, the staff
      member's own to staff. */
  author: string;
  body: string;
  reason: string | null;
  /** A bug report's details, shown to staff only. */
  context: Record<string, unknown> | null;
}

export interface SupportConversation {
  threadId: string;
  queue: SupportQueue;
  /** "CardFlare Support" / "CardFlare Team". */
  name: string;
  status: "open" | "resolved";
  lastMessageAt: string;
  lastBody: string | null;
  /** Unread by the asker: staff lines to a player, player lines to staff. */
  unread: number;
}

export interface QueueRow extends SupportConversation {
  player: { playerId: string; displayName: string; avatarUrl: string | null };
}

export interface SupportThreadView {
  conversation: SupportConversation;
  /** Staff only: who wrote in. */
  player: QueueRow["player"] | null;
  lines: SupportLine[];
}

const clean = (body: string) => body.trim().slice(0, SUPPORT_MESSAGE_MAX);

export async function hasSupportAccess(playerId: string): Promise<boolean> {
  if (!isSupabaseConfigured()) return false;
  const { data, error } = await getSupabaseAdmin()
    .from("players")
    .select("support_access")
    .eq("id", playerId)
    .maybeSingle();
  if (error) {
    /* 42703: before the migration, nobody has access. */
    if (error.code !== "42703") console.error("Could not read support access", error);
    return false;
  }
  return data?.support_access === true;
}

/** Everyone who answers, for the "somebody wrote in" push. */
async function staffIds(): Promise<string[]> {
  const { data } = await getSupabaseAdmin()
    .from("players")
    .select("id")
    .eq("support_access", true);
  return (data ?? []).map((row) => row.id);
}

async function threadFor(playerId: string, queue: SupportQueue) {
  const admin = getSupabaseAdmin();
  const { data } = await admin
    .from("support_threads")
    .select("*")
    .eq("player_id", playerId)
    .eq("queue", queue)
    .maybeSingle();
  if (data) return data;
  const { data: made, error } = await admin
    .from("support_threads")
    .insert({ player_id: playerId, queue })
    .select("*")
    .single();
  if (error) {
    /* Two taps at once: the other one made it. */
    const { data: raced } = await admin
      .from("support_threads")
      .select("*")
      .eq("player_id", playerId)
      .eq("queue", queue)
      .maybeSingle();
    return raced;
  }
  return made;
}

/**
 * A player writes in: from Contact us (with a reason, and a bug report's
 * details) or by answering in their conversation (no reason). Opens the
 * conversation again if it was resolved, and tells everyone who answers.
 */
export async function writeIn(
  playerId: string,
  input: {
    body: string;
    reason?: string | null;
    queue?: SupportQueue;
    context?: Record<string, unknown> | null;
  },
): Promise<{ ok: true; threadId: string; queue: SupportQueue } | { ok: false }> {
  if (!isSupabaseConfigured()) return { ok: false };
  const body = clean(input.body);
  if (!body) return { ok: false };
  const queue = input.queue ?? queueFor(input.reason ?? "other");
  try {
    const thread = await threadFor(playerId, queue);
    if (!thread) return { ok: false };
    const admin = getSupabaseAdmin();
    const now = new Date().toISOString();
    const { error } = await admin.from("support_messages").insert({
      thread_id: thread.id,
      from_staff: false,
      sender_player_id: playerId,
      body,
      reason: input.reason ?? null,
      context: input.context ?? null,
    });
    if (error) {
      console.error("Could not write in", error);
      return { ok: false };
    }
    await admin
      .from("support_threads")
      .update({
        status: "open",
        last_message_at: now,
        resolved_at: null,
        resolved_by: null,
      })
      .eq("id", thread.id);

    const { data: player } = await admin
      .from("players")
      .select("display_name")
      .eq("id", playerId)
      .maybeSingle();
    const staff = (await staffIds()).filter((id) => id !== playerId);
    await notifySupportNew(
      staff,
      queue,
      player?.display_name ?? "A player",
      body,
      thread.id,
    );
    return { ok: true, threadId: thread.id, queue };
  } catch (error) {
    console.error("Could not write in", error);
    return { ok: false };
  }
}

function conversationOf(
  thread: {
    id: string;
    queue: SupportQueue;
    status: "open" | "resolved";
    last_message_at: string;
  },
  lastBody: string | null,
  unread: number,
): SupportConversation {
  return {
    threadId: thread.id,
    queue: thread.queue,
    name: QUEUE_NAME[thread.queue],
    status: thread.status,
    lastMessageAt: thread.last_message_at,
    lastBody,
    unread,
  };
}

/** The player's own conversations with cardflare, for their Messages. */
export async function myConversations(
  playerId: string,
): Promise<SupportConversation[]> {
  if (!isSupabaseConfigured()) return [];
  const admin = getSupabaseAdmin();
  const { data: threads, error } = await admin
    .from("support_threads")
    .select("id, queue, status, last_message_at")
    .eq("player_id", playerId)
    .order("last_message_at", { ascending: false });
  if (error || !threads?.length) return [];
  const { data: lines } = await admin
    .from("support_messages")
    .select("thread_id, body, from_staff, read_at, created_at")
    .in(
      "thread_id",
      threads.map((thread) => thread.id),
    )
    .order("created_at", { ascending: false });
  return threads.map((thread) => {
    const mine = (lines ?? []).filter((line) => line.thread_id === thread.id);
    return conversationOf(
      thread,
      mine[0]?.body ?? null,
      mine.filter((line) => line.from_staff && !line.read_at).length,
    );
  });
}

async function linesOf(threadId: string, forStaff: boolean): Promise<SupportLine[]> {
  const admin = getSupabaseAdmin();
  const { data: thread } = await admin
    .from("support_threads")
    .select("queue")
    .eq("id", threadId)
    .maybeSingle();
  const { data } = await admin
    .from("support_messages")
    .select("id, created_at, from_staff, sender_player_id, body, reason, context")
    .eq("thread_id", threadId)
    .order("created_at", { ascending: true });
  const rows = data ?? [];
  const staffNames = new Map<string, string>();
  if (forStaff) {
    const ids = [
      ...new Set(
        rows.flatMap((row) =>
          row.from_staff && row.sender_player_id ? [row.sender_player_id] : [],
        ),
      ),
    ];
    if (ids.length > 0) {
      const { data: people } = await admin
        .from("players")
        .select("id, display_name")
        .in("id", ids);
      for (const person of people ?? []) staffNames.set(person.id, person.display_name);
    }
  }
  const queueName = QUEUE_NAME[(thread?.queue as SupportQueue) ?? "support"];
  return rows.map((row) => ({
    id: row.id,
    createdAt: row.created_at,
    fromStaff: row.from_staff,
    author: row.from_staff
      ? forStaff
        ? `${queueName} · ${staffNames.get(row.sender_player_id ?? "") ?? "staff"}`
        : queueName
      : "You",
    body: row.body,
    reason: row.reason,
    context: forStaff ? row.context : null,
  }));
}

/** A player's conversation in one queue, marking cardflare's lines read. */
export async function playerThread(
  playerId: string,
  queue: SupportQueue,
): Promise<SupportThreadView | null> {
  if (!isSupabaseConfigured()) return null;
  const admin = getSupabaseAdmin();
  const { data: thread } = await admin
    .from("support_threads")
    .select("id, queue, status, last_message_at")
    .eq("player_id", playerId)
    .eq("queue", queue)
    .maybeSingle();
  if (!thread) return null;
  await admin
    .from("support_messages")
    .update({ read_at: new Date().toISOString() })
    .eq("thread_id", thread.id)
    .eq("from_staff", true)
    .is("read_at", null);
  const lines = await linesOf(thread.id, false);
  return {
    conversation: conversationOf(thread, lines.at(-1)?.body ?? null, 0),
    player: null,
    lines,
  };
}

/** A queue, for staff: open first by default, newest first. */
export async function staffQueue(
  staffId: string,
  queue: SupportQueue,
  status: "open" | "resolved",
): Promise<QueueRow[] | null> {
  if (!(await hasSupportAccess(staffId))) return null;
  const admin = getSupabaseAdmin();
  const { data: threads } = await admin
    .from("support_threads")
    .select("id, queue, status, last_message_at, player_id")
    .eq("queue", queue)
    .eq("status", status)
    .order("last_message_at", { ascending: false })
    .limit(100);
  if (!threads?.length) return [];
  const ids = threads.map((thread) => thread.id);
  const [{ data: lines }, { data: people }] = await Promise.all([
    admin
      .from("support_messages")
      .select("thread_id, body, from_staff, read_at, created_at")
      .in("thread_id", ids)
      .order("created_at", { ascending: false }),
    admin
      .from("players")
      .select("id, display_name, avatar_url")
      .in(
        "id",
        threads.map((thread) => thread.player_id),
      ),
  ]);
  const face = new Map((people ?? []).map((person) => [person.id, person]));
  return threads.map((thread) => {
    const mine = (lines ?? []).filter((line) => line.thread_id === thread.id);
    const person = face.get(thread.player_id);
    return {
      ...conversationOf(
        thread,
        mine[0]?.body ?? null,
        mine.filter((line) => !line.from_staff && !line.read_at).length,
      ),
      player: {
        playerId: thread.player_id,
        displayName: person?.display_name ?? "A player",
        avatarUrl: avatarSrc(person?.avatar_url ?? null),
      },
    };
  });
}

/** One conversation, for staff, marking the player's lines read. */
export async function staffThread(
  staffId: string,
  threadId: string,
): Promise<SupportThreadView | null> {
  if (!(await hasSupportAccess(staffId))) return null;
  const admin = getSupabaseAdmin();
  const { data: thread } = await admin
    .from("support_threads")
    .select("id, queue, status, last_message_at, player_id")
    .eq("id", threadId)
    .maybeSingle();
  if (!thread) return null;
  await admin
    .from("support_messages")
    .update({ read_at: new Date().toISOString() })
    .eq("thread_id", thread.id)
    .eq("from_staff", false)
    .is("read_at", null);
  const [lines, { data: person }] = await Promise.all([
    linesOf(thread.id, true),
    admin
      .from("players")
      .select("display_name, avatar_url")
      .eq("id", thread.player_id)
      .maybeSingle(),
  ]);
  return {
    conversation: conversationOf(thread, lines.at(-1)?.body ?? null, 0),
    player: {
      playerId: thread.player_id,
      displayName: person?.display_name ?? "A player",
      avatarUrl: avatarSrc(person?.avatar_url ?? null),
    },
    lines,
  };
}

/** Staff answer as cardflare; the player is told by the queue's name. */
export async function staffReply(
  staffId: string,
  threadId: string,
  body: string,
): Promise<{ ok: boolean }> {
  if (!(await hasSupportAccess(staffId))) return { ok: false };
  const text = clean(body);
  if (!text) return { ok: false };
  const admin = getSupabaseAdmin();
  const { data: thread } = await admin
    .from("support_threads")
    .select("id, queue, player_id")
    .eq("id", threadId)
    .maybeSingle();
  if (!thread) return { ok: false };
  const { error } = await admin.from("support_messages").insert({
    thread_id: thread.id,
    from_staff: true,
    sender_player_id: staffId,
    body: text,
  });
  if (error) {
    console.error("Could not answer", error);
    return { ok: false };
  }
  await admin
    .from("support_threads")
    .update({ last_message_at: new Date().toISOString() })
    .eq("id", thread.id);
  await notifySupportReply(thread.player_id, thread.queue as SupportQueue, text);
  return { ok: true };
}

/** Resolve a conversation, or open it again. */
export async function setResolved(
  staffId: string,
  threadId: string,
  resolved: boolean,
): Promise<{ ok: boolean }> {
  if (!(await hasSupportAccess(staffId))) return { ok: false };
  const { error } = await getSupabaseAdmin()
    .from("support_threads")
    .update(
      resolved
        ? {
            status: "resolved",
            resolved_at: new Date().toISOString(),
            resolved_by: staffId,
          }
        : { status: "open", resolved_at: null, resolved_by: null },
    )
    .eq("id", threadId);
  return { ok: !error };
}

/** Admin: give or take support access. The caller has checked the admin. */
export async function setSupportAccess(
  playerId: string,
  on: boolean,
): Promise<{ ok: boolean }> {
  if (!isSupabaseConfigured()) return { ok: false };
  const { error } = await getSupabaseAdmin()
    .from("players")
    .update({ support_access: on })
    .eq("id", playerId);
  if (error) console.error("Could not set support access", error);
  return { ok: !error };
}

/** Unread across the player's conversations and, for staff, both queues. */
export async function supportUnread(playerId: string): Promise<{
  mine: number;
  support: number;
  suggestions: number;
}> {
  const mine = (await myConversations(playerId)).reduce(
    (sum, row) => sum + row.unread,
    0,
  );
  if (!(await hasSupportAccess(playerId))) return { mine, support: 0, suggestions: 0 };
  const [support, suggestions] = await Promise.all([
    staffQueue(playerId, "support", "open"),
    staffQueue(playerId, "suggestions", "open"),
  ]);
  const sum = (rows: QueueRow[] | null) =>
    (rows ?? []).reduce((total, row) => total + row.unread, 0);
  return { mine, support: sum(support), suggestions: sum(suggestions) };
}

/** Admin list: which of these players have support access. */
export async function supportAccessFor(playerIds: string[]): Promise<Set<string>> {
  if (!isSupabaseConfigured() || playerIds.length === 0) return new Set();
  const { data, error } = await getSupabaseAdmin()
    .from("players")
    .select("id")
    .in("id", playerIds)
    .eq("support_access", true);
  if (error) {
    if (error.code !== "42703") console.error("Could not read support access", error);
    return new Set();
  }
  return new Set((data ?? []).map((row) => row.id));
}
