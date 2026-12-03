"use server";

import { getViewer } from "@/lib/auth/session";
import { accountIdentity } from "./account-identity";
import { markWelcomeNoteSeen } from "./welcome-notes";

/**
 * The website's door for closing a welcome note (welcome-notes.ts): the
 * shop's popup or the Feed's founder note. The app's is
 * POST /api/v1/welcome. A public POST, so the note is re-checked.
 */
export async function markWelcomeNoteSeenAction(note: unknown): Promise<void> {
  if (note !== "shop" && note !== "founder-note") return;
  const account = await accountIdentity(await getViewer());
  if (account) await markWelcomeNoteSeen(account.playerId, note);
}
