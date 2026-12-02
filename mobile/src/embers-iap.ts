import { confirmAppleEmbers } from "./api";
import { demoOn } from "./demo/demo-mode";
import { EMBER_PACKS, emberPackByProduct, type EmberPack } from "./shop-rules";

/**
 * Embers bought with money, through StoreKit (2026-12-03): the four
 * consumables in EMBER_PACKS, each `appleProductId` created in App
 * Store Connect.
 *
 * The same shape as pro.ts, on purpose. The phone never decides
 * anything: a purchase is a POKE that hands the server Apple's
 * transaction id, the server asks Apple what it really is and credits
 * the pack once (src/lib/shop/ember-purchases.ts). Only THEN is the
 * transaction finished. An unfinished consumable is redelivered by
 * StoreKit on the next launch, so a lost confirm costs a retry, never
 * the Embers somebody paid for.
 *
 * expo-iap is imported lazily, so a build without the native module, or
 * a simulator without a store, answers "unavailable" instead of
 * crashing. Demo mode never reaches StoreKit at all: the founder shows
 * the app off in person, and a real payment sheet is no part of that.
 */

type Iap = typeof import("expo-iap");
type Purchase = Awaited<ReturnType<Iap["getAvailablePurchases"]>>[number];

export const EMBER_PRODUCT_IDS = EMBER_PACKS.map((pack) => pack.appleProductId);

let loaded: Iap | null | undefined;
let connected = false;

async function store(): Promise<Iap | null> {
  /* Demo mode: never a payment sheet, never a store. */
  if (demoOn()) return null;
  if (loaded === undefined) {
    try {
      loaded = await import("expo-iap");
    } catch {
      loaded = null;
    }
  }
  if (!loaded) return null;
  if (!connected) {
    try {
      await loaded.initConnection();
      connected = true;
    } catch {
      return null;
    }
  }
  return loaded;
}

/** Whether the Embers tab can sell here: demo always can, pretending. */
export function embersDemo(): boolean {
  return demoOn();
}

/**
 * Apple's own price strings for the packs, by product id ("$4.99",
 * "4,99 €"), or null when there is no store or none of the products
 * answered: the screen then shows the fallback prices and says buying
 * is not available here yet.
 */
export async function emberPrices(): Promise<Record<string, string> | null> {
  const iap = await store();
  if (!iap) return null;
  try {
    const products = await iap.fetchProducts({ skus: EMBER_PRODUCT_IDS, type: "in-app" });
    const prices: Record<string, string> = {};
    for (const product of products ?? []) {
      if (EMBER_PRODUCT_IDS.includes(product.id) && product.displayPrice) {
        prices[product.id] = product.displayPrice;
      }
    }
    return Object.keys(prices).length > 0 ? prices : null;
  } catch {
    return null;
  }
}

export type EmbersOutcome =
  /** Apple charged them and the server credited it. */
  | { kind: "added"; embers: number }
  | { kind: "cancelled" }
  /** Ask to Buy, or a payment Apple has to check first. */
  | { kind: "pending" }
  /** Paid, but the server could not confirm yet: redelivered next launch. */
  | { kind: "unconfirmed" }
  | { kind: "unavailable" }
  | { kind: "failed"; message: string };

const PURCHASE_WAIT_MS = 2 * 60 * 1000;

/* True while the Embers tab's own buy is in flight, so the app-wide
   listener below leaves that purchase to buyEmbers. */
let buying = false;

function isEmbers(purchase: { productId: string }): boolean {
  return EMBER_PRODUCT_IDS.includes(purchase.productId);
}

function isPending(purchase: Purchase): boolean {
  return "purchaseState" in purchase && purchase.purchaseState === "pending";
}

/**
 * The one door every Embers transaction goes through: the server
 * confirms it, THEN StoreKit is told it was delivered. If the confirm
 * throws, the transaction stays unfinished and comes back next launch.
 */
export async function confirmThenFinish(
  iap: Pick<Iap, "finishTransaction">,
  purchase: Purchase,
): Promise<number | null> {
  const id = purchase.transactionId ?? null;
  if (!id) return null;
  const result = await confirmAppleEmbers(id);
  if (!result.ok) return null;
  await iap.finishTransaction({ purchase, isConsumable: true });
  return result.embers ?? emberPackByProduct(purchase.productId)?.embers ?? 0;
}

/**
 * Buys one pack. `appAccountToken` carries the playerId (a UUID), which
 * comes back inside Apple's signed transaction, so the server can tell
 * whose Embers they are without trusting the phone.
 */
export async function buyEmbers(pack: EmberPack, playerId: string): Promise<EmbersOutcome> {
  /* Demo mode: an instant, made-up purchase answered on the phone
     (demo-server.ts). No payment sheet, ever. */
  if (demoOn()) {
    try {
      const result = await confirmAppleEmbers(`demo:${pack.id}`);
      return { kind: "added", embers: result.embers ?? pack.embers };
    } catch {
      return { kind: "failed", message: "Purchase failed." };
    }
  }
  const iap = await store();
  if (!iap) return { kind: "unavailable" };

  buying = true;
  return new Promise<EmbersOutcome>((resolve) => {
    let done = false;
    const finish = (outcome: EmbersOutcome) => {
      if (done) return;
      done = true;
      buying = false;
      clearTimeout(timer);
      updated.remove();
      failed.remove();
      resolve(outcome);
    };

    const timer = setTimeout(() => finish({ kind: "unconfirmed" }), PURCHASE_WAIT_MS);

    const updated = iap.purchaseUpdatedListener((purchase) => {
      if (purchase.productId !== pack.appleProductId) return;
      if (isPending(purchase)) {
        finish({ kind: "pending" });
        return;
      }
      void confirmThenFinish(iap, purchase)
        .then((embers) =>
          finish(embers === null ? { kind: "unconfirmed" } : { kind: "added", embers }),
        )
        .catch(() => finish({ kind: "unconfirmed" }));
    });

    const failed = iap.purchaseErrorListener((error) => {
      finish(
        error.code === "user-cancelled"
          ? { kind: "cancelled" }
          : error.code === "deferred-payment"
            ? { kind: "pending" }
            : { kind: "failed", message: error.message ?? "Purchase failed." },
      );
    });

    iap
      .requestPurchase({
        request: { apple: { sku: pack.appleProductId, appAccountToken: playerId } },
        type: "in-app",
      })
      .catch(() => finish({ kind: "unavailable" }));
  });
}

/**
 * Finishes what was paid for and never delivered: a confirm lost to the
 * network, the app killed mid-purchase, an Ask to Buy approved later.
 * Returns the Embers credited now (0 for none).
 */
export async function finishUnfinishedEmbers(): Promise<number> {
  const iap = await store();
  if (!iap) return 0;
  let added = 0;
  try {
    const waiting = (await iap.getAvailablePurchases()) ?? [];
    for (const purchase of waiting.filter(isEmbers)) {
      if (isPending(purchase)) continue;
      try {
        added += (await confirmThenFinish(iap, purchase)) ?? 0;
      } catch {
        /* Next launch tries again. */
      }
    }
  } catch {
    return added;
  }
  return added;
}

let listening = false;

/**
 * Once per launch, signed in (and again whenever the Embers tab opens):
 * finish what is waiting, and keep listening for Embers transactions
 * that arrive outside the tab's own buy.
 */
export async function startEmbersSync(): Promise<number> {
  const iap = await store();
  if (!iap) return 0;
  const added = await finishUnfinishedEmbers().catch(() => 0);
  if (!listening) {
    listening = true;
    iap.purchaseUpdatedListener((purchase) => {
      if (buying || !isEmbers(purchase) || isPending(purchase)) return;
      void confirmThenFinish(iap, purchase).catch(() => {});
    });
  }
  return added;
}
