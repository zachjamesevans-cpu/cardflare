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
 * `seed` reshuffles ties, the same way every time for the same seed
 * (the Shuffle button that used it left the first screen 2026-12-25).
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
 * Every slug the featured drop shows directly: its own pieces and the
 * pieces of its sets. A tile under the drop never says NEW for these;
 * the drop right above it already does.
 */
export function featuredSlugs(
  drop: { items: string[]; bundles: string[] } | null,
  bundles: { slug: string; items: string[] }[],
): Set<string> {
  if (!drop) return new Set();
  return new Set([
    ...drop.items,
    ...bundles
      .filter((bundle) => drop.bundles.includes(bundle.slug))
      .flatMap((bundle) => bundle.items),
  ]);
}

/** The small word on a tile the player has not opened yet. */
export const NEW_TAG = "NEW";

/**
 * Whether a tile says NEW (2026-12-25). It used to be every piece of a
 * drop, so the grid under the featured drop said NEW a dozen times over
 * for the same things the drop showed. Now: new, not yours, not in the
 * featured drop above, and not opened on this device yet (`seen`, the
 * slugs whose sheet was opened here, kept per device and never cleared).
 */
export function showsNew(
  item: { slug: string; isNew: boolean; owned: boolean },
  featured: ReadonlySet<string>,
  seen: ReadonlySet<string> | null,
): boolean {
  /* Unknown until the device has said what it has seen: no tag yet,
     rather than a tag that appears and then goes. */
  if (!seen) return false;
  return item.isNew && !item.owned && !featured.has(item.slug) && !seen.has(item.slug);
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

/**
 * Has its release moment come (2026-12-16)? A cosmetic or a set can be
 * set live ahead of time with `release_at`; null means "as soon as it
 * is live". An unreadable moment counts as not yet, so a typo in the
 * console can never open the shop early.
 */
export function releasedBy(
  releaseAt: string | null | undefined,
  now: number | Date = Date.now(),
): boolean {
  if (!releaseAt) return true;
  const at = Date.parse(releaseAt);
  if (Number.isNaN(at)) return false;
  return at <= (typeof now === "number" ? now : now.getTime());
}

/**
 * On sale now: live, switched on in the shop (in_shop, absent on a set
 * and before its migration, which reads as on) and released. Price is
 * the caller's to ask: a free cosmetic is everybody's, not for sale.
 * Owners keep what they own whatever this says.
 */
export function onSaleNow(
  row: {
    status: string;
    in_shop?: boolean | null;
    release_at?: string | null;
  },
  now: number | Date = Date.now(),
): boolean {
  return (
    row.status === "live" && row.in_shop !== false && releasedBy(row.release_at, now)
  );
}

/** "-15%" from what it costs and what it would cost apart. */
export function savingLabel(price: number, fullPrice: number): string | null {
  if (fullPrice <= 0 || price >= fullPrice) return null;
  return `-${Math.round((1 - price / fullPrice) * 100)}%`;
}

/**
 * How a set's saving reads (2026-12-25): what it saves, in Embers, over
 * buying each piece on its own. The design audit: "-25%" beside two
 * prices never said which price it was off, or what it was off. The
 * tiles show no saving at all; the set's own sheet says it this way.
 */
export function setSavingLine(price: number, fullPrice: number): string | null {
  if (fullPrice <= 0 || price >= fullPrice) return null;
  return `Saves ${(fullPrice - price).toLocaleString("en-US")} Embers over buying each piece.`;
}

const plural = (count: number, word: string) =>
  `${count} ${word}${count === 1 ? "" : "s"}`;

/**
 * "Ends in 19 days"; hours only on the final day ("Ends in 5 hours"),
 * minutes only in the final hour; null once over. Days, not "12d 4h":
 * the design audit (2026-12-25) found the hours were noise three weeks
 * out.
 */
export function endsInLabel(endsAt: string | null, now = Date.now()): string | null {
  if (!endsAt) return null;
  const left = Date.parse(endsAt) - now;
  if (!(left > 0)) return null;
  const minutes = Math.floor(left / 60000);
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor(minutes / 60);
  if (days > 0) return `Ends in ${plural(days, "day")}`;
  if (hours > 0) return `Ends in ${plural(hours, "hour")}`;
  return `Ends in ${plural(Math.max(1, minutes), "minute")}`;
}

/* ---------------------------------------------------------------- */
/* Money prices (2026-12-03).                                         */
/* ---------------------------------------------------------------- */

/**
 * Embers buy anything; money buys SETS (2026-12-16). Embers are never
 * sold: they are earned trading and spent here, so there is one meaning
 * of the word. The founder (2026-12-03): "let people buy any cosmetic
 * with embers, but if they want to buy them outright with money they
 * can... so we don't have people buying embers and getting confused
 * about earned embers".
 *
 * Apple turned the first submission back (2026-12-16) because its
 * reviewer could not find six shared "price point" products, and the
 * founder: "it didn't feel super premium to click on the iap and it
 * said something like '.99 purchase'". So each set is now its own
 * product in App Store Connect, named for the set ("Inferno Set"), a
 * non-consumable Apple remembers for good, which makes Restore work. A
 * single piece is Embers only. A set is sold for money only once it has
 * its own product (`appleProductId` on shop_bundles), on both platforms
 * alike; Stripe charges the same price on the website.
 *
 * The six price-point products stay readable below for the TestFlight
 * purchases made with them before this; nothing sells through them now.
 */
export interface PricePoint {
  cents: number;
  label: string;
  /** The product in App Store Connect: the set's own, for a set. */
  appleProductId: string;
}

/** Every set's own product id starts with this. */
export const SET_PRODUCT_PREFIX = "gg.cardflare.app.set.";

/** Whether a product id is one set's own non-consumable. */
export function isSetProduct(productId: string | null | undefined): boolean {
  return (
    typeof productId === "string" &&
    productId.startsWith(SET_PRODUCT_PREFIX) &&
    /^[a-z0-9.]+$/.test(productId.slice(SET_PRODUCT_PREFIX.length))
  );
}

export const PRICE_POINTS: PricePoint[] = [
  { cents: 99, label: "$0.99", appleProductId: "gg.cardflare.app.cosmetic.099" },
  { cents: 199, label: "$1.99", appleProductId: "gg.cardflare.app.cosmetic.199" },
  { cents: 299, label: "$2.99", appleProductId: "gg.cardflare.app.cosmetic.299" },
  { cents: 499, label: "$4.99", appleProductId: "gg.cardflare.app.cosmetic.499" },
  { cents: 999, label: "$9.99", appleProductId: "gg.cardflare.app.cosmetic.999" },
  { cents: 1999, label: "$19.99", appleProductId: "gg.cardflare.app.cosmetic.1999" },
];

export function pricePoint(cents: number | null | undefined): PricePoint | null {
  if (!cents) return null;
  return PRICE_POINTS.find((point) => point.cents === cents) ?? null;
}

export function pricePointByProduct(productId: string): PricePoint | null {
  return PRICE_POINTS.find((point) => point.appleProductId === productId) ?? null;
}

/** The highest price point at or below `cents`, or the lowest one. */
export function snapToPricePoint(cents: number): PricePoint {
  let best = PRICE_POINTS[0];
  for (const point of PRICE_POINTS) if (point.cents <= cents) best = point;
  return best;
}

/**
 * What a set costs in money for you: its own price, on its own App
 * Store product, while you own none of it; null otherwise. Null too
 * for a set with no product yet: money buys only what Apple can name.
 * Owning any piece makes it Embers only (the Embers price already
 * drops by what you own), so a stale screen cannot sell a set twice.
 */
export function bundleMoneyFor(
  bundle: {
    priceCents: number | null;
    items: string[];
    appleProductId?: string | null;
  },
  owns: (slug: string) => boolean,
): PricePoint | null {
  if (!bundle.priceCents || !isSetProduct(bundle.appleProductId)) return null;
  if (bundle.items.some((slug) => owns(slug))) return null;
  const point = pricePoint(bundle.priceCents);
  return point ? { ...point, appleProductId: bundle.appleProductId as string } : null;
}

/**
 * "Get the rest" (2026-12-02): a set you own some, but not all, of.
 * `missing` are the pieces still to get, each bought outright on its
 * own; `have` are the ones you already own. Null when you own none of
 * it (buy the set) or all of it (owned).
 */
export function restOfSet<T extends { owned: boolean }>(
  pieces: T[],
): { missing: T[]; have: T[] } | null {
  const have = pieces.filter((piece) => piece.owned);
  const missing = pieces.filter((piece) => !piece.owned);
  if (have.length === 0 || missing.length === 0) return null;
  return { missing, have };
}

/* ---------------------------------------------------------------- */
/* Words.                                                            */
/* ---------------------------------------------------------------- */

export const SHOP_TITLE = "Shop";

export const FIND_YOUR_STYLE = "Find your style";
export const WEAR = "Wear";
export const WEARING = "Wearing";
export const TAKE_OFF = "Take off";
export const WEAR_SET = "Wear the set";
export const GIFT = "Gift";
export const OWNED = "Owned";

export function buyLabel(price: number): string {
  return `Buy for ${price.toLocaleString("en-US")}`;
}

/**
 * The gift row at the top of the shop, and the heading of the gift's
 * own preview (2026-12-25): one quiet row, the whole row the tap, no
 * Wear and no close button on the floor. The note and Wear live in the
 * preview it opens; once it has been opened it is seen for good and the
 * gift stays among what you own.
 */
export function giftedLine(from: string, name: string): string {
  return `${from} sent you ${name}`;
}

export function giftSentLine(to: string, name: string): string {
  return `Sent ${name} to ${to}`;
}

export function boughtLine(name: string): string {
  return `${name} is yours. Wear it now?`;
}

/** The money button: "Buy for $4.99". */
export function buyMoneyLabel(label: string): string {
  return `Buy for ${label}`;
}

/** The Embers button beside it: "600 Embers". */
export function embersLabel(price: number): string {
  return `${price.toLocaleString("en-US")} Embers`;
}

export const OR = "or";

/**
 * A price as tiles and sheets say it (2026-12-25): "450 Embers or
 * $9.99", or "450 Embers" when money cannot buy it. It used to read
 * "450 · $9.99 · -25%", and the design audit could not tell which
 * number was which.
 */
export function priceLine(price: number, moneyLabel?: string | null): string {
  return moneyLabel ? `${embersLabel(price)} ${OR} ${moneyLabel}` : embersLabel(price);
}

/* Every set on sale outside the drop, in its own row (2026-12-16). */
export const SETS = "Sets";

/* Restore (2026-12-16): sets bought on the App Store, handed back. */
export const RESTORE_PURCHASES = "Restore purchases";
export const RESTORE_NOTE =
  "Sets you bought on the App Store come back to this account.";
export const RESTORE_NONE = "Nothing to restore.";

/** "Restored 2 sets." */
export function restoredLine(count: number): string {
  return count === 1 ? "Restored 1 set." : `Restored ${count} sets.`;
}

/** A part-owned set's money half: each missing piece on its own. */
export const GET_THE_REST = "Get the rest";

/** One missing piece's money button: "Inferno · $4.99". */
export function restPieceLabel(name: string, label: string): string {
  return `${name} · ${label}`;
}

/** "You already have Lava Cracks." / "...have Inferno and Lava Cracks." */
export function alreadyHaveLine(names: string[]): string {
  const list =
    names.length <= 1
      ? (names[0] ?? "")
      : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
  return `You already have ${list}.`;
}

/**
 * The money buy ended on an older purchase instead: StoreKit handed
 * back one paid earlier and never confirmed, and it has just been
 * handed over. Nothing new was charged.
 */
export const EARLIER_CAME_THROUGH = "Your earlier purchase just came through.";

/** Back from Stripe before the webhook has handed it over. */
export function onItsWayLine(name: string): string {
  return `${name} is on its way. It is ready to wear in a few seconds.`;
}

export const REFRESH = "Refresh";

/*
 * The welcome popup (2026-12-05): every new account starts with enough
 * Embers for its first card border, said once, the first time that
 * player opens the shop (welcome-notes.ts). The founder: no em dashes,
 * they "make things clearly look AI".
 */
export const WELCOME_TITLE = "Welcome to CardFlare";

export function welcomeAmountLine(amount: number): string {
  return `+${amount} Embers`;
}

export function welcomeBody(amount: number): string {
  return `Here's ${amount} Embers on us, enough for your first border. Earn more by trading.`;
}

export const WELCOME_START = "Start shopping";

/**
 * Gifting's door (2026-12-05): two weeks old and a store check-in
 * (since 2026-12-03, when trades stopped paying), so new accounts
 * cannot pool their welcome gifts (ember-rules.ts, mayGift).
 * Under the Gift button while it is off, and the "too-new" answer.
 */
export const GIFT_LOCKED =
  "Gifting opens once your account is 2 weeks old and you've checked in at a card store.";

/* Words the shop's screens share, added with the website's /shop. */

export const TO_SPEND = "to spend";

/**
 * The balance, compact: one page, no tabs, and the balance a flame and
 * a number in the title row (2026-12-03, the founder: "move the balance
 * thing somewhere better"). This is what a screen reader says for it.
 */
export function toSpendLabel(balance: number): string {
  return `${balance.toLocaleString("en-US")} Embers ${TO_SPEND}`;
}
export const ALL = "All";
export const NONE = "None";
export const DISMISS = "Dismiss";
export const TRY_IT_ON = "Try it on";
export const PREVIEW_NOTE =
  "Just this, without the rest of your look. Nothing changes until you wear it.";
/** Tapping a preview's card opens it full screen. */
export const ZOOM_CARD = "View full screen";

/**
 * Whether Try it on shows the card alone. The founder (2026-12-06):
 * opening a card border showed his picture next to the card; a border
 * is worn by the card and nothing else, so the card is all there is to
 * see - bigger, in the middle. Every other kind keeps the whole look.
 */
export function previewsCardOnly(kind: ShopKind): boolean {
  return kind === "border";
}
export const IN_THIS_SET = "In this set";
export const NOTHING_HERE = "Nothing here yet.";
export const FIND_ONE = "Find one in the shop";
export const NOT_ENOUGH =
  "Not enough Embers for that yet. Buy it outright, or earn more by checking in at your store.";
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
  return `Unlocks at ${earned.toLocaleString("en-US")} earned Embers. Earn them checking in at card stores.`;
}

/* Words for paying with money (StoreKit in the app, Stripe on the web). */

export const PAY_UNAVAILABLE = "Paying with money isn't available on this device yet.";
export const PAY_PENDING =
  "Waiting on Apple to approve it. It is yours to wear when it does.";
export const PAY_UNCONFIRMED =
  "Paid. We could not confirm it yet; it is yours to wear the next time you open the shop.";
/** Charged, and it can never be honoured as asked (the app's 400). */
export const PAY_SUPPORT =
  "Paid, but we could not add it. Contact support and we will put it right.";
