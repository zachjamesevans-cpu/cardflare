import "server-only";

import {
  APPLE_BUNDLE_ID,
  lookUpAppleTransaction,
  sandboxMayEntitle,
} from "@/lib/billing/apple";
import { createEmbersCheckoutSession } from "@/lib/billing/stripe";
import { grantSpendableEmbers } from "@/lib/players/embers";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase/admin";
import { emberPackById, emberPackByProduct, type EmberPack } from "./shop-rules";

/**
 * Embers bought with money (2026-12-03): Stripe on the website, Apple
 * in the app.
 *
 * Bought Embers go to the SPENDABLE balance only (grantSpendableEmbers
 * writes earned_delta = 0): the badge counts trading, and money cannot
 * buy that.
 *
 * Trust: nothing the phone or the browser says is believed. Apple's
 * transaction is looked up on Apple's own server (apple.ts); Stripe's
 * is a signed webhook. Each purchase credits once: ember_purchases has
 * a unique provider_ref, and the grant carries a ref of its own.
 */

export type CreditOutcome = "credited" | "already" | "failed";

async function credit(entry: {
  playerId: string;
  provider: "apple" | "stripe";
  providerRef: string;
  pack: EmberPack;
  amountCents: number | null;
  currency: string | null;
  environment: string | null;
}): Promise<CreditOutcome> {
  if (!isSupabaseConfigured()) return "failed";
  const admin = getSupabaseAdmin();

  const { error } = await admin.from("ember_purchases").insert({
    player_id: entry.playerId,
    provider: entry.provider,
    provider_ref: entry.providerRef,
    pack_id: entry.pack.id,
    embers: entry.pack.embers,
    amount_cents: entry.amountCents,
    currency: entry.currency,
    environment: entry.environment,
  });
  if (error && error.code !== "23505") {
    console.error("Could not record the Embers purchase", error);
    return "failed";
  }
  if (error?.code === "23505") {
    /* Seen before: only for the same player, and the grant is by ref. */
    const { data: row } = await admin
      .from("ember_purchases")
      .select("player_id")
      .eq("provider_ref", entry.providerRef)
      .maybeSingle();
    if (row?.player_id !== entry.playerId) return "failed";
  }

  const granted = await grantSpendableEmbers(
    entry.playerId,
    entry.pack.embers,
    `ember-purchase:${entry.provider}:${entry.providerRef}`,
    `Bought ${entry.pack.embers} Embers`,
  );
  return granted ? "credited" : error?.code === "23505" ? "already" : "failed";
}

export type AppleEmbersOutcome =
  | { kind: "credited"; embers: number }
  | { kind: "already"; embers: number }
  | { kind: "not-configured" }
  | { kind: "invalid" }
  | { kind: "failed" };

/**
 * The app finished a StoreKit purchase of Embers: look the transaction
 * up on Apple's server, check it is ours and an Embers pack, and credit
 * it once.
 */
export async function confirmAppleEmbers(
  playerId: string,
  transactionId: string,
): Promise<AppleEmbersOutcome> {
  const lookup = await lookUpAppleTransaction(transactionId);
  if (lookup.outcome === "not-configured") return { kind: "not-configured" };
  if (lookup.outcome !== "found")
    return { kind: lookup.outcome === "error" ? "failed" : "invalid" };

  const { transaction, environment } = lookup;
  const pack = emberPackByProduct(transaction.productId);
  if (!pack) return { kind: "invalid" };
  if (transaction.bundleId && transaction.bundleId !== APPLE_BUNDLE_ID)
    return { kind: "invalid" };
  if (transaction.revoked) return { kind: "invalid" };
  /* The account the app named at purchase rides back, signed by Apple. */
  if (transaction.appAccountToken && transaction.appAccountToken !== playerId) {
    return { kind: "invalid" };
  }
  if (environment === "sandbox" && !sandboxMayEntitle(playerId))
    return { kind: "invalid" };

  const outcome = await credit({
    playerId,
    provider: "apple",
    providerRef: transaction.transactionId,
    pack,
    amountCents:
      transaction.priceMilliunits !== null
        ? Math.round(transaction.priceMilliunits / 10)
        : null,
    currency: transaction.currency,
    environment,
  });
  if (outcome === "failed") return { kind: "failed" };
  return { kind: outcome, embers: pack.embers };
}

/** The website's "Buy" on an Embers bundle: Stripe's hosted checkout. */
export async function startEmbersCheckout(entry: {
  playerId: string;
  packId: string;
  email?: string;
  origin: string;
}): Promise<
  | { ok: true; url: string }
  | { ok: false; reason: "unknown" | "not-configured" | "failed" }
> {
  const pack = emberPackById(entry.packId);
  if (!pack) return { ok: false, reason: "unknown" };
  const session = await createEmbersCheckoutSession({
    playerId: entry.playerId,
    packId: pack.id,
    embers: pack.embers,
    amountCents: pack.priceCents,
    customerEmail: entry.email,
    successUrl: `${entry.origin}/shop?tab=embers&bought=${pack.id}`,
    cancelUrl: `${entry.origin}/shop?tab=embers`,
  });
  if (!session.ok) {
    return {
      ok: false,
      reason: session.reason === "not-configured" ? "not-configured" : "failed",
    };
  }
  return { ok: true, url: session.data.url };
}

/**
 * Stripe's checkout.session.completed for an Embers bundle. Credits the
 * player the session names, once. Anything that is not ours is ignored
 * (true), so Stripe stops retrying; a write that failed is false.
 */
export async function creditStripeEmbers(session: {
  id: string;
  payment_status?: string;
  amount_total?: number | null;
  currency?: string | null;
  metadata?: Record<string, string>;
}): Promise<boolean> {
  if (session.metadata?.kind !== "embers") return true;
  if (session.payment_status && session.payment_status !== "paid") return true;
  const playerId = session.metadata.player_id;
  const pack = emberPackById(session.metadata.pack_id ?? "");
  if (!playerId || !pack) return true;
  const outcome = await credit({
    playerId,
    provider: "stripe",
    providerRef: session.id,
    pack,
    amountCents: session.amount_total ?? null,
    currency: session.currency ?? null,
    environment: null,
  });
  return outcome !== "failed";
}
