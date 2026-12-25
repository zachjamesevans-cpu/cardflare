"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { getViewer } from "@/lib/auth/session";
import { accountIdentity } from "@/lib/players/account-identity";
import { storeReply, writeToStore } from "@/lib/stores/inbox";
import { COULD_NOT_SEND, STORE_MESSAGE_MAX } from "@/lib/stores/store-inbox-copy";

/**
 * The store inbox, the website's server half (2026-12-25). A Server
 * Action is a public POST endpoint: the account comes from the cookie
 * and every rule is inbox.ts's, the same the app's routes apply.
 */

const bodySchema = z.string().trim().min(1).max(STORE_MESSAGE_MAX);
const idSchema = z.guid();

type Sent = { ok: true } | { ok: false; message: string };

/** A player writing to a store, from /s/[storeId]/message. */
export async function sendToStoreAction(storeId: string, body: string): Promise<Sent> {
  const account = await accountIdentity(await getViewer());
  const id = idSchema.safeParse(storeId);
  const text = bodySchema.safeParse(body);
  if (!account || !id.success || !text.success)
    return { ok: false, message: COULD_NOT_SEND };
  const result = await writeToStore(account.playerId, id.data, text.data);
  revalidatePath(`/s/${id.data}/message`);
  return result.ok ? { ok: true } : { ok: false, message: COULD_NOT_SEND };
}

/** Store staff answering as the store, from /store/messages/[threadId]. */
export async function storeReplyAction(
  storeId: string,
  threadId: string,
  body: string,
): Promise<Sent> {
  const viewer = await getViewer();
  const store = idSchema.safeParse(storeId);
  const thread = idSchema.safeParse(threadId);
  const text = bodySchema.safeParse(body);
  if (viewer.kind === "anonymous" || !store.success || !thread.success || !text.success)
    return { ok: false, message: COULD_NOT_SEND };
  const result = await storeReply(viewer.user.id, store.data, thread.data, text.data);
  revalidatePath(`/store/messages/${thread.data}`);
  revalidatePath("/store/messages");
  return result.ok ? { ok: true } : { ok: false, message: COULD_NOT_SEND };
}
