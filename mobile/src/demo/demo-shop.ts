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
 *   singles, at the rarities of the real launch migration
 *   (supabase/migrations/20261203090000_shop_overhaul.sql) and the
 *   Embers prices of the cut (20261205120000_ember_prices.sql): border
 *   150, ring 200, scene 250, any other kind a quarter of what it was;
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
  ["ring-inferno", "ring", "Inferno", 200, "epic", "Molten flame wrapped around your picture, white-hot at the core."],
  ["aura-sparks", "aura", "Sparks", 110, "rare", "Sparks and embers rising off you."],
  ["border-lava-cracks", "border", "Lava Cracks", 150, "epic", "Black stone, split open, glowing underneath."],
  ["scene-falling-embers", "scene", "Falling Embers", 250, "legendary", "Embers drifting down behind your whole profile."],
  ["ring-frozen", "ring", "Frozen", 200, "epic", "Crystal facets catching cold light."],
  ["aura-snow", "aura", "Snow", 110, "rare", "Snow drifting slowly around you."],
  ["border-ice", "border", "Ice", 150, "epic", "Frost creeping in from every corner."],
  ["scene-snow", "scene", "Snow", 250, "legendary", "A quiet snowfall behind your whole profile."],
  ["border-holographic-chrome", "border", "Holographic Chrome", 250, "legendary", "Mirror metal with a rainbow sweeping across it."],
  ["pattern-cracked-ice", "pattern", "Cracked Ice", 100, "rare", "Shattered-glass foil, throwing prisms."],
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
  ["ring-galaxy", "ring", "Galaxy", 200, "legendary", "A slow purple and blue nebula."],
  ["ring-aurora", "ring", "Aurora", 200, "rare", "Green and blue, slowly shifting."],
  ["ring-sakura", "ring", "Sakura", 200, "common", "Petals drifting around the picture."],
  ["ring-electric", "ring", "Electric", 200, "epic", "Small lightning arcs around the rim."],
  ["ring-gold-foil", "ring", "Gold Foil", 200, "uncommon", "Reflective gold, catching the light."],
  ["ring-black-flame", "ring", "Black Flame", 200, "legendary", "Flame in black, for the quietly frightening."],
  ["ring-crown", "ring", "Crown", 200, "rare", "A little crown above the picture."],
  ["ring-vaporwave", "ring", "Vaporwave", 200, "common", "Pink and cyan glow."],
  ["ring-diamond", "ring", "Diamond", 200, "epic", "Crystal facets catching the light."],
  ["aura-hearts", "aura", "Hearts", 210, "legendary", "Small hearts floating up around your picture."],
  ["aura-sakura", "aura", "Sakura", 100, "rare", "Petals drifting around your picture."],
  ["aura-stars", "aura", "Stars", 40, "common", "Stars in slow orbit."],
  ["aura-bubbles", "aura", "Bubbles", 150, "epic", "Bubbles wobbling upward."],
  ["aura-static", "aura", "Static", 60, "uncommon", "Little arcs jumping now and then."],
  ["aura-holo-shards", "aura", "Holo Shards", 210, "legendary", "Shards of foil catching the light."],
  ["border-galaxy", "border", "Galaxy", 150, "uncommon", "Deep space wrapped around the card."],
  ["border-aurora", "border", "Aurora", 150, "legendary", "Green and blue, slowly shifting."],
  ["border-gold-filigree", "border", "Gold Filigree", 150, "rare", "Playing-card scrollwork."],
  ["border-neon-pink", "border", "Neon Pink", 150, "common", "A pink tube, lit."],
  ["border-cosmic-flame", "border", "Cosmic Flame", 150, "epic", "Flame in the colours of deep space."],
  ["border-circuit-board", "border", "Circuit Board", 150, "uncommon", "Traces and solder points."],
  ["border-rainbow", "border", "Rainbow", 150, "legendary", "The whole spectrum, edge to edge."],
  ["border-obsidian", "border", "Obsidian", 150, "rare", "Black glass with a hard shine."],
  ["scene-shooting-stars", "scene", "Shooting Stars", 250, "common", "Streaks across the background."],
  ["scene-sakura-petals", "scene", "Sakura Petals", 250, "epic", "Petals drifting across."],
  ["scene-aurora", "scene", "Aurora", 250, "uncommon", "Green and blue across the top."],
  ["scene-lightning-flashes", "scene", "Lightning Flashes", 250, "legendary", "The page lights, occasionally."],
  ["scene-galaxy-particles", "scene", "Galaxy Particles", 250, "rare", "Dust moving slowly."],
  ["scene-floating-holo-shards", "scene", "Floating Holo Shards", 250, "common", "Foil fragments, turning."],
  ["bg-galaxy", "background", "Galaxy", 40, "common", "Deep space and colour."],
  ["bg-neon-city", "background", "Neon City", 150, "epic", "Signs in the rain."],
  ["bg-sakura-garden", "background", "Sakura Garden", 60, "uncommon", "Blossom and quiet."],
  ["bg-underwater", "background", "Underwater", 210, "legendary", "Light coming down through water."],
  ["bg-vaporwave-grid", "background", "Vaporwave Grid", 100, "rare", "Pink horizon, endless grid."],
  ["bg-gold-luxury", "background", "Gold Luxury", 40, "common", "Deep black and warm metal."],
  ["pattern-galaxy", "pattern", "Galaxy", 100, "rare", "Deep and starry."],
  ["pattern-prism", "pattern", "Prism", 40, "common", "Two rainbows crossing."],
  ["pattern-sakura-petals", "pattern", "Sakura Petals", 150, "epic", "Petals across the face."],
  ["pattern-gold-flecks", "pattern", "Gold Flecks", 60, "uncommon", "Warm metal, scattered."],
  ["pattern-oil-slick", "pattern", "Oil Slick", 210, "legendary", "Iridescent, unpredictable."],
  ["pattern-secret-rare", "pattern", "Secret Rare", 100, "rare", "Diagonal rainbow streaks."],
  ["anim-ember-sparks", "animation", "Ember Sparks", 210, "legendary", "Sparks rising off the card."],
  ["anim-floating-stars", "animation", "Floating Stars", 100, "rare", "Stars rising slowly."],
  ["anim-holo-flare", "animation", "Holo Flare", 40, "common", "A flare travelling the face."],
  ["anim-electric-arcs", "animation", "Electric Arcs", 150, "epic", "Arcs jumping the edges."],
  ["anim-sakura-petals", "animation", "Sakura Petals", 60, "uncommon", "Petals drifting past."],
  ["anim-light-sweep", "animation", "Light Sweep", 210, "legendary", "A bar of light crossing."],
  ["name-holographic-name", "nameplate", "Holographic", 210, "legendary", "Every colour, shifting."],
  ["name-gold-name", "nameplate", "Gold", 100, "rare", "Your name in warm metal."],
  ["name-flame-name", "nameplate", "Flame", 40, "common", "Your name on fire."],
  ["name-ice-name", "nameplate", "Ice", 150, "epic", "Your name in frost."],
  ["name-glitch-name", "nameplate", "Glitch", 60, "uncommon", "Your name, occasionally displaced."],
  ["name-gradient-name", "nameplate", "Gradient", 210, "legendary", "Two colours, blended."],
  ["title-collector", "title", "Collector", 40, "common", "For the ones who keep everything."],
  ["title-closer", "title", "Closer", 150, "epic", "For the ones who finish trades."],
  ["title-regular", "title", "Regular", 60, "uncommon", "For the ones always at the counter."],
  ["badge-early-adopter", "badge", "Early Adopter", 40, "common", "Signed up in the first season."],
  ["badge-100-trades", "badge", "100 Trades", 150, "epic", "One hundred confirmed."],
  ["badge-vendor", "badge", "Vendor", 60, "uncommon", "Sells at shows."],
  ["badge-500-trades", "badge", "500 Trades", 210, "legendary", "Five hundred confirmed."],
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
    price: 450,
    priceCents: 999,
  },
  {
    slug: "frost-set",
    name: "Frost Collection",
    tagline: "Ring, card border and scene. Everything frozen.",
    items: ["ring-frozen", "border-ice", "scene-snow"],
    price: 450,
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
/* The welcome gift's popup (welcome-notes.tsx) on the first shop visit
   of a demo session, so the founder can see it, until it is closed.
   The balance is not raised for it: demo already holds plenty. */
const DEMO_WELCOME = 150;
let welcomeSeen = false;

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
    money: bundleMoneyFor(bundle, owns),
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
    welcome: welcomeSeen ? null : DEMO_WELCOME,
    /* The demo player may gift: the two-weeks-and-a-trade rule is the
       server's, and demo never reaches it. */
    canGift: true,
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

/** The welcome popup, closed for this demo session. */
export function demoWelcomeSeen(): void {
  welcomeSeen = true;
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
    /* As the server: a set you own any of is not sold whole for money
       ("Get the rest" sells its pieces one by one). */
    if (bundle.items.some((piece) => owns(piece))) {
      return bundle.items.every((piece) => owns(piece)) ? [] : null;
    }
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
