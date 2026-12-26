import "server-only";

import { afterResponse } from "@/lib/after-response";
import { notifyGift } from "@/lib/notifications/notify";
import { artFileOf, type CosmeticArtFile } from "@/lib/players/art-files";
import { purchaseRef } from "@/lib/players/ember-rules";
import { mayGiftNow, spendEmbers } from "@/lib/players/embers";
import { welcomeNotesFor } from "@/lib/players/welcome-notes";
import { EQUIP_KINDS, getEquips, setEquip, type EquipKind } from "@/lib/players/equips";
import { ownedCosmetics, ownsCosmetic } from "@/lib/players/cosmetics";
import { blockedBetween } from "@/lib/players/safety";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase/admin";
import { tierAllows } from "@/lib/tiers";
import {
  bundleMoneyFor,
  bundlePriceFor,
  onSaleNow,
  releasedBy,
  SHOP_KINDS,
  type PricePoint,
  type Rarity,
  type ShopKind,
} from "./shop-rules";

/**
 * The shop, the database side (2026-12-03): a Discord-style floor of
 * drops, bundles and single cosmetics, a wishlist, gifting, and the
 * Embers bought with money (ember-purchases.ts).
 *
 * The rules buying has always had still hold: Embers move first and
 * once (a ledger ref per purchase, so a retry is free), then ownership.
 * Nothing here wears anything on its own; the shop asks "Wear it now?".
 *
 * Before the migration (20261203090000) the new tables are missing:
 * reads come back empty and the shop shows the singles alone.
 */

const missing = (error: { code?: string } | null) =>
  error?.code === "42P01" || error?.code === "42703";

export interface ShopItem {
  slug: string;
  kind: ShopKind;
  name: string;
  description: string;
  price: number;
  rarity: Rarity;
  owned: boolean;
  wished: boolean;
  /** Worn right now. */
  worn: boolean;
  /** Part of a drop: "new". */
  isNew: boolean;
  dropSlug: string | null;
  sortOrder: number;
  /** Lifetime-earned Embers needed before it can be bought, or null. */
  requiresEarned: number | null;
  /** Always null now: a single piece is Embers only, money buys sets. */
  money: PricePoint | null;
  /**
   * The drawing behind it when it is not CSS art - an SVG ring like
   * Inferno or Frozen, or anything dropped in through the console - or
   * null. The app has no other way to learn a shop item has a file: its
   * tiles draw catalogue art by slug.
   */
  art: CosmeticArtFile | null;
}

export interface ShopBundle {
  slug: string;
  name: string;
  tagline: string;
  dropSlug: string | null;
  items: string[];
  /** What it costs YOU, less what you already own of it. 0 = all owned. */
  price: number;
  /** What the items you still need would cost one by one. */
  fullPrice: number;
  owned: boolean;
  /**
   * Its money price while you own none of it, else null: a part-owned
   * set is finished piece by piece ("Get the rest", restOfSet).
   */
  money: PricePoint | null;
}

export interface ShopDrop {
  slug: string;
  name: string;
  tagline: string;
  endsAt: string | null;
  bundles: string[];
  items: string[];
}

export interface ShopGift {
  id: string;
  fromName: string;
  slug: string;
  name: string;
  note: string | null;
  at: string;
}

export interface ShopFront {
  balance: number;
  earned: number;
  drop: ShopDrop | null;
  bundles: ShopBundle[];
  /** What is for sale: every live cosmetic with a price. */
  items: ShopItem[];
  /** What the player can wear: everything they own, free ones too. */
  locker: ShopItem[];
  /** Gifts not yet seen, newest first. */
  gifts: ShopGift[];
  /**
   * The welcome gift's Embers while its popup is owed: the first shop
   * visit of a player the gift was paid to, until they close it
   * (welcome-notes.ts). Null for everybody else, and after.
   */
  welcome: number | null;
  /**
   * May this player send a gift: two weeks old and a paid trade
   * (ember-rules.ts, mayGift). False draws the Gift button off, with
   * GIFT_LOCKED under it.
   */
  canGift: boolean;
}

const EMPTY: ShopFront = {
  balance: 0,
  earned: 0,
  drop: null,
  bundles: [],
  items: [],
  locker: [],
  gifts: [],
  welcome: null,
  canGift: false,
};

function isShopKind(kind: string): kind is ShopKind {
  return (SHOP_KINDS as readonly string[]).includes(kind);
}

/** Everything the shop floor shows one player. */
export async function shopFront(playerId: string): Promise<ShopFront> {
  if (!isSupabaseConfigured()) return EMPTY;
  const admin = getSupabaseAdmin();
  const now = new Date().toISOString();

  const [
    player,
    catalog,
    owned,
    wishlist,
    equips,
    drops,
    bundles,
    gifts,
    welcome,
    canGift,
  ] = await Promise.all([
    admin
      .from("players")
      .select("embers_balance, embers_earned")
      .eq("id", playerId)
      .maybeSingle(),
    admin.from("cosmetics").select("*").eq("status", "live").order("sort_order"),
    ownedCosmetics(playerId),
    admin.from("player_wishlist").select("cosmetic_slug").eq("player_id", playerId),
    getEquips(playerId),
    admin
      .from("shop_drops")
      .select("*")
      .lte("starts_at", now)
      .order("position")
      .order("starts_at", { ascending: false }),
    admin.from("shop_bundles").select("*").eq("status", "live").order("position"),
    admin
      .from("cosmetic_gifts")
      .select("id, from_player_id, cosmetic_slug, note, created_at")
      .eq("to_player_id", playerId)
      .is("seen_at", null)
      .order("created_at", { ascending: false })
      .limit(10),
    /* The welcome popup, owed once to a player the gift was paid to. */
    welcomeNotesFor(playerId),
    mayGiftNow(playerId),
  ]);

  const wished = new Set(
    missing(wishlist.error)
      ? []
      : (wishlist.data ?? []).map((row) => row.cosmetic_slug),
  );
  const wornSlugs = new Set(Object.values(equips ?? {}).filter(Boolean) as string[]);

  const everything: ShopItem[] = (catalog.data ?? []).flatMap((row) => {
    if (!isShopKind(row.kind)) return [];
    const extra = row as typeof row & { rarity?: Rarity; drop_slug?: string | null };
    return [
      {
        slug: row.slug,
        kind: row.kind,
        name: row.name,
        description: row.description,
        price: row.cost_embers,
        rarity: extra.rarity ?? "common",
        owned: ownsCosmetic(row, owned),
        wished: wished.has(row.slug),
        worn: wornSlugs.has(row.slug),
        isNew: Boolean(extra.drop_slug),
        dropSlug: extra.drop_slug ?? null,
        sortOrder: row.sort_order,
        requiresEarned: row.requires_earned,
        /* A single piece is Embers only; money buys sets (shop-rules.ts). */
        money: null,
        art: artFileOf(row),
      },
    ];
  });
  /* For sale: priced, switched on in the shop (in_shop, the admin
     console's switch) and past its release moment (release_at, null for
     "as soon as live"). Owners keep everything either way: the locker
     reads every live row, released or not. */
  const inShop = new Set(
    (catalog.data ?? [])
      .filter((row) => onSaleNow(row, Date.parse(now)))
      .map((row) => row.slug),
  );
  const items = everything.filter((item) => item.price > 0 && inShop.has(item.slug));
  const locker = everything.filter((item) => item.owned);
  const bySlug = new Map(items.map((item) => [item.slug, item]));

  const shaped: ShopBundle[] = missing(bundles.error)
    ? []
    : (bundles.data ?? []).flatMap((row) => {
        /* A set opens at its own release moment (release_at), and sells
           only while every piece of it is on sale too. */
        if (!onSaleNow(row, Date.parse(now))) return [];
        if (!row.items.every((slug) => bySlug.has(slug))) return [];
        const priced = bundlePriceFor(
          { price: row.price_embers, items: row.items },
          (slug) => bySlug.get(slug)?.price ?? 0,
          (slug) => bySlug.get(slug)?.owned ?? false,
        );
        return [
          {
            slug: row.slug,
            name: row.name,
            tagline: row.tagline,
            dropSlug: row.drop_slug,
            items: row.items,
            price: priced.price,
            fullPrice: priced.fullPrice,
            owned: priced.left === 0,
            money: bundleMoneyFor(
              {
                priceCents: row.price_cents ?? null,
                items: row.items,
                appleProductId: row.apple_product_id ?? null,
              },
              (slug) => bySlug.get(slug)?.owned ?? false,
            ),
          },
        ];
      });

  const liveDrop = missing(drops.error)
    ? null
    : ((drops.data ?? []).find((row) => !row.ends_at || row.ends_at > now) ?? null);
  const drop: ShopDrop | null = liveDrop
    ? {
        slug: liveDrop.slug,
        name: liveDrop.name,
        tagline: liveDrop.tagline,
        endsAt: liveDrop.ends_at,
        bundles: shaped.filter((b) => b.dropSlug === liveDrop.slug).map((b) => b.slug),
        items: items.filter((i) => i.dropSlug === liveDrop.slug).map((i) => i.slug),
      }
    : null;

  let shapedGifts: ShopGift[] = [];
  if (!missing(gifts.error) && gifts.data?.length) {
    const fromIds = [...new Set(gifts.data.map((row) => row.from_player_id))];
    const { data: senders } = await admin
      .from("players")
      .select("id, display_name")
      .in("id", fromIds);
    const names = new Map((senders ?? []).map((row) => [row.id, row.display_name]));
    const { data: giftItems } = await admin
      .from("cosmetics")
      .select("slug, name")
      .in(
        "slug",
        gifts.data.map((row) => row.cosmetic_slug),
      );
    const itemNames = new Map((giftItems ?? []).map((row) => [row.slug, row.name]));
    shapedGifts = gifts.data.map((row) => ({
      id: row.id,
      fromName: names.get(row.from_player_id) ?? "Someone",
      slug: row.cosmetic_slug,
      name: itemNames.get(row.cosmetic_slug) ?? "a cosmetic",
      note: row.note,
      at: row.created_at,
    }));
  }

  return {
    balance: player.data?.embers_balance ?? 0,
    earned: player.data?.embers_earned ?? 0,
    drop,
    bundles: shaped,
    items,
    locker,
    gifts: shapedGifts,
    welcome: welcome.shop,
    canGift,
  };
}

export type ShopBuyOutcome =
  | "bought"
  | "owned"
  | "too-expensive"
  | "locked"
  | "not-for-sale"
  | "not-allowed"
  | "failed";

async function mayWear(playerId: string): Promise<boolean> {
  const { data } = await getSupabaseAdmin()
    .from("players")
    .select("tier")
    .eq("id", playerId)
    .maybeSingle();
  return tierAllows(data?.tier ?? null, "cosmetics");
}

async function grant(playerId: string, slugs: string[]): Promise<boolean> {
  if (slugs.length === 0) return true;
  const { error } = await getSupabaseAdmin()
    .from("player_cosmetics")
    .upsert(
      slugs.map((slug) => ({ player_id: playerId, cosmetic_slug: slug })),
      { onConflict: "player_id,cosmetic_slug", ignoreDuplicates: true },
    );
  if (error) {
    console.error("Could not hand over the cosmetics", error);
    return false;
  }
  return true;
}

/** Was this ref already charged? A retry after a lost write. */
async function alreadyCharged(ref: string): Promise<boolean> {
  const { data } = await getSupabaseAdmin()
    .from("ember_ledger")
    .select("ref")
    .eq("ref", ref)
    .maybeSingle();
  return Boolean(data);
}

/** One cosmetic, for Embers. */
export async function buyShopItem(
  playerId: string,
  slug: string,
): Promise<ShopBuyOutcome> {
  if (!isSupabaseConfigured()) return "failed";
  if (!(await mayWear(playerId))) return "not-allowed";
  const front = await shopFront(playerId);
  const item = front.items.find((entry) => entry.slug === slug);
  if (!item) return "not-for-sale";
  if (item.owned) return "owned";
  if (item.requiresEarned !== null && front.earned < item.requiresEarned)
    return "locked";

  const ref = purchaseRef(playerId, slug);
  const paid = await spendEmbers(playerId, item.price, ref, item.name);
  if (!paid && !(await alreadyCharged(ref))) return "too-expensive";
  return (await grant(playerId, [slug])) ? "bought" : "failed";
}

/** A bundle, for Embers: only the pieces you do not own, at its rate. */
export async function buyShopBundle(
  playerId: string,
  bundleSlug: string,
): Promise<ShopBuyOutcome> {
  if (!isSupabaseConfigured()) return "failed";
  if (!(await mayWear(playerId))) return "not-allowed";
  const front = await shopFront(playerId);
  const bundle = front.bundles.find((entry) => entry.slug === bundleSlug);
  if (!bundle) return "not-for-sale";
  if (bundle.owned) return "owned";

  const bySlug = new Map(front.items.map((item) => [item.slug, item]));
  const unowned = bundle.items.filter((slug) => !bySlug.get(slug)?.owned);
  const ref = `bundle:${playerId}:${bundleSlug}:${[...unowned].sort().join("+")}`;
  const paid = await spendEmbers(playerId, bundle.price, ref, bundle.name);
  if (!paid && !(await alreadyCharged(ref))) return "too-expensive";
  return (await grant(playerId, unowned)) ? "bought" : "failed";
}

/** The heart on a tile. Returns whether it is wished now. */
export async function setWished(
  playerId: string,
  slug: string,
  wished: boolean,
): Promise<boolean> {
  if (!isSupabaseConfigured()) return false;
  const admin = getSupabaseAdmin();
  if (wished) {
    const { error } = await admin
      .from("player_wishlist")
      .upsert(
        { player_id: playerId, cosmetic_slug: slug },
        { onConflict: "player_id,cosmetic_slug", ignoreDuplicates: true },
      );
    if (error && !missing(error)) console.error("Could not save the wish", error);
    return !error;
  }
  await admin
    .from("player_wishlist")
    .delete()
    .eq("player_id", playerId)
    .eq("cosmetic_slug", slug);
  return false;
}

export type GiftOutcome =
  | "sent"
  | "they-own-it"
  | "too-expensive"
  | "not-for-sale"
  | "not-allowed"
  | "too-new"
  | "failed";

/**
 * A cosmetic bought for somebody else: "thanks for the trade". Paid by
 * the giver, owned by the receiver, and never across a block. Only from
 * an account two weeks old with a store check-in ("too-new" otherwise,
 * mayGiftNow), so new accounts cannot pour welcome gifts into one.
 */
export async function giftShopItem(
  playerId: string,
  toPlayerId: string,
  slug: string,
  note: string | null,
): Promise<GiftOutcome> {
  if (!isSupabaseConfigured()) return "failed";
  if (toPlayerId === playerId) return "not-allowed";
  if (await blockedBetween(playerId, toPlayerId)) return "not-allowed";
  if (!(await mayGiftNow(playerId))) return "too-new";
  const admin = getSupabaseAdmin();

  const [{ data: item }, { data: receiver }] = await Promise.all([
    admin
      .from("cosmetics")
      .select("*")
      .eq("slug", slug)
      .eq("status", "live")
      .gt("cost_embers", 0)
      .maybeSingle(),
    admin.from("players").select("id").eq("id", toPlayerId).maybeSingle(),
  ]);
  /* Only what the shop sells now: live (the query asked), switched on
     (in_shop) and released (release_at). */
  if (
    !item ||
    !isShopKind(item.kind) ||
    item.in_shop === false ||
    !releasedBy(item.release_at)
  ) {
    return "not-for-sale";
  }
  if (!receiver) return "not-allowed";
  if (ownsCosmetic(item, await ownedCosmetics(toPlayerId))) return "they-own-it";

  const ref = `gift:${playerId}:${toPlayerId}:${slug}`;
  const paid = await spendEmbers(playerId, item.cost_embers, ref, `Gift: ${item.name}`);
  if (!paid && !(await alreadyCharged(ref))) return "too-expensive";
  if (!(await grant(toPlayerId, [slug]))) return "failed";

  const { error } = await admin.from("cosmetic_gifts").insert({
    from_player_id: playerId,
    to_player_id: toPlayerId,
    cosmetic_slug: slug,
    note: note?.trim().slice(0, 140) || null,
  });
  if (error && !missing(error)) console.error("Could not note the gift", error);
  afterResponse(() =>
    notifyGift(playerId, toPlayerId, { slug, name: item.name }, note),
  );
  return "sent";
}

/**
 * A gift seen: the one whose row was opened (2026-12-25, the gift row
 * opens that gift's preview), or every unseen one when no id is given,
 * which is what an older app build still sends.
 */
export async function markGiftsSeen(playerId: string, giftId?: string): Promise<void> {
  if (!isSupabaseConfigured()) return;
  let seen = getSupabaseAdmin()
    .from("cosmetic_gifts")
    .update({ seen_at: new Date().toISOString() })
    .eq("to_player_id", playerId)
    .is("seen_at", null);
  if (giftId) seen = seen.eq("id", giftId);
  const { error } = await seen;
  if (error && !missing(error)) console.error("Could not mark gifts seen", error);
}

/**
 * Wear one cosmetic, or take a kind off (slug null). The shop's and the
 * locker's one door into the equip rules (equips.ts setEquip).
 */
export async function wearShopItem(
  playerId: string,
  kind: ShopKind,
  slug: string | null,
): Promise<boolean> {
  if (!(EQUIP_KINDS as readonly string[]).includes(kind)) return false;
  const outcome = await setEquip(playerId, kind as EquipKind, slug);
  return outcome === "equipped" || outcome === "cleared";
}

/** "Wear the set": every piece of a bundle you own, each in its slot. */
export async function wearBundle(
  playerId: string,
  bundleSlug: string,
): Promise<boolean> {
  const front = await shopFront(playerId);
  const bundle = front.bundles.find((entry) => entry.slug === bundleSlug);
  if (!bundle) return false;
  const bySlug = new Map(front.items.map((item) => [item.slug, item]));
  let any = false;
  for (const slug of bundle.items) {
    const item = bySlug.get(slug);
    if (!item?.owned) continue;
    if (await wearShopItem(playerId, item.kind, slug)) any = true;
  }
  return any;
}
