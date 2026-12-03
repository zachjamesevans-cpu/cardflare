"use server";

import { revalidatePath } from "next/cache";

import { getViewer } from "@/lib/auth/session";
import { checkRateLimit } from "@/lib/rate-limit";
import { accountIdentity } from "./account-identity";
import { inviterRefusalLine, inviteHandle, REFERRALS_PATH } from "./referral-rules";
import { addInviter, markReferralPopupSeen } from "./referrals";

/**
 * The website's doors for referrals (referrals.ts). The app's are
 * /api/v1/referrals. Public POST endpoints, so every rule is checked
 * again on the server whatever the page showed.
 */

export type AddInviterResult =
  { ok: true; name: string } | { ok: false; message: string };

/** "Add <name> as my inviter", from Settings or from an invite link. */
export async function addInviterAction(handle: unknown): Promise<AddInviterResult> {
  const account = await accountIdentity(await getViewer());
  if (!account) return { ok: false, message: "Sign in first." };
  const rate = checkRateLimit(`add-inviter:${account.playerId}`, 10, 10 * 60 * 1000);
  if (!rate.allowed) {
    return { ok: false, message: "That is a lot of tries. Wait a few minutes." };
  }
  const typed = typeof handle === "string" ? handle : "";
  const outcome = await addInviter(account.playerId, typed, "later");
  if (!outcome.ok) {
    return {
      ok: false,
      message:
        outcome.refusal === "failed"
          ? "Something went wrong. Try again in a moment."
          : inviterRefusalLine(outcome.refusal, inviteHandle(typed) ?? undefined),
    };
  }
  revalidatePath(REFERRALS_PATH);
  return { ok: true, name: outcome.inviter.displayName };
}

/** The Feed's "Know other collectors?" card, closed for good. */
export async function markReferralPopupSeenAction(): Promise<void> {
  const account = await accountIdentity(await getViewer());
  if (account) await markReferralPopupSeen(account.playerId);
}
