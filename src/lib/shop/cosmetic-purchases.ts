import "server-only";

import {
  APPLE_BUNDLE_ID,
  lookUpAppleTransaction,
  sandboxMayEntitle,
  type AppleEnvironment,
} from "@/lib/billing/apple";
import { createCosmeticCheckoutSession } from "@/lib/billing/stripe";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase/admin";
import { shopFront } from "./shop";
import { isSetProduct, pricePointByProduct } from "./shop-rules";

/**
 * Cosmetics bought with money (2026-12-03): StoreKit in the app, Stripe
 * on the website. Embers are never sold; this is the other way to pay.
 *
 * In the app each set is its own non-consumable product (2026-12-16,
 * shop-rules.ts), so Apple's transaction says WHAT was bought as well as
 * that it was paid: the set is looked up by its product id, and nothing
 * the phone says about it is needed. The six shared price-point
 * consumables from before still settle the TestFlight purchases made
 * with them, from the target the phone names. The server believes only
 * Apple about the payment (the transaction is looked up on Apple's own
 * server). Each transaction grants once: provider_ref is unique on
 * cosmetic_purchases.
 */

export type Target = { slug: string } | { bundle: string };

export type GrantOutcome =
  | { kind: "granted"; slugs: string[] }
  | { kind: "already"; slugs: string[] }
  | { kind: "owned" }
  | { kind: "not-for-sale" }
  | { kind: "wrong-price" }
  | { kind: "failed" };

/**
 * What this player would get for the target, and what it costs them.
 *
 * A set is sold for money only while the player owns none of it
 * (bundleMoneyFor): owning any piece makes the whole-set price null
 * here, so a stale screen cannot start or confirm a $9.99 set somebody
 * already part owns. The website and the app offer "Get the rest"
 * instead, piece by piece. `quoted` is the one exception: a Stripe
 * checkout already charged at a price that was right when it opened
 * (they bought a piece in between), and that money is honoured with
 * what is left rather than kept for nothing.
 */
async function priceFor(
  playerId: string,
  target: Target,
  quoted = false,
): Promise<{ slugs: string[]; cents: number; name: string } | null> {
  const front = await shopFront(playerId);
  if ("slug" in target) {
    const item = front.items.find((entry) => entry.slug === target.slug);
    if (!item?.money) return null;
    return {
      slugs: item.owned ? [] : [item.slug],
      cents: item.money.cents,
      name: item.name,
    };
  }
  const bundle = front.bundles.find((entry) => entry.slug === target.bundle);
  if (!bundle) return null;
  if (bundle.owned) return { slugs: [], cents: 0, name: bundle.name };
  const bySlug = new Map(front.items.map((item) => [item.slug, item]));
  const slugs = bundle.items.filter((slug) => !bySlug.get(slug)?.owned);
  if (!bundle.money) {
    /* Part owned: refused, unless Stripe already charged a quote. */
    return quoted ? { slugs, cents: 0, name: bundle.name } : null;
  }
  return { slugs, cents: bundle.money.cents, name: bundle.name };
}

/** Records the purchase once, then hands over the cosmetics. */
async function grant(entry: {
  playerId: string;
  provider: "apple" | "stripe";
  providerRef: string;
  target: Target;
  paidCents: number;
  currency: string | null;
  environment: string | null;
  /** Stripe charged the price shown at checkout: a later price change
      must not leave a paid buyer empty-handed. */
  paidWasQuoted?: boolean;
  /** A set's own App Store product: Apple sold exactly this, so what it
      holds is handed over whatever the shop shows today (Restore of a
      set since taken off sale included). */
  fixed?: { slugs: string[] };
}): Promise<GrantOutcome> {
  if (!isSupabaseConfigured()) return { kind: "failed" };
  const admin = getSupabaseAdmin();

  /* A transaction seen before grants what it granted then, for its own
     player only. */
  const { data: seen } = await admin
    .from("cosmetic_purchases")
    .select("player_id, granted")
    .eq("provider_ref", entry.providerRef)
    .maybeSingle();
  if (seen) {
    return seen.player_id === entry.playerId
      ? { kind: "already", slugs: seen.granted }
      : { kind: "failed" };
  }

  const price = entry.fixed
    ? { slugs: await notYetOwned(entry.playerId, entry.fixed.slugs), cents: 0 }
    : await priceFor(entry.playerId, entry.target, entry.paidWasQuoted === true);
  if (!price) return { kind: "not-for-sale" };
  if (price.slugs.length === 0) return { kind: "owned" };
  if (!entry.fixed && !entry.paidWasQuoted && entry.paidCents < price.cents) {
    return { kind: "wrong-price" };
  }

  const { error } = await admin.from("cosmetic_purchases").insert({
    player_id: entry.playerId,
    provider: entry.provider,
    provider_ref: entry.providerRef,
    cosmetic_slug: "slug" in entry.target ? entry.target.slug : null,
    bundle_slug: "bundle" in entry.target ? entry.target.bundle : null,
    granted: price.slugs,
    amount_cents: entry.paidCents,
    currency: entry.currency,
    environment: entry.environment,
  });
  if (error) {
    if (error.code === "23505") return grant(entry);
    console.error("Could not record the cosmetic purchase", error);
    return { kind: "failed" };
  }

  const { error: grantError } = await admin.from("player_cosmetics").upsert(
    price.slugs.map((slug) => ({ player_id: entry.playerId, cosmetic_slug: slug })),
    { onConflict: "player_id,cosmetic_slug", ignoreDuplicates: true },
  );
  if (grantError) {
    console.error("Could not hand over the bought cosmetics", grantError);
    return { kind: "failed" };
  }
  return { kind: "granted", slugs: price.slugs };
}

/** The slugs of `slugs` this player does not own yet. */
async function notYetOwned(playerId: string, slugs: string[]): Promise<string[]> {
  if (slugs.length === 0) return [];
  const { data, error } = await getSupabaseAdmin()
    .from("player_cosmetics")
    .select("cosmetic_slug")
    .eq("player_id", playerId)
    .in("cosmetic_slug", slugs);
  if (error) throw error;
  const owned = new Set((data ?? []).map((row) => row.cosmetic_slug));
  return slugs.filter((slug) => !owned.has(slug));
}

/** The set sold as this App Store product, any status, or null. */
async function setForProduct(
  productId: string,
): Promise<{ slug: string; items: string[]; price_cents?: number | null } | null> {
  const { data, error } = await getSupabaseAdmin()
    .from("shop_bundles")
    .select("slug, items, price_cents")
    .eq("apple_product_id", productId)
    .maybeSingle();
  if (error) throw error;
  return data ?? null;
}

export type AppleCosmeticOutcome =
  GrantOutcome | { kind: "not-configured" } | { kind: "invalid" };

/**
 * The app finished (or restored) a StoreKit purchase. Ask Apple what
 * was bought and paid, then hand it over. A set's own product needs no
 * `target`; a legacy price point needs the one the phone names.
 */
export async function confirmAppleCosmetic(
  playerId: string,
  transactionId: string,
  target: Target | null,
  /** StoreKit's word on where the transaction lives: which host first. */
  prefer: AppleEnvironment | null = null,
): Promise<AppleCosmeticOutcome> {
  const lookup = await lookUpAppleTransaction(transactionId, prefer);
  if (lookup.outcome === "not-configured") return { kind: "not-configured" };
  if (lookup.outcome !== "found") {
    return { kind: lookup.outcome === "error" ? "failed" : "invalid" };
  }
  const { transaction, environment } = lookup;
  if (transaction.bundleId && transaction.bundleId !== APPLE_BUNDLE_ID) {
    return { kind: "invalid" };
  }
  if (transaction.revoked) return { kind: "invalid" };
  /* The account the app named at purchase rides back, signed by Apple. */
  if (transaction.appAccountToken && transaction.appAccountToken !== playerId) {
    return { kind: "invalid" };
  }
  if (environment === "sandbox" && !sandboxMayEntitle(playerId)) {
    return { kind: "invalid" };
  }

  if (isSetProduct(transaction.productId)) {
    let set: Awaited<ReturnType<typeof setForProduct>>;
    try {
      set = await setForProduct(transaction.productId);
    } catch (error) {
      console.error("Could not look up the set for an App Store product", error);
      return { kind: "failed" };
    }
    if (!set) return { kind: "not-for-sale" };
    return grant({
      playerId,
      provider: "apple",
      providerRef: transaction.transactionId,
      target: { bundle: set.slug },
      /* For the record: the set's US price, as Stripe's rows carry. */
      paidCents: set.price_cents ?? 0,
      currency: transaction.currency,
      environment,
      fixed: { slugs: set.items },
    }).catch((error: unknown) => {
      console.error("Could not hand over a bought set", error);
      return { kind: "failed" } as const;
    });
  }

  const point = pricePointByProduct(transaction.productId);
  if (!point || !target) return { kind: "invalid" };
  return grant({
    playerId,
    provider: "apple",
    providerRef: transaction.transactionId,
    target,
    /* The price POINT is what was bought; Apple's own price is in the
       buyer's currency, so the point is what we compare. */
    paidCents: point.cents,
    currency: transaction.currency,
    environment,
  });
}

/** The website's money button: Stripe's hosted checkout for one thing. */
export async function startCosmeticCheckout(entry: {
  playerId: string;
  target: Target;
  email?: string;
  origin: string;
}): Promise<
  | { ok: true; url: string }
  | { ok: false; reason: "not-for-sale" | "owned" | "not-configured" | "failed" }
> {
  const price = await priceFor(entry.playerId, entry.target);
  if (!price) return { ok: false, reason: "not-for-sale" };
  if (price.slugs.length === 0) return { ok: false, reason: "owned" };
  const which =
    "slug" in entry.target
      ? `item=${entry.target.slug}`
      : `bundle=${entry.target.bundle}`;
  const session = await createCosmeticCheckoutSession({
    playerId: entry.playerId,
    ...("slug" in entry.target
      ? { slug: entry.target.slug }
      : { bundle: entry.target.bundle }),
    name: price.name,
    amountCents: price.cents,
    customerEmail: entry.email,
    successUrl: `${entry.origin}/shop?bought=1&${which}`,
    cancelUrl: `${entry.origin}/shop`,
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
 * Stripe's checkout.session.completed for a cosmetic. Hands it over
 * once. Anything that is not ours is ignored (true) so Stripe stops
 * retrying; a write that failed is false so it retries.
 */
export async function creditStripeCosmetic(session: {
  id: string;
  payment_status?: string;
  amount_total?: number | null;
  currency?: string | null;
  metadata?: Record<string, string>;
}): Promise<boolean> {
  if (session.metadata?.kind !== "cosmetic") return true;
  if (session.payment_status && session.payment_status !== "paid") return true;
  const playerId = session.metadata.player_id;
  const target: Target | null = session.metadata.slug
    ? { slug: session.metadata.slug }
    : session.metadata.bundle
      ? { bundle: session.metadata.bundle }
      : null;
  if (!playerId || !target) return true;
  const outcome = await grant({
    playerId,
    provider: "stripe",
    providerRef: session.id,
    target,
    paidCents: session.amount_total ?? 0,
    currency: session.currency ?? null,
    environment: null,
    paidWasQuoted:
      (session.amount_total ?? 0) >= Number(session.metadata.amount_cents ?? Infinity),
  });
  return outcome.kind !== "failed";
}
