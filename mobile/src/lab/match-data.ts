import {
  type BinderCard,
  type NearbyTrader,
  type ProfileFlare,
  getBinder,
  getTradersNearYou,
  listBinders,
  peekPlayer,
} from "../api";
import { demoOn } from "../demo/demo-mode";
import { demoTheyHave, demoTheyWant } from "./lab-demo";

/**
 * MATCH DATA FOR THE EXPERIMENTS (src/lab-flags.ts), built only from
 * answers the app already reads. Nothing here is a new endpoint and
 * nothing writes.
 *
 * - What they want that you have: `peekPlayer(id).flares`, whose
 *   `match` the server fills from your own cards (printing-aware,
 *   src/lib/players/profile.ts `heldByViewer`).
 * - What they have that you want: their binders up for trade, whose
 *   `onYourHunt` the server fills (src/lib/binder/binder.ts).
 * - Who is near: GET /api/v1/nearby/traders, blocks and opt-ins
 *   already applied server-side, distance already rounded to a ZIP
 *   centroid ("Under 2 mi away").
 *
 * THE COST, said plainly: a mutual match is a profile read plus up to
 * three binder reads per trader. Capped at MUTUAL_TRADER_CAP traders and
 * cached for a few minutes, it is fine for a prototype; a real release
 * wants one server route doing this in SQL (night-matches.ts already
 * does it for a night). See docs/UX_V2_EXPERIMENT.md.
 */

const TTL_MS = 3 * 60 * 1000;
export const MUTUAL_TRADER_CAP = 10;
const BINDER_CAP = 3;

type Stamped<T> = { at: number; value: Promise<T> };
const theyWantCache = new Map<string, Stamped<ProfileFlare[]>>();
const theyHaveCache = new Map<string, Stamped<BinderCard[]>>();

function cached<T>(map: Map<string, Stamped<T>>, key: string, load: () => Promise<T>): Promise<T> {
  const hit = map.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.value;
  const value = load().catch((error) => {
    map.delete(key);
    throw error;
  });
  map.set(key, { at: Date.now(), value });
  return value;
}

/** Their open wants that you hold, exact printing first. [] on any failure. */
export function theyWantFromYou(playerId: string): Promise<ProfileFlare[]> {
  if (demoOn()) return demoTheyWant(playerId);
  return cached(theyWantCache, playerId, async () => {
    const profile = await peekPlayer(playerId);
    const flares = profile.flares ?? [];
    return flares
      .filter((flare) => flare.direction === "want" && flare.match)
      .sort((a, b) => (a.match === "exact" ? 0 : 1) - (b.match === "exact" ? 0 : 1));
  }).catch(() => []);
}

/** Their cards up for trade that are on your Flares or hunts. [] on any failure. */
export function theyHaveForYou(playerId: string): Promise<BinderCard[]> {
  if (demoOn()) return Promise.resolve(demoTheyHave(playerId));
  return cached(theyHaveCache, playerId, async () => {
    const { binders } = await listBinders(playerId);
    const hits = binders
      .filter((binder) => binder.forTrade && binder.onYourHunts > 0)
      .slice(0, BINDER_CAP);
    const opened = await Promise.all(
      hits.map((binder) =>
        getBinder(playerId, binder.id)
          .then((answer) => answer.binder.cards.filter((card) => card.onYourHunt))
          .catch(() => [] as BinderCard[]),
      ),
    );
    /* One card listed once, however many binders hold it. */
    const seen = new Set<string>();
    return opened.flat().filter((card) => {
      if (seen.has(card.cardId)) return false;
      seen.add(card.cardId);
      return true;
    });
  }).catch(() => []);
}

export interface MutualMatch {
  trader: NearbyTrader;
  theyHave: BinderCard[];
  theyWant: ProfileFlare[];
}

export type MutualAnswer =
  | { state: "ok"; mutual: MutualMatch[]; oneWay: NearbyTrader[] }
  | { state: "off" | "no-location" | "unavailable" };

/**
 * Traders near you, sorted into mutual matches (both sides have
 * something) and the rest of the ones holding cards you want.
 */
export async function loadMutualMatches(radius?: number | null): Promise<MutualAnswer> {
  const answer = await getTradersNearYou({ radius: radius ?? null });
  if (answer.state !== "ok") return { state: answer.state };
  const candidates = answer.traders
    .filter((trader) => trader.matchCount > 0)
    .slice(0, MUTUAL_TRADER_CAP);
  const rows = await Promise.all(
    candidates.map(async (trader) => {
      const [theyHave, theyWant] = await Promise.all([
        theyHaveForYou(trader.playerId),
        theyWantFromYou(trader.playerId),
      ]);
      return { trader, theyHave, theyWant };
    }),
  );
  const mutual = rows
    .filter((row) => row.theyWant.length > 0)
    .sort(
      (a, b) =>
        Math.min(b.theyHave.length || b.trader.matchCount, b.theyWant.length) -
          Math.min(a.theyHave.length || a.trader.matchCount, a.theyWant.length) ||
        a.trader.miles - b.trader.miles,
    );
  const mutualIds = new Set(mutual.map((row) => row.trader.playerId));
  const oneWay = answer.traders.filter(
    (trader) => trader.matchCount > 0 && !mutualIds.has(trader.playerId),
  );
  return { state: "ok", mutual, oneWay };
}

/** Forget every cached answer: after a pull to refresh. */
export function clearMatchCache() {
  theyWantCache.clear();
  theyHaveCache.clear();
}
