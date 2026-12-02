import type {
  GiftOutcome,
  PackPull,
  PackSeries,
  SealedPack,
  ShopBundle,
  ShopBuyOutcome,
  ShopFront,
  ShopGift,
  ShopItem,
} from "../api";
import { PEOPLE } from "./demo-people";
import {
  bundleMoneyFor,
  bundlePriceFor,
  pricePoint,
  type PricePoint,
  type Rarity,
  type ShopKind,
} from "../shop-rules";
import { shippedRingArt } from "../wrap-rings";

/**
 * The shop in demo mode (2026-12-03). The founder shows the app off in
 * person and wants EVERYTHING on show: "in demo mode i get everything to
 * show off how it all works". So the floor is made up here, on the
 * phone, and nothing in it ever leaves it:
 *
 * - the Fire & Ice drop, with the Inferno and Frost sets and two
 *   singles, at the prices and rarities of the real launch migration
 *   (supabase/migrations/20261203090000_shop_overhaul.sql);
 * - a broad grid of live cosmetics across every kind, each one a slug
 *   with art in cosmetic-art.css, so every tile draws;
 * - 25,000 Embers, a gift from Maya waiting, a few hearts;
 * - you OWN everything except the Fire & Ice pieces, so the Buy flow
 *   can be shown. Buying works and deducts here; wearing works and is
 *   laid over your real profile by demo-server.ts (`wornHere`);
 * - every cosmetic and set also has its money price, as the money
 *   migration sets them (20261203150000_money_prices.sql), and buying
 *   outright succeeds on the spot: demo never opens StoreKit.
 */

type Row = [slug: string, kind: ShopKind, name: string, price: number, rarity: Rarity, description: string];

const DROP = "fire-and-ice";

/** The launch drop, as the migration seeds it. */
const FIRE_AND_ICE: Row[] = [
  ["ring-inferno", "ring", "Inferno", 600, "epic", "Molten flame wrapped around your picture, white-hot at the core."],
  ["aura-sparks", "aura", "Sparks", 450, "rare", "Sparks and embers rising off you."],
  ["border-lava-cracks", "border", "Lava Cracks", 500, "epic", "Black stone, split open, glowing underneath."],
  ["scene-falling-embers", "scene", "Falling Embers", 700, "legendary", "Embers drifting down behind your whole profile."],
  ["ring-frozen", "ring", "Frozen", 600, "epic", "Crystal facets catching cold light."],
  ["aura-snow", "aura", "Snow", 450, "rare", "Snow drifting slowly around you."],
  ["border-ice", "border", "Ice", 500, "epic", "Frost creeping in from every corner."],
  ["scene-snow", "scene", "Snow", 700, "legendary", "A quiet snowfall behind your whole profile."],
  ["border-holographic-chrome", "border", "Holographic Chrome", 900, "legendary", "Mirror metal with a rainbow sweeping across it."],
  ["pattern-cracked-ice", "pattern", "Cracked Ice", 400, "rare", "Shattered-glass foil, throwing prisms."],
];
/* For sale at launch (20261203170000 in_shop): the ring, border and
   scene of each set. Everything else is yours in demo, in the Locker,
   and off the shop floor, as the founder's own account has it. */
const ON_SALE = new Set([
  "ring-inferno",
  "border-lava-cracks",
  "scene-falling-embers",
  "ring-frozen",
  "border-ice",
  "scene-snow",
]);
const DROP_SLUGS = ON_SALE;
const IN_DROP = ON_SALE;

/** The rest of the floor: real catalogue slugs, every kind. */
const FLOOR: Row[] = [
  ["ring-galaxy", "ring", "Galaxy", 850, "legendary", "A slow purple and blue nebula."],
  ["ring-aurora", "ring", "Aurora", 400, "rare", "Green and blue, slowly shifting."],
  ["ring-sakura", "ring", "Sakura", 150, "common", "Petals drifting around the picture."],
  ["ring-electric", "ring", "Electric", 600, "epic", "Small lightning arcs around the rim."],
  ["ring-gold-foil", "ring", "Gold Foil", 250, "uncommon", "Reflective gold, catching the light."],
  ["ring-black-flame", "ring", "Black Flame", 850, "legendary", "Flame in black, for the quietly frightening."],
  ["ring-crown", "ring", "Crown", 400, "rare", "A little crown above the picture."],
  ["ring-vaporwave", "ring", "Vaporwave", 150, "common", "Pink and cyan glow."],
  ["ring-diamond", "ring", "Diamond", 600, "epic", "Crystal facets catching the light."],
  ["aura-hearts", "aura", "Hearts", 850, "legendary", "Small hearts floating up around your picture."],
  ["aura-sakura", "aura", "Sakura", 400, "rare", "Petals drifting around your picture."],
  ["aura-stars", "aura", "Stars", 150, "common", "Stars in slow orbit."],
  ["aura-bubbles", "aura", "Bubbles", 600, "epic", "Bubbles wobbling upward."],
  ["aura-static", "aura", "Static", 250, "uncommon", "Little arcs jumping now and then."],
  ["aura-holo-shards", "aura", "Holo Shards", 850, "legendary", "Shards of foil catching the light."],
  ["border-galaxy", "border", "Galaxy", 250, "uncommon", "Deep space wrapped around the card."],
  ["border-aurora", "border", "Aurora", 850, "legendary", "Green and blue, slowly shifting."],
  ["border-gold-filigree", "border", "Gold Filigree", 400, "rare", "Playing-card scrollwork."],
  ["border-neon-pink", "border", "Neon Pink", 150, "common", "A pink tube, lit."],
  ["border-cosmic-flame", "border", "Cosmic Flame", 600, "epic", "Flame in the colours of deep space."],
  ["border-circuit-board", "border", "Circuit Board", 250, "uncommon", "Traces and solder points."],
  ["border-rainbow", "border", "Rainbow", 850, "legendary", "The whole spectrum, edge to edge."],
  ["border-obsidian", "border", "Obsidian", 400, "rare", "Black glass with a hard shine."],
  ["scene-shooting-stars", "scene", "Shooting Stars", 150, "common", "Streaks across the background."],
  ["scene-sakura-petals", "scene", "Sakura Petals", 600, "epic", "Petals drifting across."],
  ["scene-aurora", "scene", "Aurora", 250, "uncommon", "Green and blue across the top."],
  ["scene-lightning-flashes", "scene", "Lightning Flashes", 850, "legendary", "The page lights, occasionally."],
  ["scene-galaxy-particles", "scene", "Galaxy Particles", 400, "rare", "Dust moving slowly."],
  ["scene-floating-holo-shards", "scene", "Floating Holo Shards", 150, "common", "Foil fragments, turning."],
  ["bg-galaxy", "background", "Galaxy", 150, "common", "Deep space and colour."],
  ["bg-neon-city", "background", "Neon City", 600, "epic", "Signs in the rain."],
  ["bg-sakura-garden", "background", "Sakura Garden", 250, "uncommon", "Blossom and quiet."],
  ["bg-underwater", "background", "Underwater", 850, "legendary", "Light coming down through water."],
  ["bg-vaporwave-grid", "background", "Vaporwave Grid", 400, "rare", "Pink horizon, endless grid."],
  ["bg-gold-luxury", "background", "Gold Luxury", 150, "common", "Deep black and warm metal."],
  ["pattern-galaxy", "pattern", "Galaxy", 400, "rare", "Deep and starry."],
  ["pattern-prism", "pattern", "Prism", 150, "common", "Two rainbows crossing."],
  ["pattern-sakura-petals", "pattern", "Sakura Petals", 600, "epic", "Petals across the face."],
  ["pattern-gold-flecks", "pattern", "Gold Flecks", 250, "uncommon", "Warm metal, scattered."],
  ["pattern-oil-slick", "pattern", "Oil Slick", 850, "legendary", "Iridescent, unpredictable."],
  ["pattern-secret-rare", "pattern", "Secret Rare", 400, "rare", "Diagonal rainbow streaks."],
  ["anim-ember-sparks", "animation", "Ember Sparks", 850, "legendary", "Sparks rising off the card."],
  ["anim-floating-stars", "animation", "Floating Stars", 400, "rare", "Stars rising slowly."],
  ["anim-holo-flare", "animation", "Holo Flare", 150, "common", "A flare travelling the face."],
  ["anim-electric-arcs", "animation", "Electric Arcs", 600, "epic", "Arcs jumping the edges."],
  ["anim-sakura-petals", "animation", "Sakura Petals", 250, "uncommon", "Petals drifting past."],
  ["anim-light-sweep", "animation", "Light Sweep", 850, "legendary", "A bar of light crossing."],
  ["name-holographic-name", "nameplate", "Holographic", 850, "legendary", "Every colour, shifting."],
  ["name-gold-name", "nameplate", "Gold", 400, "rare", "Your name in warm metal."],
  ["name-flame-name", "nameplate", "Flame", 150, "common", "Your name on fire."],
  ["name-ice-name", "nameplate", "Ice", 600, "epic", "Your name in frost."],
  ["name-glitch-name", "nameplate", "Glitch", 250, "uncommon", "Your name, occasionally displaced."],
  ["name-gradient-name", "nameplate", "Gradient", 850, "legendary", "Two colours, blended."],
  ["title-collector", "title", "Collector", 150, "common", "For the ones who keep everything."],
  ["title-closer", "title", "Closer", 600, "epic", "For the ones who finish trades."],
  ["title-regular", "title", "Regular", 250, "uncommon", "For the ones always at the counter."],
  ["badge-early-adopter", "badge", "Early Adopter", 150, "common", "Signed up in the first season."],
  ["badge-100-trades", "badge", "100 Trades", 600, "epic", "One hundred confirmed."],
  ["badge-vendor", "badge", "Vendor", 250, "uncommon", "Sells at shows."],
  ["badge-500-trades", "badge", "500 Trades", 850, "legendary", "Five hundred confirmed."],
];

/** Money prices by kind, in cents, as the money migration sets them. */
const KIND_CENTS: Record<ShopKind, number> = {
  ring: 499,
  scene: 499,
  aura: 299,
  border: 299,
  background: 299,
  pattern: 199,
  animation: 199,
  nameplate: 199,
  title: 99,
  badge: 99,
};
const CENTS_OVERRIDE: Record<string, number> = { "border-holographic-chrome": 499 };
const centsOf = (slug: string, kind: ShopKind) => CENTS_OVERRIDE[slug] ?? KIND_CENTS[kind];

const BUNDLES = [
  {
    slug: "inferno-set",
    name: "Flame-Flame Collection",
    tagline: "Ring, card border and scene. Everything on fire.",
    items: ["ring-inferno", "border-lava-cracks", "scene-falling-embers"],
    price: 1500,
    priceCents: 999,
  },
  {
    slug: "frost-set",
    name: "Frost Collection",
    tagline: "Ring, card border and scene. Everything frozen.",
    items: ["ring-frozen", "border-ice", "scene-snow"],
    price: 1500,
    priceCents: 999,
  },
];

const ROWS: Row[] = [...FIRE_AND_ICE, ...FLOOR];
const ROW_BY_SLUG = new Map(ROWS.map((row) => [row[0], row]));

/* --- The session's state -------------------------------------------- */

let balance = 25_000;
const bought = new Set<string>();
const wished = new Set<string>(["ring-galaxy", "border-holographic-chrome", "scene-aurora"]);
let giftsSeen = false;

const owns = (slug: string) => !DROP_SLUGS.has(slug) || bought.has(slug);

/** Whether demo mode counts this slug as yours (the customize overlay asks). */
export function demoOwns(slug: string): boolean {
  return owns(slug);
}

/** The Embers balance demo mode shows, for the profile's own number. */
export function demoBalance(): number {
  return balance;
}

const GIFT: ShopGift = {
  id: "demo-gift-maya",
  fromName: PEOPLE.maya.displayName,
  slug: "ring-sakura",
  name: "Sakura",
  note: "Thanks for the trade last night!",
  at: new Date(Date.now() - 1000 * 60 * 40).toISOString(),
};

function itemOf(row: Row, index: number, worn: Record<string, string | null>): ShopItem {
  const [slug, kind, name, price, rarity, description] = row;
  return {
    slug,
    kind,
    name,
    description,
    price,
    rarity,
    owned: owns(slug),
    wished: wished.has(slug),
    worn: worn[kind] === slug,
    /* As the migration has it: the two sets' pieces carry the drop, the
       two singles are sold beside it with no drop of their own. */
    isNew: IN_DROP.has(slug),
    dropSlug: IN_DROP.has(slug) ? DROP : null,
    sortOrder: index,
    requiresEarned: null,
    money: pricePoint(centsOf(slug, kind)),
    /* Inferno and Frozen are drawings, as the wrap-rings migration
       makes them; the rest are catalogue art drawn by slug. */
    art: shippedRingArt(slug),
  };
}

function bundleOf(bundle: (typeof BUNDLES)[number]): ShopBundle {
  const priced = bundlePriceFor(
    bundle,
    (slug) => ROW_BY_SLUG.get(slug)?.[3] ?? 0,
    owns,
  );
  return {
    slug: bundle.slug,
    name: bundle.name,
    tagline: bundle.tagline,
    dropSlug: DROP,
    items: bundle.items,
    price: priced.price,
    fullPrice: priced.fullPrice,
    owned: priced.left === 0,
    money: bundleMoneyFor(
      bundle,
      (slug) => {
        const row = ROW_BY_SLUG.get(slug);
        return row ? centsOf(slug, row[1]) : 0;
      },
      owns,
    ),
  };
}

/** A cosmetic the real account owns or wears, from its own reads. */
export interface DemoExtra {
  slug: string;
  kind: string;
  name: string;
  description: string;
}

const isShopKind = (kind: string): kind is ShopKind =>
  ["ring", "aura", "border", "scene", "background", "pattern", "animation", "nameplate", "title", "badge"].includes(kind);

/**
 * The whole floor, with what you wear laid on it. `extras` are what the
 * real account owns beyond demo's own catalogue (the wardrobe and the
 * profile it read), so what you actually wear still shows in the Locker.
 */
export function demoShopFront(
  worn: Record<string, string | null>,
  extras: DemoExtra[] = [],
): ShopFront {
  const items = ROWS.map((row, index) => itemOf(row, index, worn));
  const own: ShopItem[] = extras.flatMap((extra, index) =>
    isShopKind(extra.kind) && !ROW_BY_SLUG.has(extra.slug)
      ? [
          {
            ...itemOf([extra.slug, extra.kind, extra.name, 0, "common", extra.description], ROWS.length + index, worn),
            owned: true,
          },
        ]
      : [],
  );
  const singles = items.filter((item) => item.dropSlug === DROP);
  return {
    balance,
    earned: 3_120,
    drop: {
      slug: DROP,
      name: "Fire & Ice",
      tagline: "Molten or frozen. Pick a side, or wear both.",
      endsAt: "2027-01-15T00:00:00.000Z",
      bundles: BUNDLES.map((bundle) => bundle.slug),
      items: singles.map((item) => item.slug),
    },
    bundles: BUNDLES.map(bundleOf),
    /* Only the six are on sale; the rest stay owned, in the Locker. */
    items: items.filter((item) => ON_SALE.has(item.slug)),
    locker: [...items.filter((item) => item.owned), ...own],
    gifts: giftsSeen ? [] : [GIFT],
  };
}

/**
 * The shop's price for one of the six on sale, or null: the showcase
 * Dress view's lock and buy bar read it through the customize overlay
 * (demo-server.ts), so Ice and Lava Cracks show there locked and buy
 * there as they do in the shop.
 */
export function demoShelf(slug: string): { price: number; money: PricePoint | null } | null {
  const row = ROW_BY_SLUG.get(slug);
  if (!row || !ON_SALE.has(slug)) return null;
  return { price: row[3], money: pricePoint(centsOf(slug, row[1])) };
}

/** The six on sale, for a wardrobe read that is missing any of them. */
export function demoOnSale(): { slug: string; kind: ShopKind; name: string; description: string }[] {
  return FIRE_AND_ICE.filter((row) => ON_SALE.has(row[0])).map(([slug, kind, name, , , description]) => ({
    slug,
    kind,
    name,
    description,
  }));
}

export function demoShopBuy(slug: string): ShopBuyOutcome {
  const row = ROW_BY_SLUG.get(slug);
  if (!row) return "not-for-sale";
  if (owns(slug)) return "owned";
  if (balance < row[3]) return "too-expensive";
  balance -= row[3];
  bought.add(slug);
  return "bought";
}

export function demoShopBuyBundle(slug: string): ShopBuyOutcome {
  const bundle = BUNDLES.find((entry) => entry.slug === slug);
  if (!bundle) return "not-for-sale";
  const shaped = bundleOf(bundle);
  if (shaped.owned) return "owned";
  if (balance < shaped.price) return "too-expensive";
  balance -= shaped.price;
  for (const piece of bundle.items) bought.add(piece);
  return "bought";
}

/** The pieces of a bundle you own, by kind, for "Wear the set". */
export function demoBundlePieces(slug: string): [ShopKind, string][] {
  const bundle = BUNDLES.find((entry) => entry.slug === slug);
  if (!bundle) return [];
  return bundle.items.flatMap((piece) => {
    const row = ROW_BY_SLUG.get(piece);
    return row && owns(piece) ? [[row[1], piece] as [ShopKind, string]] : [];
  });
}

export function demoShopWish(slug: string, on: boolean): boolean {
  if (on) wished.add(slug);
  else wished.delete(slug);
  return on;
}

export function demoShopGift(slug: string): GiftOutcome {
  const row = ROW_BY_SLUG.get(slug);
  if (!row) return "not-for-sale";
  if (balance < row[3]) return "too-expensive";
  balance -= row[3];
  return "sent";
}

export function demoGiftsSeen(): void {
  giftsSeen = true;
}

/**
 * A cosmetic or set bought outright in demo: instant, no StoreKit, no
 * Embers spent. Answers the slugs handed over, as the server does.
 */
export function demoBuyWithMoney(target: { slug?: string; bundle?: string }): string[] | null {
  if (target.bundle) {
    const bundle = BUNDLES.find((entry) => entry.slug === target.bundle);
    if (!bundle) return null;
    const handed = bundle.items.filter((piece) => !owns(piece));
    for (const piece of handed) bought.add(piece);
    return handed;
  }
  const slug = target.slug ?? "";
  if (!ROW_BY_SLUG.has(slug)) return null;
  if (owns(slug)) return [];
  bought.add(slug);
  return [slug];
}

/* --- Packs: sealed ones to tear open, as many as you like ---------- */

let packCounter = 0;
const sealed: SealedPack[] = [];

function addPack(series: string): void {
  packCounter += 1;
  sealed.push({ id: `demo-pack-${packCounter}`, series, source: "demo" });
}

/** A set to sell when the real catalogue has none to show. */
const DEMO_SERIES: PackSeries = {
  id: "demo-fire-and-ice",
  name: "Fire & Ice",
  setNumber: 1,
  priceEmbers: 500,
  slots: 3,
  odds: [
    { rarity: "common", slugs: ["ring-sakura", "aura-bubbles", "pattern-prism"], percent: 50 },
    { rarity: "rare", slugs: ["aura-sparks", "aura-snow", "pattern-cracked-ice"], percent: 30 },
    { rarity: "epic", slugs: ["ring-inferno", "ring-frozen", "border-ice", "border-lava-cracks"], percent: 15 },
    { rarity: "legendary", slugs: ["scene-falling-embers", "scene-snow", "border-holographic-chrome"], percent: 5 },
  ],
  names: Object.fromEntries(ROWS.map((row) => [row[0], row[2]])),
};

let seriesSeen: PackSeries[] = [];

/** The packs read, laid over: demo's own sealed packs, and a set if none. */
export function demoPacks(real: { series?: PackSeries[]; packs?: SealedPack[] } | null): {
  series: PackSeries[];
  packs: SealedPack[];
} {
  const series = real?.series?.length ? real.series : [DEMO_SERIES];
  seriesSeen = series;
  if (sealed.length === 0) {
    for (const each of series) {
      addPack(each.id);
      addPack(each.id);
    }
  }
  return { series, packs: [...sealed] };
}

export function demoBuyPack(series: string): { packs: SealedPack[] } | null {
  const found = seriesSeen.find((each) => each.id === series) ?? (series === DEMO_SERIES.id ? DEMO_SERIES : null);
  if (!found) return null;
  if (balance < found.priceEmbers) return null;
  balance -= found.priceEmbers;
  addPack(series);
  return { packs: [...sealed] };
}

export function demoOpenPack(packId: string): { series: string; pulls: PackPull[]; packs: SealedPack[] } | null {
  const at = sealed.findIndex((pack) => pack.id === packId);
  if (at === -1) return null;
  const [pack] = sealed.splice(at, 1);
  const series = seriesSeen.find((each) => each.id === pack.series) ?? DEMO_SERIES;
  const pulls: PackPull[] = [];
  for (let slot = 0; slot < Math.max(1, series.slots); slot += 1) {
    /* The last slot always lands rare or better: the pack's crescendo. */
    const pool = slot === series.slots - 1 ? series.odds.filter((o) => o.rarity !== "common" && o.slugs.length) : series.odds.filter((o) => o.slugs.length);
    const total = pool.reduce((sum, odds) => sum + odds.percent, 0);
    let roll = Math.random() * total;
    const tier = pool.find((odds) => (roll -= odds.percent) <= 0) ?? pool[pool.length - 1];
    if (!tier) continue;
    const slug = tier.slugs[Math.floor(Math.random() * tier.slugs.length)];
    const duplicate = owns(slug);
    if (!duplicate) bought.add(slug);
    pulls.push({ slug, rarity: tier.rarity, duplicate, embersInstead: duplicate ? 50 : 0 });
    if (duplicate) balance += 50;
  }
  return { series: pack.series, pulls, packs: [...sealed] };
}
