import "server-only";

import { generateSetupLink } from "@/lib/auth/invite-link";
import { ensureAuthUser } from "@/lib/auth/provision";
import { sendEmail } from "@/lib/email/client";
import { storeClaimApprovedEmail } from "@/lib/email/store-claim";
import { siteUrl } from "@/lib/site";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase/admin";
import type { StoreClaimInsert, StoreClaimState } from "@/lib/supabase/types";
import type { ClaimFields } from "@/lib/stores/claim-schema";

/** Postgres "undefined column": the store signup migration has not run yet. */
const UNDEFINED_COLUMN = "42703";
const UNIQUE_VIOLATION = "23505";

/**
 * Requests to own a listing, and the queue an admin works through.
 *
 * Approving a claim hands somebody control of a real business's public
 * profile, so it is a human reading an address and saying yes, with ONE
 * exception (2026-12-25, the store signup pass): a claimant whose
 * PROVEN address is at the shop's own website domain is approved at
 * once (`domainMatchApproves`, `emailIsProven` in store-start-rules.ts).
 * Nothing a claimant can type changes a store record by itself.
 */
export interface StoreClaim {
  claimId: string;
  storeId: string;
  storeName: string;
  createdAt: string;
  claimantName: string;
  claimantEmail: string;
  claimantRole: string | null;
  businessEmail: string | null;
  notes: string | null;
  state: StoreClaimState;
  reviewedAt: string | null;
  reviewNote: string | null;
  /**
   * The claimant's address is at the same domain as the shop's website.
   *
   * Not proof and never treated as any - anybody can buy a domain, and
   * plenty of real owners use gmail. It is a hint, computed here so
   * every admin sees the same one rather than each of them squinting at
   * two strings in a list.
   */
  domainMatchesWebsite: boolean;
  /** The account that made the claim, when it was made signed in. */
  claimantUserId: string | null;
  /** That account's own address, for the admin reading the queue. */
  claimantAccountEmail: string | null;
  /** Approved by a proven address at the shop's own domain, not by a person. */
  autoApproved: boolean;
}

export type ClaimDecision = "approved" | "rejected" | "more-info";

/**
 * Record a claim.
 *
 * Returns the id rather than the row: the claimant is told "we have it,
 * we will be in touch", and there is nothing else about the request
 * that is theirs to see.
 *
 * A store that is not published cannot be claimed. Otherwise a draft
 * nobody approved could be claimed by whoever guessed its id, and the
 * rule that nothing goes public without an admin would have a hole in
 * it shaped exactly like this form.
 */
export interface SubmittedClaim {
  ok: boolean;
  claimId?: string;
  error?: string;
  /** The shop's name and website, for the domain check that may follow. */
  storeName?: string;
  website?: string | null;
}

export async function submitClaim(
  storeId: string,
  fields: ClaimFields,
  /** The signed-in account making the claim (/stores/start), if any. */
  claimantUserId: string | null = null,
): Promise<SubmittedClaim> {
  if (!isSupabaseConfigured()) {
    return { ok: false, error: "cardflare is not connected to its database." };
  }

  const admin = getSupabaseAdmin();

  const { data: store } = await admin
    .from("stores")
    .select("id, name, website, listing_state, claim_status")
    .eq("id", storeId)
    .maybeSingle();

  if (!store || store.listing_state !== "published") {
    return { ok: false, error: "That store is not listed." };
  }

  if (store.claim_status === "claimed") {
    /* Said plainly rather than silently accepted. Somebody looking at a
       claimed shop and filling this in has misunderstood something, and
       a cheerful "thanks, we will be in touch" would leave them waiting
       for a reply that is never coming. */
    return { ok: false, error: "Someone already manages this store." };
  }

  /*
   * One open claim per address per store. Two different people at the
   * same shop both asking is real and both should reach the queue; the
   * same person asking four times is a queue an admin has to dedupe by
   * hand.
   */
  const { data: existing } = await admin
    .from("store_claims")
    .select("id")
    .eq("store_id", storeId)
    .eq("claimant_email", fields.claimantEmail)
    .eq("state", "pending")
    .limit(1);

  const found = { storeName: store.name, website: store.website };

  if (existing?.[0]) {
    return { ok: true, claimId: existing[0].id, ...found };
  }

  const row: StoreClaimInsert = {
    store_id: storeId,
    claimant_name: fields.claimantName,
    claimant_email: fields.claimantEmail,
    claimant_role: fields.claimantRole || null,
    business_email: fields.businessEmail || null,
    notes: fields.notes || null,
  };

  let { data, error } = await admin
    .from("store_claims")
    .insert(claimantUserId ? { ...row, claimant_user_id: claimantUserId } : row)
    .select("id")
    .maybeSingle();

  /* Before the store signup migration: the claim still reaches the
     queue, just without its account. */
  if (error?.code === UNDEFINED_COLUMN && claimantUserId) {
    ({ data, error } = await admin
      .from("store_claims")
      .insert(row)
      .select("id")
      .maybeSingle());
  }

  if (error || !data) {
    return { ok: false, error: "Could not send that. Try again?" };
  }

  return { ok: true, claimId: data.id, ...found };
}

/** The queue, newest first within a state. */
export async function listClaims(state?: StoreClaimState): Promise<StoreClaim[]> {
  if (!isSupabaseConfigured()) return [];

  const BASE =
    "id, store_id, created_at, claimant_name, claimant_email, claimant_role, business_email, notes, state, reviewed_at, review_note";

  const read = (columns: string) => {
    let query = getSupabaseAdmin()
      .from("store_claims")
      .select(columns)
      .order("created_at", { ascending: false })
      .limit(200);
    if (state) query = query.eq("state", state);
    return query;
  };

  type Row = {
    id: string;
    store_id: string;
    created_at: string;
    claimant_name: string;
    claimant_email: string;
    claimant_role: string | null;
    business_email: string | null;
    notes: string | null;
    state: StoreClaimState;
    reviewed_at: string | null;
    review_note: string | null;
    claimant_user_id?: string | null;
    auto_approved?: boolean;
  };

  let result = await read(`${BASE}, claimant_user_id, auto_approved`);
  /* Before the store signup migration, the queue as it was. */
  if (result.error?.code === UNDEFINED_COLUMN) result = await read(BASE);

  const data = (result.data ?? []) as unknown as Row[];
  if (data.length === 0) return [];

  /* The shop's name and website in one query rather than one per row -
     a queue of forty claims must not be forty round trips. */
  const storeIds = [...new Set(data.map((row) => row.store_id))];
  const { data: stores } = await getSupabaseAdmin()
    .from("stores")
    .select("id, name, website")
    .in("id", storeIds);

  const byId = new Map((stores ?? []).map((s) => [s.id, s]));

  /* Each linked account's address, once per account. */
  const userIds = [
    ...new Set(data.map((row) => row.claimant_user_id).filter(Boolean)),
  ] as string[];
  const accounts = new Map<string, string | null>(
    await Promise.all(
      userIds.map(async (id) => {
        const { data: found } = await getSupabaseAdmin().auth.admin.getUserById(id);
        return [id, found?.user?.email ?? null] as const;
      }),
    ),
  );

  return data.map((row) => {
    const store = byId.get(row.store_id);

    return {
      claimId: row.id,
      storeId: row.store_id,
      storeName: store?.name ?? "Unknown store",
      createdAt: row.created_at,
      claimantName: row.claimant_name,
      claimantEmail: row.claimant_email,
      claimantRole: row.claimant_role,
      businessEmail: row.business_email,
      notes: row.notes,
      state: row.state,
      reviewedAt: row.reviewed_at,
      reviewNote: row.review_note,
      domainMatchesWebsite: sameDomain(
        row.business_email ?? row.claimant_email,
        store?.website ?? null,
      ),
      claimantUserId: row.claimant_user_id ?? null,
      claimantAccountEmail: row.claimant_user_id
        ? (accounts.get(row.claimant_user_id) ?? null)
        : null,
      autoApproved: row.auto_approved ?? false,
    };
  });
}

/**
 * Does this address live at the shop's own domain?
 *
 * A hint for a human, never a decision. Compared without `www.` and
 * without case, because those differences mean nothing to anybody.
 */
export function sameDomain(email: string, website: string | null): boolean {
  if (!website) return false;

  const at = email.lastIndexOf("@");
  if (at < 0) return false;

  const inbox = email
    .slice(at + 1)
    .toLowerCase()
    .replace(/^www\./, "");
  if (!inbox) return false;

  /* The stored website may or may not carry a scheme, so parse what is
     there rather than assuming a shape a spreadsheet import obeyed. */
  const host = website
    .toLowerCase()
    .replace(/^[a-z][a-z0-9+.-]*:\/\//, "")
    .split("/")[0]
    .split(":")[0]
    .replace(/^www\./, "");

  return host === inbox;
}

/**
 * An admin's answer.
 *
 * Approving goes through `approveClaim`, the same path a domain match
 * takes on its own. Rejecting and asking for more only write the review;
 * the claimant sees "more info requested" with the note in their console.
 *
 * It does NOT verify and it does NOT change tier. cardflare Verified is
 * a separate decision about whether we confirmed who they are, and
 * Ultra is a commercial tier. Somebody who claims a listing has neither
 * until an admin says so, which is why they are three controls.
 */
export async function decideClaim(
  claimId: string,
  decision: ClaimDecision,
  reviewerId: string,
  reviewNote: string,
): Promise<{ ok: boolean; error?: string }> {
  if (!isSupabaseConfigured()) {
    return { ok: false, error: "cardflare is not connected to its database." };
  }

  if (decision === "approved") {
    return approveClaim(claimId, { reviewerId, reviewNote });
  }

  const admin = getSupabaseAdmin();

  const { data: claim } = await admin
    .from("store_claims")
    .select("id")
    .eq("id", claimId)
    .maybeSingle();

  if (!claim) return { ok: false, error: "That claim no longer exists." };

  const { error } = await admin
    .from("store_claims")
    .update({
      state: decision,
      reviewed_at: new Date().toISOString(),
      reviewed_by: reviewerId,
      review_note: reviewNote || null,
    })
    .eq("id", claimId);

  if (error) return { ok: false, error: "Could not save that decision." };

  return { ok: true };
}

export interface ApprovedClaim {
  ok: boolean;
  error?: string;
  storeId?: string;
  /** "member": the claimant's account owns the store now. "invited": an
      invitation waits for their address (they had no account on the claim). */
  handover?: "member" | "invited";
  email?: "sent" | "skipped" | "failed";
}

/**
 * Hand a shop to the person who claimed it. One path for an admin's
 * "Approve" and for a domain match approving itself, so the two cannot
 * drift:
 *
 *   1. The listing becomes claimed and the claimant's address its
 *      contact. A claim approved without a contact address is a shop
 *      nobody can reach, which is the state this exists to end.
 *   2. The claimant becomes the OWNER: a `store_members` row for the
 *      account that claimed, or, for an anonymous claim (an older app
 *      build), a `store_invites` row for their address, which the
 *      ordinary sign-in binding (`claimPendingInvite`) and the admin's
 *      "resend setup link" both already understand.
 *   3. The claim is marked approved (and whether a person did it).
 *   4. "You're in." goes to the claimant with a button into setup: the
 *      wizard itself for an account, a one-click setup link otherwise.
 *
 * The claim is NOT marked approved if the store did not change: a queue
 * that says "approved" over a listing still marked unclaimed is worse
 * than one that says "try again".
 */
export async function approveClaim(
  claimId: string,
  options: { reviewerId: string | null; reviewNote?: string; autoApproved?: boolean },
): Promise<ApprovedClaim> {
  if (!isSupabaseConfigured()) {
    return { ok: false, error: "cardflare is not connected to its database." };
  }

  const admin = getSupabaseAdmin();

  type ClaimRow = {
    id: string;
    store_id: string;
    claimant_email: string;
    state: StoreClaimState;
    claimant_user_id?: string | null;
  };

  let read = await admin
    .from("store_claims")
    .select("id, store_id, claimant_email, state, claimant_user_id")
    .eq("id", claimId)
    .maybeSingle();
  if (read.error?.code === UNDEFINED_COLUMN) {
    read = (await admin
      .from("store_claims")
      .select("id, store_id, claimant_email, state")
      .eq("id", claimId)
      .maybeSingle()) as typeof read;
  }
  const claim = read.data as ClaimRow | null;

  if (!claim) return { ok: false, error: "That claim no longer exists." };

  const email = claim.claimant_email.trim().toLowerCase();
  const userId = claim.claimant_user_id ?? null;

  const { data: store } = await admin
    .from("stores")
    .select("id, name")
    .eq("id", claim.store_id)
    .maybeSingle();
  if (!store) return { ok: false, error: "That store no longer exists." };

  const { error: storeError } = await admin
    .from("stores")
    .update({ claim_status: "claimed", contact_email: email, status: "active" })
    .eq("id", claim.store_id);

  if (storeError) {
    return { ok: false, error: "Could not hand over the listing. Try again?" };
  }

  let handover: "member" | "invited";

  if (userId) {
    const { error: memberError } = await admin
      .from("store_members")
      .upsert(
        { store_id: claim.store_id, user_id: userId, role: "owner" },
        { onConflict: "store_id,user_id" },
      );
    if (memberError) {
      console.error("Could not make the claimant an owner", memberError.message);
      return { ok: false, error: "Could not hand over the listing. Try again?" };
    }
    handover = "member";
  } else {
    /* The account first, so the setup link has somebody to sign in. */
    await ensureAuthUser(email);
    const { error: inviteError } = await admin.from("store_invites").insert({
      store_id: claim.store_id,
      email,
      invited_by: options.reviewerId,
    });
    if (inviteError && inviteError.code !== UNIQUE_VIOLATION) {
      console.error("Could not invite the claimant", inviteError.message);
      return { ok: false, error: "Could not hand over the listing. Try again?" };
    }
    if (inviteError) {
      /* One live invitation per address: this one already has an open
         invitation to another store, which binds first. The admin can
         link the second by hand. */
      console.error("The claimant already has an open invitation elsewhere");
    }
    handover = "invited";
  }

  const review = {
    state: "approved" as const,
    reviewed_at: new Date().toISOString(),
    reviewed_by: options.reviewerId,
    review_note: options.reviewNote || null,
  };
  let { error: claimError } = await admin
    .from("store_claims")
    .update({ ...review, auto_approved: options.autoApproved ?? false })
    .eq("id", claimId);
  if (claimError?.code === UNDEFINED_COLUMN) {
    ({ error: claimError } = await admin
      .from("store_claims")
      .update(review)
      .eq("id", claimId));
  }
  if (claimError) return { ok: false, error: "Could not save that decision." };

  const origin = siteUrl();
  const setup = `${origin}/store/setup?as=${claim.store_id}`;
  const oneTimeLink = handover === "invited" ? await generateSetupLink(email) : null;

  const sent = await sendEmail(
    storeClaimApprovedEmail(
      store.name,
      email,
      origin,
      oneTimeLink ?? setup,
      !!oneTimeLink,
    ),
  );
  if (sent.status === "failed") {
    console.error(`Claim approved email failed: ${sent.reason}`);
  }

  return {
    ok: true,
    storeId: claim.store_id,
    handover,
    email: sent.status,
  };
}

/** One of this account's claims, as its console and /stores/start show it. */
export interface AccountClaim {
  claimId: string;
  storeId: string;
  storeName: string;
  state: StoreClaimState;
  reviewNote: string | null;
  autoApproved: boolean;
  createdAt: string;
}

/**
 * The claims this account has made, newest first. Empty before the
 * store signup migration (42703), when no claim belongs to an account.
 */
export async function claimsForUser(userId: string): Promise<AccountClaim[]> {
  if (!isSupabaseConfigured()) return [];

  const admin = getSupabaseAdmin();
  const { data, error } = await admin
    .from("store_claims")
    .select("id, store_id, state, review_note, auto_approved, created_at")
    .eq("claimant_user_id", userId)
    .order("created_at", { ascending: false })
    .limit(20);

  if (error) {
    if (error.code !== UNDEFINED_COLUMN) {
      console.error("Could not read the account's claims", error.message);
    }
    return [];
  }
  if (!data || data.length === 0) return [];

  const { data: stores } = await admin
    .from("stores")
    .select("id, name")
    .in("id", [...new Set(data.map((row) => row.store_id))]);
  const names = new Map((stores ?? []).map((row) => [row.id, row.name]));

  return data.map((row) => ({
    claimId: row.id,
    storeId: row.store_id,
    storeName: names.get(row.store_id) ?? "Your shop",
    state: row.state,
    reviewNote: row.review_note,
    autoApproved: row.auto_approved ?? false,
    createdAt: row.created_at,
  }));
}

/** How many are waiting, for the console's heading. */
export async function pendingClaimCount(): Promise<number> {
  if (!isSupabaseConfigured()) return 0;

  const { count } = await getSupabaseAdmin()
    .from("store_claims")
    .select("id", { count: "exact", head: true })
    .eq("state", "pending");

  return count ?? 0;
}
