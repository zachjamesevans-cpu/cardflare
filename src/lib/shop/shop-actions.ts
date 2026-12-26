"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { z } from "zod";

import { getViewer } from "@/lib/auth/session";
import { accountIdentity } from "@/lib/players/account-identity";
import { startCosmeticCheckout } from "./cosmetic-purchases";
import {
  buyShopBundle,
  buyShopItem,
  giftShopItem,
  markGiftsSeen,
  setWished,
  shopFront,
  wearBundle,
  wearShopItem,
  type GiftOutcome,
  type ShopBuyOutcome,
  type ShopFront,
} from "./shop";
import { SHOP_KINDS, type ShopKind } from "./shop-rules";

/**
 * The website's doors into the shop (2026-12-03), over the same lib the
 * app's /api/v1/shop calls. Every input re-checked: a Server Action is
 * a public POST.
 */

const slug = z.string().min(1).max(80);

async function me() {
  const viewer = await getViewer();
  const account = await accountIdentity(viewer);
  return account
    ? {
        playerId: account.playerId,
        email:
          viewer.kind === "anonymous" ? undefined : (viewer.user.email ?? undefined),
      }
    : null;
}

export async function shopFrontAction(): Promise<ShopFront | null> {
  const account = await me();
  return account ? shopFront(account.playerId) : null;
}

export async function buyShopItemAction(raw: string): Promise<ShopBuyOutcome> {
  const account = await me();
  const parsed = slug.safeParse(raw);
  if (!account || !parsed.success) return "failed";
  const outcome = await buyShopItem(account.playerId, parsed.data);
  revalidatePath("/shop");
  return outcome;
}

export async function buyShopBundleAction(raw: string): Promise<ShopBuyOutcome> {
  const account = await me();
  const parsed = slug.safeParse(raw);
  if (!account || !parsed.success) return "failed";
  const outcome = await buyShopBundle(account.playerId, parsed.data);
  revalidatePath("/shop");
  return outcome;
}

export async function setWishedAction(raw: string, wished: boolean): Promise<boolean> {
  const account = await me();
  const parsed = slug.safeParse(raw);
  if (!account || !parsed.success) return false;
  return setWished(account.playerId, parsed.data, wished === true);
}

export async function giftShopItemAction(
  raw: string,
  to: string,
  note: string | null,
): Promise<GiftOutcome> {
  const account = await me();
  const parsed = z
    .object({ slug, to: z.guid(), note: z.string().max(140).nullable() })
    .safeParse({ slug: raw, to, note });
  if (!account || !parsed.success) return "failed";
  return giftShopItem(
    account.playerId,
    parsed.data.to,
    parsed.data.slug,
    parsed.data.note,
  );
}

export async function wearShopItemAction(
  kind: string,
  raw: string | null,
): Promise<boolean> {
  const account = await me();
  const parsedKind = z.enum(SHOP_KINDS).safeParse(kind);
  const parsedSlug =
    raw === null ? { success: true as const, data: null } : slug.safeParse(raw);
  if (!account || !parsedKind.success || !parsedSlug.success) return false;
  const done = await wearShopItem(
    account.playerId,
    parsedKind.data as ShopKind,
    parsedSlug.data,
  );
  revalidatePath("/shop");
  revalidatePath("/profile");
  return done;
}

export async function wearBundleAction(raw: string): Promise<boolean> {
  const account = await me();
  const parsed = slug.safeParse(raw);
  if (!account || !parsed.success) return false;
  const done = await wearBundle(account.playerId, parsed.data);
  revalidatePath("/profile");
  return done;
}

/** One gift seen (its row opened), or all of them with no id. */
export async function markGiftsSeenAction(giftId?: string): Promise<void> {
  const account = await me();
  const id = giftId === undefined ? undefined : z.guid().safeParse(giftId);
  if (id && !id.success) return;
  if (account) await markGiftsSeen(account.playerId, id?.data);
}

/** A cosmetic or a bundle bought with money: off to Stripe's checkout. */
export async function startCosmeticCheckoutAction(
  target: { slug: string } | { bundle: string },
): Promise<{ ok: true; url: string } | { ok: false; message: string }> {
  const account = await me();
  if (!account) return { ok: false, message: "Sign in first." };
  const parsed = z
    .union([z.object({ slug }), z.object({ bundle: slug })])
    .safeParse(target);
  if (!parsed.success) return { ok: false, message: "That isn't for sale." };
  const head = await headers();
  const host = head.get("x-forwarded-host") ?? head.get("host") ?? "cardflare.gg";
  const proto = head.get("x-forwarded-proto") ?? "https";
  const result = await startCosmeticCheckout({
    playerId: account.playerId,
    target: parsed.data,
    email: account.email,
    origin: `${proto}://${host}`,
  });
  if (result.ok) return result;
  return {
    ok: false,
    message:
      result.reason === "not-configured"
        ? "Paying with money isn't switched on yet."
        : result.reason === "owned"
          ? "You already have that."
          : result.reason === "not-for-sale"
            ? "That isn't for sale for money."
            : "Could not start checkout. Try again in a moment.",
  };
}
