"use server";

import { redirect } from "next/navigation";

import { LIMITS } from "@/lib/api/throttle";
import { claimPendingInvite, getViewer } from "@/lib/auth/session";
import { text } from "@/lib/form-value";
import { checkRateLimit } from "@/lib/rate-limit";
import { clientKey } from "@/lib/request-context";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { CLAIM_NOTES_LIMIT } from "./claim-schema";
import { searchStores } from "./search";
import { createStoreForUser, isAlreadyRegistered } from "./self-serve";
import {
  claimAsAccount,
  claimedAmong,
  confirmClaimCode,
  likelyListings,
} from "./store-start";
import {
  addShopSchema,
  flowNext,
  startPathFor,
  storeAccountSchema,
  type AddShopState,
  type ClaimCodeState,
  type ClaimShopState,
  type ShopResult,
  type StoreAccountState,
} from "./store-start-schema";

/**
 * The actions behind /stores/start (2026-12-25). Every one is a public
 * POST endpoint, so each checks who is asking and re-validates what was
 * sent; the page's own manners are a convenience only.
 */

const GENERIC = "Something went wrong. Please try again in a moment.";
const HOUR = 60 * 60 * 1000;

/** Step 1: find the shop. Published listings, with whether each is claimed. */
export async function searchShopsAction(query: string): Promise<ShopResult[]> {
  if (typeof query !== "string" || query.length > 80) return [];

  const rate = checkRateLimit(
    `store-start-search:${await clientKey()}`,
    LIMITS.search.limit,
    LIMITS.search.windowMs,
  );
  if (!rate.allowed) return [];

  try {
    const found = await searchStores(query);
    const claimed = await claimedAmong(found.map((store) => store.storeId));
    return found.map((store) => ({
      storeId: store.storeId,
      handle: store.handle,
      name: store.name,
      city: store.city,
      region: store.region,
      claimed: claimed.has(store.storeId),
    }));
  } catch (error) {
    console.error("Shop search failed", error);
    return [];
  }
}

/**
 * Step 2, signed out: email and password. A new address gets an
 * account; an address that already has one is signed in with the
 * password given, rather than told to go somewhere else. Either way the
 * browser comes back to the flow, on the shop they had picked.
 */
export async function storeAccountAction(
  _previous: StoreAccountState,
  formData: FormData,
): Promise<StoreAccountState> {
  const email = text(formData, "email");
  const next = flowNext(text(formData, "next"));
  const parsed = storeAccountSchema.safeParse({
    email,
    password: text(formData, "password"),
  });

  if (!parsed.success) {
    return {
      status: "error",
      message: parsed.error.issues[0]?.message ?? "Please check the fields.",
      email,
    };
  }

  const fail = (message: string, forgot = false): StoreAccountState => ({
    status: "error",
    message,
    email: parsed.data.email,
    forgot,
  });

  /* The sign-in form's two buckets: one machine, and one address. */
  const perClient = checkRateLimit(
    `password-signin:${await clientKey()}`,
    10,
    15 * 60 * 1000,
  );
  const perAccount = checkRateLimit(
    `password-signin-email:${parsed.data.email}`,
    10,
    15 * 60 * 1000,
  );
  if (!perClient.allowed || !perAccount.allowed) {
    return fail("Too many attempts. Please wait a few minutes and try again.");
  }

  if (!isSupabaseConfigured()) return fail(GENERIC);

  /* Every success may write an account, so the network has a ceiling. */
  const perNetwork = checkRateLimit(`store-account:${await clientKey()}`, 10, HOUR);
  if (!perNetwork.allowed) {
    return fail("That is a lot of sign-ups at once. Try again in a little while.");
  }

  const { error: createError } = await getSupabaseAdmin().auth.admin.createUser({
    email: parsed.data.email,
    password: parsed.data.password,
    email_confirm: true,
  });

  if (createError && !isAlreadyRegistered(createError)) {
    console.error("Could not create the store owner's account", createError.message);
    return fail(GENERIC);
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.signInWithPassword({
    email: parsed.data.email,
    password: parsed.data.password,
  });

  if (error || !data.user) {
    return createError
      ? fail(
          "That address already has an account, and that password does not match it.",
          true,
        )
      : fail(GENERIC);
  }

  /* An invitation waiting for this address binds now, as on /login. */
  await claimPendingInvite(data.user);

  redirect(next);
}

/** Step 3a: claim a listed shop, as the signed-in account. */
export async function claimShopAction(
  _previous: ClaimShopState,
  formData: FormData,
): Promise<ClaimShopState> {
  const storeId = text(formData, "storeId");
  const viewer = await getViewer();
  if (viewer.kind === "anonymous")
    redirect(`/login?next=${encodeURIComponent(startPathFor({ claim: storeId }))}`);

  const fields = {
    claimantName: text(formData, "claimantName").trim(),
    claimantRole: text(formData, "claimantRole").trim(),
    businessEmail: text(formData, "businessEmail").trim(),
    notes: text(formData, "notes").trim(),
  };

  const errors: Extract<ClaimShopState, { status: "error" }>["errors"] = {};
  if (!fields.claimantName) errors.claimantName = "Tell us who you are.";
  if (fields.claimantName.length > 120) errors.claimantName = "That name is too long.";
  if (
    fields.businessEmail &&
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(fields.businessEmail)
  ) {
    errors.businessEmail = "That doesn't look like an email address.";
  }
  if (fields.notes.length > CLAIM_NOTES_LIMIT) {
    errors.notes = `Keep it under ${CLAIM_NOTES_LIMIT} characters.`;
  }
  if (Object.keys(errors).length > 0) {
    return { status: "error", message: "Please check the highlighted fields.", errors };
  }

  const perNetwork = checkRateLimit(
    `claim:${await clientKey()}`,
    LIMITS.claim.limit,
    LIMITS.claim.windowMs,
  );
  const perAccount = checkRateLimit(
    `claim-account:${viewer.user.id}`,
    LIMITS.claim.limit,
    LIMITS.claim.windowMs,
  );
  if (!perNetwork.allowed || !perAccount.allowed) {
    return {
      status: "error",
      message: "That is a lot of claims at once. Try again in a while.",
      errors: {},
    };
  }

  const outcome = await claimAsAccount(storeId, viewer.user, fields);

  if (outcome.kind === "error") {
    return { status: "error", message: outcome.message, errors: {} };
  }
  if (outcome.kind === "approved") redirect(`/store/setup?as=${outcome.storeId}`);
  if (outcome.kind === "code-sent") {
    redirect(`${startPathFor({ claim: storeId })}&code=1`);
  }
  redirect(startPathFor({ claim: storeId }));
}

/** The six digits from the email, for an address at the shop's own domain. */
export async function claimCodeAction(
  _previous: ClaimCodeState,
  formData: FormData,
): Promise<ClaimCodeState> {
  const viewer = await getViewer();
  if (viewer.kind === "anonymous") redirect("/login?next=/stores/start");

  const claimId = text(formData, "claimId");
  const code = text(formData, "code").replace(/\s+/g, "");
  if (!/^\d{6,10}$/.test(code)) {
    return { status: "error", message: "Type the code from the email." };
  }

  const rate = checkRateLimit(`claim-code:${viewer.user.id}`, 8, 15 * 60 * 1000);
  if (!rate.allowed) {
    return {
      status: "error",
      message: "Too many tries. Wait a few minutes, or let a person check your claim.",
    };
  }

  const confirmed = await confirmClaimCode(claimId, viewer.user, code);
  if (!confirmed.ok) return { status: "error", message: confirmed.message };

  redirect(`/store/setup?as=${confirmed.storeId}`);
}

/**
 * Step 3b: add a shop the directory does not have. Free, published, and
 * owned by the signed-in account; straight into setup. A close match
 * already listed is shown first ("Is this yours?"), unless they have
 * already said theirs is different.
 */
export async function addShopAction(
  _previous: AddShopState,
  formData: FormData,
): Promise<AddShopState> {
  const viewer = await getViewer();
  if (viewer.kind === "anonymous")
    redirect(`/login?next=${encodeURIComponent(startPathFor({ add: true }))}`);

  const values = {
    storeName: text(formData, "storeName"),
    city: text(formData, "city"),
    region: text(formData, "region"),
    address: text(formData, "address"),
  };
  const parsed = addShopSchema.safeParse(values);
  if (!parsed.success) {
    return {
      status: "error",
      message: parsed.error.issues[0]?.message ?? "Please check the fields.",
      values,
    };
  }

  if (text(formData, "confirmNew") !== "1") {
    const matches = await likelyListings(parsed.data.storeName, parsed.data.city);
    if (matches.length > 0) return { status: "duplicates", matches, values };
  }

  /* The same ceiling the trial form keeps, plus one per account. */
  const perNetwork = checkRateLimit(`store-signup:${await clientKey()}`, 5, HOUR);
  const perAccount = checkRateLimit(`store-add:${viewer.user.id}`, 3, HOUR);
  if (!perNetwork.allowed || !perAccount.allowed) {
    return {
      status: "error",
      message: "That is a lot of new shops at once. Try again in a little while.",
      values,
    };
  }

  const created = await createStoreForUser(viewer.user.id, {
    storeName: parsed.data.storeName,
    email: viewer.user.email ?? null,
    city: parsed.data.city,
    region: parsed.data.region,
    addressLine: parsed.data.address,
  });

  if (!created.ok) return { status: "error", message: GENERIC, values };

  redirect(`/store/setup?as=${created.storeId}`);
}
