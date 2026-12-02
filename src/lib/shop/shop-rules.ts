/**
 * The shop's rules and words, shared by the website and the app
 * (2026-12-03). Twinned word for word at mobile/src/shop-rules.ts.
 *
 * The founder: "i think our shop should work like discord for
 * cosmetics", with packs, and Embers bought in the app. Pure: no
 * server, no React, so both platforms and the tests read the same.
 */

export type Rarity = "common" | "uncommon" | "rare" | "epic" | "legendary";

export const RARITY_LABEL: Record<Rarity, string> = {
  common: "Common",
  uncommon: "Uncommon",
  rare: "Rare",
  epic: "Epic",
  legendary: "Legendary",
};

/** The kinds the shop sells, in the order its filter chips show them. */
export const SHOP_KINDS = [
  "ring",
  "aura",
  "border",
  "scene",
  "background",
  "pattern",
  "animation",
  "nameplate",
  "title",
  "badge",
] as const;
export type ShopKind = (typeof SHOP_KINDS)[number];

/** What each kind is called on a chip and a tile. */
export const KIND_LABEL: Record<ShopKind, string> = {
  ring: "Rings",
  aura: "Auras",
  border: "Card borders",
  scene: "Scenes",
  background: "Showcase backgrounds",
  pattern: "Holo patterns",
  animation: "Card animations",
  nameplate: "Name styles",
  title: "Titles",
  badge: "Badges",
};

/** One of a kind, for a tile's small line: "Ring", "Scene". */
export const KIND_SINGULAR: Record<ShopKind, string> = {
  ring: "Ring",
  aura: "Aura",
  border: "Card border",
  scene: "Scene",
  background: "Showcase background",
  pattern: "Holo pattern",
  animation: "Card animation",
  nameplate: "Name style",
  title: "Title",
  badge: "Badge",
};

export type ShopSort = "for-you" | "new" | "price-low" | "price-high" | "rarity";

export const SORT_LABEL: Record<ShopSort, string> = {
  "for-you": "For you",
  new: "Newest",
  "price-low": "Price: low to high",
  "price-high": "Price: high to low",
  rarity: "Rarest first",
};

const RARITY_RANK: Record<Rarity, number> = {
  common: 0,
  uncommon: 1,
  rare: 2,
  epic: 3,
  legendary: 4,
};

/** The slice of an item the sort reads. */
export interface Sortable {
  slug: string;
  price: number;
  rarity: Rarity;
  owned: boolean;
  wished: boolean;
  isNew: boolean;
  sortOrder: number;
}

/**
 * The grid's order. "For you" puts the wishlist first, then what is
 * new, then what you do not own yet; owned things sink to the end.
 * `seed` reshuffles ties for the Shuffle button, the same way every
 * time for the same seed.
 */
export function sortItems<T extends Sortable>(
  items: T[],
  sort: ShopSort,
  seed = 0,
): T[] {
  const jitter = (slug: string) => {
    let hash = seed * 2654435761;
    for (let i = 0; i < slug.length; i += 1)
      hash = (hash * 31 + slug.charCodeAt(i)) | 0;
    return hash;
  };
  const copy = [...items];
  copy.sort((a, b) => {
    switch (sort) {
      case "new":
        return Number(b.isNew) - Number(a.isNew) || a.sortOrder - b.sortOrder;
      case "price-low":
        return a.price - b.price || a.slug.localeCompare(b.slug);
      case "price-high":
        return b.price - a.price || a.slug.localeCompare(b.slug);
      case "rarity":
        return RARITY_RANK[b.rarity] - RARITY_RANK[a.rarity] || b.price - a.price;
      default:
        return (
          Number(a.owned) - Number(b.owned) ||
          Number(b.wished) - Number(a.wished) ||
          Number(b.isNew) - Number(a.isNew) ||
          (seed ? jitter(a.slug) - jitter(b.slug) : a.sortOrder - b.sortOrder)
        );
    }
  });
  return copy;
}

/**
 * What a bundle costs you: its price, less what you already own of it,
 * at the bundle's own rate. Owning half a set halves what is left to
 * pay, like Discord. Never below 1 while anything is left to own.
 */
export function bundlePriceFor(
  bundle: { price: number; items: string[] },
  itemPrice: (slug: string) => number,
  owns: (slug: string) => boolean,
): { price: number; fullPrice: number; left: number } {
  const fullPrice = bundle.items.reduce((sum, slug) => sum + itemPrice(slug), 0);
  const unowned = bundle.items.filter((slug) => !owns(slug));
  if (unowned.length === 0) return { price: 0, fullPrice, left: 0 };
  const unownedFull = unowned.reduce((sum, slug) => sum + itemPrice(slug), 0);
  const rate = fullPrice > 0 ? bundle.price / fullPrice : 1;
  return {
    price: Math.max(1, Math.round(unownedFull * rate)),
    fullPrice: unownedFull,
    left: unowned.length,
  };
}

/** "-15%" from what it costs and what it would cost apart. */
export function savingLabel(price: number, fullPrice: number): string | null {
  if (fullPrice <= 0 || price >= fullPrice) return null;
  return `-${Math.round((1 - price / fullPrice) * 100)}%`;
}

/** "3pc" — a bundle's size, the way Discord's tiles say it. */
export function bundleSize(count: number): string {
  return `${count}pc`;
}

/** "Ends in 12d 4h", "Ends in 3h 20m", "Ends in 45m"; null once over. */
export function endsInLabel(endsAt: string | null, now = Date.now()): string | null {
  if (!endsAt) return null;
  const left = Date.parse(endsAt) - now;
  if (!(left > 0)) return null;
  const minutes = Math.floor(left / 60000);
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor((minutes % 1440) / 60);
  if (days > 0) return `Ends in ${days}d ${hours}h`;
  if (hours > 0) return `Ends in ${hours}h ${minutes % 60}m`;
  return `Ends in ${Math.max(1, minutes)}m`;
}

/* ---------------------------------------------------------------- */
/* Embers for money.                                                 */
/* ---------------------------------------------------------------- */

/**
 * The Embers bundles. Bigger ones carry a bonus. Bought Embers go to
 * the spendable balance only, never the badge: the badge says how much
 * someone has TRADED, and money cannot buy that.
 */
export interface EmberPack {
  id: string;
  embers: number;
  /** Embers on top of the base rate, shown as "+50 bonus". */
  bonus: number;
  /** US cents, for the website's checkout. Apple prices its own. */
  priceCents: number;
  /** What the website shows; the app shows the App Store's own string. */
  priceLabel: string;
  /** The consumable product created in App Store Connect. */
  appleProductId: string;
}

export const EMBER_PACKS: EmberPack[] = [
  {
    id: "embers-100",
    embers: 100,
    bonus: 0,
    priceCents: 99,
    priceLabel: "$0.99",
    appleProductId: "gg.cardflare.app.embers.100",
  },
  {
    id: "embers-550",
    embers: 550,
    bonus: 50,
    priceCents: 499,
    priceLabel: "$4.99",
    appleProductId: "gg.cardflare.app.embers.550",
  },
  {
    id: "embers-1200",
    embers: 1200,
    bonus: 200,
    priceCents: 999,
    priceLabel: "$9.99",
    appleProductId: "gg.cardflare.app.embers.1200",
  },
  {
    id: "embers-2600",
    embers: 2600,
    bonus: 600,
    priceCents: 1999,
    priceLabel: "$19.99",
    appleProductId: "gg.cardflare.app.embers.2600",
  },
];

export function emberPackById(id: string): EmberPack | null {
  return EMBER_PACKS.find((pack) => pack.id === id) ?? null;
}

export function emberPackByProduct(productId: string): EmberPack | null {
  return EMBER_PACKS.find((pack) => pack.appleProductId === productId) ?? null;
}

/* ---------------------------------------------------------------- */
/* Words.                                                            */
/* ---------------------------------------------------------------- */

export const SHOP_TITLE = "Shop";
export const SHOP_TABS = ["Shop", "Packs", "Locker", "Embers"] as const;
export type ShopTab = (typeof SHOP_TABS)[number];

export const FIND_YOUR_STYLE = "Find your style";
export const SHUFFLE = "Shuffle";
export const WEAR = "Wear";
export const WEARING = "Wearing";
export const TAKE_OFF = "Take off";
export const WEAR_SET = "Wear the set";
export const GIFT = "Gift";
export const OWNED = "Owned";
export const BOUGHT_EMBERS_NOTE =
  "Bought Embers are for the shop. Your badge only counts Embers you earn trading.";

export function buyLabel(price: number): string {
  return `Buy for ${price.toLocaleString("en-US")}`;
}

export function giftedLine(from: string, name: string): string {
  return `${from} sent you ${name}`;
}

export function giftSentLine(to: string, name: string): string {
  return `Sent ${name} to ${to}`;
}

export function boughtLine(name: string): string {
  return `${name} is yours. Wear it now?`;
}

export function embersAddedLine(embers: number): string {
  return `+${embers.toLocaleString("en-US")} Embers added`;
}

/* Words the shop's screens share, added with the website's /shop. */

export const TO_SPEND = "to spend";
export const ALL = "All";
export const NONE = "None";
export const DISMISS = "Dismiss";
export const TRY_IT_ON = "Try it on";
export const PREVIEW_NOTE = "A preview on you. Nothing changes until you wear it.";
export const IN_THIS_SET = "In this set";
export const FIND_YOUR_STYLE_INFO =
  "Everything on sale. Tap one to try it on you. The heart keeps it on your wishlist.";
export const NOTHING_HERE = "Nothing here yet.";
export const FIND_ONE = "Find one in the shop";
export const LOCKER_INTRO = "Tap to wear it. It saves as you tap.";
export const PACKS_INTRO =
  "Sealed packs of cosmetics, opened like the real thing. Your first one was on the house.";
export const EMBERS_INTRO = "Top up your Embers to spend in the shop.";
export const GET_EMBERS = "Get Embers";
export const NOT_ENOUGH = "Not enough Embers for that yet.";
export const TRY_AGAIN = "That did not go through. Try again in a moment.";
export const NOT_FOR_SALE = "That is not for sale any more.";
export const ADD_WISH = "Add to wishlist";
export const REMOVE_WISH = "Remove from wishlist";
export const GIFT_TO = "Who is it for?";
export const GIFT_NOTE = "Add a note (optional)";
export const SEND_GIFT = "Send gift";
export const THEY_OWN_IT = "They already have that one.";
export const CANNOT_GIFT = "You cannot send that to them.";

export function lockedLine(earned: number): string {
  return `Unlocks at ${earned.toLocaleString("en-US")} earned Embers. Earn them trading.`;
}

export function bonusLabel(bonus: number): string {
  return `+${bonus.toLocaleString("en-US")} bonus`;
}

/* Words the app's Embers tab adds (StoreKit). */

export const EMBERS_UNAVAILABLE = "Buying Embers isn't available on this device yet.";
export const EMBERS_PENDING =
  "Waiting on Apple to approve it. Your Embers land when it does.";
export const EMBERS_UNCONFIRMED =
  "Paid. We could not confirm it yet; your Embers land the next time you open the shop.";
