import "server-only";

import type { User } from "@supabase/supabase-js";

import { sendEmail } from "@/lib/email/client";
import { storeClaimCodeEmail } from "@/lib/email/store-claim";
import { siteUrl } from "@/lib/site";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { ClaimFields } from "./claim-schema";
import { approveClaim, submitClaim } from "./claims";
import {
  citiesMatch,
  domainMatchApproves,
  emailIsProven,
  namesLookAlike,
  searchWordFor,
} from "./store-start-rules";

/**
 * The server half of /stores/start (2026-12-25): one door for a shop
 * owner, claim or add. The rules are in store-start-rules.ts; the words
 * in store-start-copy.ts.
 */

export type ClaimOutcome =
  | { kind: "approved"; storeId: string }
  /** The address is at the shop's domain but not yet proven: a code went to it. */
  | { kind: "code-sent"; storeId: string; claimId: string }
  | { kind: "pending"; storeId: string; claimId: string }
  | { kind: "error"; message: string };

/**
 * A claim made signed in. The account's own address is the claimant's
 * (never one typed on the form), so the domain check is about an inbox
 * the account holds.
 *
 *   proven address at the shop's domain  -> approved now
 *   unproven address at the shop's domain -> a six-digit code is emailed;
 *                                          typing it approves
 *   anything else                         -> the admin queue
 */
export async function claimAsAccount(
  storeId: string,
  user: Pick<User, "id" | "email" | "identities">,
  fields: Omit<ClaimFields, "claimantEmail">,
): Promise<ClaimOutcome> {
  const email = user.email?.trim().toLowerCase();
  if (!email) {
    return { kind: "error", message: "Your account has no email address on it." };
  }

  const submitted = await submitClaim(
    storeId,
    { ...fields, claimantEmail: email },
    user.id,
  );
  if (!submitted.ok || !submitted.claimId) {
    return { kind: "error", message: submitted.error ?? "Could not send that." };
  }

  if (!domainMatchApproves(email, submitted.website ?? null)) {
    return { kind: "pending", storeId, claimId: submitted.claimId };
  }

  if (emailIsProven(user)) {
    const approved = await approveClaim(submitted.claimId, {
      reviewerId: null,
      autoApproved: true,
      reviewNote:
        "Approved on its own: a verified address at the shop's website domain.",
    });
    if (approved.ok) return { kind: "approved", storeId };
    return { kind: "pending", storeId, claimId: submitted.claimId };
  }

  const sent = await sendClaimCode(email, submitted.storeName ?? "your shop");
  return sent
    ? { kind: "code-sent", storeId, claimId: submitted.claimId }
    : { kind: "pending", storeId, claimId: submitted.claimId };
}

/**
 * Six digits that prove the inbox. Supabase's own one-time code (the
 * recovery OTP, the same kind the setup link redeems), so there is no
 * homegrown token to keep: ARCHITECTURE.md's position. Nothing is sent
 * by Supabase; the code goes in our own email.
 */
export async function sendClaimCode(
  email: string,
  storeName: string,
): Promise<boolean> {
  if (!isSupabaseConfigured()) return false;

  const { data, error } = await getSupabaseAdmin().auth.admin.generateLink({
    type: "recovery",
    email,
  });
  const code = data?.properties?.email_otp;
  if (error || !code) {
    console.error("Could not mint a claim code", error?.message);
    return false;
  }

  const sent = await sendEmail(storeClaimCodeEmail(storeName, email, siteUrl(), code));
  if (sent.status !== "sent") {
    console.error(
      "Claim code email did not go",
      sent.status === "failed" ? sent.reason : sent.status,
    );
    return false;
  }
  return true;
}

/**
 * The code typed back. Verified by Supabase for the signed-in account's
 * own address, then the claim approves itself, provided it is still
 * this account's, still waiting, and still at the shop's domain.
 */
export async function confirmClaimCode(
  claimId: string,
  user: Pick<User, "id" | "email">,
  code: string,
): Promise<{ ok: true; storeId: string } | { ok: false; message: string }> {
  const email = user.email?.trim().toLowerCase();
  if (!email || !isSupabaseConfigured()) {
    return { ok: false, message: "Something went wrong. Try again in a moment." };
  }

  const admin = getSupabaseAdmin();
  const { data: claim } = await admin
    .from("store_claims")
    .select("id, store_id, state, claimant_user_id, claimant_email")
    .eq("id", claimId)
    .maybeSingle();

  if (!claim || claim.claimant_user_id !== user.id || claim.state !== "pending") {
    return { ok: false, message: "That claim is not waiting on a code." };
  }

  const { data: store } = await admin
    .from("stores")
    .select("website, claim_status")
    .eq("id", claim.store_id)
    .maybeSingle();
  if (!store || store.claim_status === "claimed") {
    return { ok: false, message: "Someone already manages this store." };
  }
  if (!domainMatchApproves(email, store.website)) {
    return { ok: false, message: "That claim is not waiting on a code." };
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.verifyOtp({
    email,
    token: code,
    type: "recovery",
  });
  if (error || data.user?.id !== user.id) {
    return { ok: false, message: "That code is not right, or it has expired." };
  }

  const approved = await approveClaim(claimId, {
    reviewerId: null,
    autoApproved: true,
    reviewNote:
      "Approved on its own: an emailed code proved an address at the shop's website domain.",
  });
  if (!approved.ok) {
    return { ok: false, message: approved.error ?? "Could not hand it over." };
  }
  return { ok: true, storeId: claim.store_id };
}

export interface LikelyListing {
  storeId: string;
  handle: string;
  name: string;
  city: string | null;
  region: string | null;
  claimed: boolean;
}

/**
 * "Is this yours?" before a shop is added: published listings whose
 * name looks like this one, in the same town when a town was given.
 * Never blocks; the owner can always say "no, mine is different".
 */
export async function likelyListings(
  name: string,
  city: string | null,
): Promise<LikelyListing[]> {
  const word = searchWordFor(name);
  if (!word || !isSupabaseConfigured()) return [];

  const like = `%${word.replace(/[\\%_]/g, "\\$&")}%`;
  const admin = getSupabaseAdmin();

  let { data, error } = await admin
    .from("stores")
    .select("id, handle, name, city, region, claim_status")
    .eq("listing_state", "published")
    .ilike("name", like)
    .limit(40);

  if (error?.code === "42703") {
    const before = await admin
      .from("stores")
      .select("id, name, city, region, claim_status")
      .eq("listing_state", "published")
      .ilike("name", like)
      .limit(40);
    data = (before.data ?? []).map((row) => ({ ...row, handle: row.id }));
    error = before.error;
  }
  if (error) {
    console.error("Could not look for a duplicate listing", error.message);
    return [];
  }

  return (data ?? [])
    .filter((row) => namesLookAlike(row.name, name) && citiesMatch(row.city, city))
    .slice(0, 5)
    .map((row) => ({
      storeId: row.id,
      handle: row.handle,
      name: row.name,
      city: row.city,
      region: row.region,
      claimed: row.claim_status === "claimed",
    }));
}

/** Which of these listings already have an owner. */
export async function claimedAmong(storeIds: string[]): Promise<Set<string>> {
  if (storeIds.length === 0 || !isSupabaseConfigured()) return new Set();
  const { data } = await getSupabaseAdmin()
    .from("stores")
    .select("id, claim_status")
    .in("id", storeIds);
  return new Set(
    (data ?? []).filter((row) => row.claim_status === "claimed").map((row) => row.id),
  );
}
