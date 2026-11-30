"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { getViewer } from "@/lib/auth/session";
import { accountIdentity } from "@/lib/players/account-identity";
import {
  setResolved,
  setSupportAccess,
  staffReply,
  writeIn,
} from "@/lib/support/support";
import { SUPPORT_MESSAGE_MAX, type SupportQueue } from "@/lib/support/support-copy";

/**
 * Talking to cardflare, the website's server half. A Server Action is a
 * public POST endpoint: the account comes from the cookie and every rule
 * is support.ts's, the same the app's routes apply.
 */

const bodySchema = z.string().trim().min(1).max(SUPPORT_MESSAGE_MAX);
const reasonSchema = z.enum([
  "suggestion",
  "bug",
  "trade",
  "person",
  "account",
  "other",
]);

async function me(): Promise<string | null> {
  const account = await accountIdentity(await getViewer());
  return account?.playerId ?? null;
}

/** Contact us, from the website. */
export async function contactAction(
  reason: string,
  body: string,
  context: Record<string, unknown> | null = null,
): Promise<{ ok: true; queue: SupportQueue } | { ok: false; message: string }> {
  const playerId = await me();
  if (!playerId) return { ok: false, message: "Sign in to message us." };
  const why = reasonSchema.safeParse(reason);
  const text = bodySchema.safeParse(body);
  if (!why.success || !text.success)
    return { ok: false, message: "Pick a reason and say what happened." };
  const result = await writeIn(playerId, {
    reason: why.data,
    body: text.data,
    context,
  });
  if (!result.ok)
    return { ok: false, message: "Could not send that. Try again in a moment." };
  revalidatePath("/support");
  return { ok: true, queue: result.queue };
}

/** A player answering in their own conversation. */
export async function playerReplyAction(
  queue: SupportQueue,
  body: string,
): Promise<{ ok: boolean }> {
  const playerId = await me();
  const text = bodySchema.safeParse(body);
  if (!playerId || !text.success) return { ok: false };
  const result = await writeIn(playerId, { queue, body: text.data });
  revalidatePath(`/support/${queue}`);
  return { ok: result.ok };
}

/** Staff answering as cardflare. */
export async function staffReplyAction(
  threadId: string,
  body: string,
): Promise<{ ok: boolean }> {
  const playerId = await me();
  const id = z.guid().safeParse(threadId);
  const text = bodySchema.safeParse(body);
  if (!playerId || !id.success || !text.success) return { ok: false };
  const result = await staffReply(playerId, id.data, text.data);
  revalidatePath(`/support/t/${id.data}`);
  return result;
}

/** Staff resolving a conversation, or opening it again. */
export async function resolveAction(
  threadId: string,
  resolved: boolean,
): Promise<{ ok: boolean }> {
  const playerId = await me();
  const id = z.guid().safeParse(threadId);
  if (!playerId || !id.success) return { ok: false };
  const result = await setResolved(playerId, id.data, resolved);
  revalidatePath(`/support/t/${id.data}`);
  revalidatePath("/local");
  return result;
}

/** Admin: the Support access checkbox on a player's admin page. */
export async function supportAccessAction(
  playerId: string,
  on: boolean,
): Promise<{ ok: boolean }> {
  if ((await getViewer()).kind !== "admin") return { ok: false };
  const id = z.guid().safeParse(playerId);
  if (!id.success) return { ok: false };
  const result = await setSupportAccess(id.data, on);
  revalidatePath(`/admin/players/${id.data}`);
  return result;
}
