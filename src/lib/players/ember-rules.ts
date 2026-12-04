/**
 * What a trade is worth, in Embers.
 *
 * Pure and free of server-only imports so the numbers can be reasoned
 * about and tested on their own. Everything that touches the database
 * lives in `embers.ts`; this file only answers "how much".
 *
 * The founder's rule, unchanged: only a CONFIRMED trade earns anything.
 * Posting a Flare earns nothing, pledging earns nothing. The one act
 * the whole product exists to cause is the one that pays.
 *
 * The second round, the founder's "fix all holes": a trade pays when
 * BOTH hands are on it, the amount tapers per pair, per room and per
 * week, a young account earns at half rate, and a trade nobody was
 * named on pays nothing at all. Every curve here is a guard against a
 * specific way two friends could tap the badge into meaninglessness,
 * and every one of them leaves a real Friday night untouched.
 */

/** A season: how long a pair's history counts against them. */
export const SEASON_DAYS = 90;

/**
 * The pair ladder: what the first, second and third paid trade with
 * the same person earn inside a season. After that, nothing until the
 * season rolls over. Ten first because meeting somebody new is the
 * thing cardflare is for; the cheapest paid cosmetic is 150, so a new
 * player has something to aim at after a handful of nights.
 */
export const PAIR_LADDER = [10, 4, 2] as const;
export const EMBERS_NEW_PARTNER = PAIR_LADDER[0];

/** Per room: this many paid trades at full rate, this many at half, then zero. */
export const ROOM_FULL_TRADES = 5;
export const ROOM_HALF_TRADES = 5;

/** Per week: a soft ceiling. Past it a trade still counts, and pays this. */
export const WEEKLY_CEILING = 60;
export const EMBERS_PAST_CEILING = 1;

/** An account this young earns at half rate; two of them together earn this. */
export const NEW_ACCOUNT_DAYS = 14;
export const EMBERS_BOTH_NEW = 1;

/** A trade nobody was named on: on the store's tally, off the badge. */
export const EMBERS_UNNAMED_PARTNER = 0;

/**
 * Face to face, or two taps. The founder (2026-11-29): "we need a better
 * way to confirm trades", and yes to the QR handshake: the side who
 * said "We traded" shows a code, the other side scans it. A scanned
 * trade pays the full ladder below. A trade confirmed by two taps
 * alone still records and still counts toward the partner milestones,
 * but pays at most this, because two taps can come from two cities.
 */
export const EMBERS_TAPS_ONLY = 2;

/**
 * The partner never answered. After the window the trade settles: it
 * stays on the claimant's history and pays nobody, since one side's
 * word alone is exactly what the handshake exists to stop paying for.
 */
export const ACKNOWLEDGE_WINDOW_HOURS = 24;
export const EMBERS_LATE_ACKNOWLEDGE = 0;

/**
 * Checking in at a game store: the founder (2026-11-29), "even just
 * checking in at a game store should give embers, even if there's no
 * tournament ... 1 ember per check in, then 5 for cardflare ultra
 * stores ... once per day." One paid check-in a day, wherever it is;
 * the phone has to be standing inside the store's pin to make it.
 */
export const EMBERS_CHECK_IN = 1;
export const EMBERS_CHECK_IN_ULTRA = 5;

/**
 * Starting a store's trade room: the founder (2026-11-29), "a small
 * ember boost for being the first person in an empty room". Paid only
 * to a check-in, so the phone was matched to the store's pin, and once
 * a day in all, so nobody hops stores for it.
 */
export const EMBERS_ROOM_STARTED = 2;

/** What a check-in at this store pays. */
export function embersForCheckIn(storeTier: string | null | undefined): number {
  return storeTier === "ultra" || storeTier === "max"
    ? EMBERS_CHECK_IN_ULTRA
    : EMBERS_CHECK_IN;
}

export interface TradeAwardInput {
  /** Somebody was named and raised a hand. False pays nothing. */
  partnerKnown: boolean;
  /** Paid trades between these two people this season, before this one. */
  pairTradesThisSeason: number;
  /** This player's paid trades in this room, before this one. */
  roomPaidTrades: number;
  /** Embers this player earned from trades in the last seven days. */
  weekEarned: number;
  /** How old this player's account is, in days. */
  accountAgeDays: number;
  /** How old the partner's account is, in days. */
  partnerAgeDays: number;
  /**
   * The partner scanned the handshake code. Left out, it counts as
   * face to face: a room trade's author and partner were both let in
   * by the counter code.
   */
  inPerson?: boolean;
}

/**
 * How much a confirmed, acknowledged trade pays ONE side of it.
 *
 * The curves stack in a fixed order: the pair ladder sets the base,
 * the room taper scales it, account age scales it again, and the
 * weekly ceiling caps whatever is left. A base of zero is zero
 * whatever else is true; a positive base never rounds below one.
 */
export function embersForTrade(input: TradeAwardInput): number {
  if (!input.partnerKnown) return EMBERS_UNNAMED_PARTNER;

  const base: number = PAIR_LADDER[input.pairTradesThisSeason] ?? 0;
  if (base === 0) return 0;

  const roomFactor =
    input.roomPaidTrades < ROOM_FULL_TRADES
      ? 1
      : input.roomPaidTrades < ROOM_FULL_TRADES + ROOM_HALF_TRADES
        ? 0.5
        : 0;
  if (roomFactor === 0) return 0;

  const youngYou = input.accountAgeDays < NEW_ACCOUNT_DAYS;
  const youngThem = input.partnerAgeDays < NEW_ACCOUNT_DAYS;
  if (youngYou && youngThem) return EMBERS_BOTH_NEW;
  const ageFactor = youngYou ? 0.5 : 1;

  const amount = Math.max(1, Math.floor(base * roomFactor * ageFactor));
  const corroborated =
    input.inPerson === false ? Math.min(amount, EMBERS_TAPS_ONLY) : amount;

  return input.weekEarned >= WEEKLY_CEILING
    ? Math.min(corroborated, EMBERS_PAST_CEILING)
    : corroborated;
}

/** What the claimant gets when the partner never answered: nothing now. */
export function embersForLateTrade(): number {
  return EMBERS_LATE_ACKNOWLEDGE;
}

/** Days between two instants, floored, never negative. */
export function ageInDays(createdAt: string, now: number = Date.now()): number {
  const ms = now - Date.parse(createdAt);
  return Number.isFinite(ms) && ms > 0 ? Math.floor(ms / (24 * 60 * 60 * 1000)) : 0;
}

/**
 * The idempotency key for a trade's award.
 *
 * Keyed to the trade and the player rather than the trade alone, because
 * a confirmed trade pays BOTH sides and each side needs its own ledger
 * row. Keyed at all because confirming is retry-safe by design: the
 * second attempt must cost nothing.
 */
export function tradeAwardRef(tradeId: string, playerId: string): string {
  return `trade:${tradeId}:${playerId}`;
}

/** The key that takes a trade's award back: one reversal per award. */
export function tradeReversalRef(tradeId: string, playerId: string): string {
  return `reversal:trade:${tradeId}:${playerId}`;
}

/**
 * The key for one day's check-in: per player per day, not per store,
 * so the second store of the day pays nothing ("once per day").
 */
export function checkInRef(playerId: string, day: string): string {
  return `checkin:${playerId}:${day}`;
}

/** Once a day, wherever: the first-in bonus's idempotency key. */
export function roomStartedRef(playerId: string, day: string): string {
  return `room-start:${playerId}:${day}`;
}

/**
 * The welcome gift (2026-12-05): every new account starts with enough
 * Embers for its first card border, once. Granted with `grant_embers`,
 * so it moves the spendable balance only: `earned_delta` is 0, the
 * badge and its tiers never see it, and the weekly ceiling (which
 * counts trade awards) is untouched by it. Existing accounts get
 * nothing; it is paid where an account is made.
 */
export const WELCOME_GIFT_EMBERS = 150;

/** One welcome gift per player, ever: the ledger's unique ref. */
export function welcomeGiftRef(playerId: string): string {
  return `welcome:${playerId}`;
}

/**
 * Who may send a gift (2026-12-05). The welcome gift made a fresh
 * account worth 150 Embers, and a gift is the one way to hand Embers'
 * worth to somebody else, so a farm of new accounts could pour their
 * welcome gifts into one. A giver must be this old AND have shown up
 * somewhere real: a store check-in (2026-12-03, when trades stopped
 * paying, so a check-in is the bar that cannot be faked from home), or
 * a trade award from before then that still stands.
 */
export const GIFT_MIN_ACCOUNT_DAYS = 14;

export function mayGift({
  accountAgeDays,
  tradeAwardRefs,
  reversalRefs,
  checkIns = 0,
}: {
  accountAgeDays: number;
  /** How many store check-ins have paid this player. */
  checkIns?: number;
  /** This player's `trade` ledger refs that paid (tradeAwardRef). */
  tradeAwardRefs: readonly string[];
  /** This player's `reversal` ledger refs (tradeReversalRef). */
  reversalRefs: readonly string[];
}): boolean {
  if (accountAgeDays < GIFT_MIN_ACCOUNT_DAYS) return false;
  if (checkIns > 0) return true;
  const reversed = new Set(reversalRefs);
  return tradeAwardRefs.some((ref) => !reversed.has(`reversal:${ref}`));
}

/** The idempotency key for buying one cosmetic once. */
export function purchaseRef(playerId: string, slug: string): string {
  return `purchase:${playerId}:${slug}`;
}

/**
 * The badge's tiers.
 *
 * A raw lifetime number is hard to read across a table: 40 and 400 look
 * the same at a glance in a roster row. A name does not. These are
 * deliberately reachable — the first is one good night — because a
 * status ladder whose bottom rung takes a month is a ladder nobody
 * starts climbing.
 */
export const EMBER_TIERS = [
  { at: 0, name: "Spark" },
  { at: 50, name: "Kindling" },
  { at: 200, name: "Blaze" },
  { at: 600, name: "Wildfire" },
  { at: 1500, name: "Inferno" },
] as const;

export type EmberTier = (typeof EMBER_TIERS)[number]["name"];

/** The tier a lifetime total sits in. */
export function emberTier(earned: number): EmberTier {
  let tier: EmberTier = EMBER_TIERS[0].name;
  for (const step of EMBER_TIERS) {
    if (earned >= step.at) tier = step.name;
  }
  return tier;
}

/** How many more Embers to the next tier, or null at the top. */
export function toNextTier(earned: number): { name: EmberTier; needed: number } | null {
  const next = EMBER_TIERS.find((step) => earned < step.at);
  return next ? { name: next.name, needed: next.at - earned } : null;
}
