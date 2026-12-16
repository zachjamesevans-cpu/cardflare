import AsyncStorage from "@react-native-async-storage/async-storage";

import { ApiError, confirmAppleCosmetic, type CosmeticTarget } from "./api";
import { cachedPlayerId } from "./cache";
import { demoOn } from "./demo/demo-mode";
import { isSetProduct, PRICE_POINTS, type PricePoint } from "./shop-rules";

/**
 * Sets bought with money, through StoreKit. Embers are never sold.
 * Since 2026-12-16 each set is its own NON-CONSUMABLE product in App
 * Store Connect, named for the set (shop-rules.ts isSetProduct): Apple
 * remembers it for good, so Restore hands it back, and the transaction
 * itself says which set it was. The six shared price-point consumables
 * from 2026-12-03 (PRICE_POINTS) are still settled here for the
 * TestFlight purchases made with them; nothing new sells through them.
 *
 * The same shape as pro.ts, on purpose. The phone never decides
 * anything: a purchase is a POKE that hands the server Apple's
 * transaction id AND what it was for; the server asks Apple what was
 * paid and hands that cosmetic over once
 * (src/lib/shop/cosmetic-purchases.ts). Only THEN is the transaction
 * finished. An unfinished consumable is redelivered by StoreKit on the
 * next launch, so a lost confirm costs a retry, never the cosmetic
 * somebody paid for.
 *
 * Because one product serves many cosmetics, the transaction alone
 * cannot say what it bought. So the INTENT - product, target, when - is
 * written to the phone before the payment sheet opens, and a purchase
 * that lands while the app is closed (an Ask to Buy approved overnight,
 * a confirm lost to the network) is settled from it on the next launch.
 * A transaction with no intent is left alone, unfinished: guessing
 * would hand somebody the wrong thing.
 *
 * expo-iap is imported lazily, so a build without the native module, or
 * a simulator without a store, answers "unavailable" instead of
 * crashing. Demo mode never reaches StoreKit at all: the founder shows
 * the app off in person, and a real payment sheet is no part of that.
 */

type Iap = typeof import("expo-iap");
type Purchase = Awaited<ReturnType<Iap["getAvailablePurchases"]>>[number];

/** The legacy price-point consumables. */
export const COSMETIC_PRODUCT_IDS = PRICE_POINTS.map((point) => point.appleProductId);

/* ---------------------------------------------------------------- */
/* What each purchase was for, kept on the phone.                    */
/* ---------------------------------------------------------------- */

export interface CosmeticIntent {
  productId: string;
  target: CosmeticTarget;
  /** When the sheet was opened, ms. Oldest is settled first. */
  at: number;
  /** The transaction it was matched to, once one was seen. */
  transactionId?: string;
  /**
   * The account that opened the sheet: the same id StoreKit carries as
   * the transaction's appAccountToken. Absent on intents written before
   * build 122, which settle as they always did.
   *
   * The store is deliberately NOT cleared on sign-out (a paid, unsettled
   * purchase must survive it), so it is keyed by this instead: a second
   * account signed in on the phone never settles the first one's
   * purchase. The server refuses a transaction whose appAccountToken is
   * not the caller with a 400, and a 400 FINISHES the transaction - so
   * trying it under the wrong account would have thrown the first
   * account's cosmetic away. Left alone, it waits, unfinished, until
   * its own account is signed in again.
   */
  playerId?: string;
}

const INTENTS_KEY = "cardflare.cosmetic-intents";
/* Ask to Buy can sit for days; a month is far past any of it. */
const INTENT_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export async function readIntents(): Promise<CosmeticIntent[]> {
  try {
    const raw = await AsyncStorage.getItem(INTENTS_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    if (!Array.isArray(parsed)) return [];
    const now = Date.now();
    return (parsed as CosmeticIntent[]).filter(
      (intent) =>
        intent &&
        typeof intent.productId === "string" &&
        intent.target &&
        typeof intent.at === "number" &&
        now - intent.at < INTENT_TTL_MS,
    );
  } catch {
    return [];
  }
}

async function writeIntents(intents: CosmeticIntent[]): Promise<void> {
  await AsyncStorage.setItem(INTENTS_KEY, JSON.stringify(intents));
}

export async function rememberIntent(intent: CosmeticIntent): Promise<void> {
  const intents = await readIntents();
  await writeIntents([...intents, intent]);
}

async function forgetIntent(intent: CosmeticIntent): Promise<void> {
  const intents = await readIntents();
  await writeIntents(intents.filter((each) => !(each.at === intent.at && each.productId === intent.productId)));
}

/**
 * Whether this intent may be settled by whoever is signed in now. An
 * intent with no account (written before intents carried one) is
 * anybody's, as it always was; one with an account is only its own.
 */
export function intentBelongsTo(intent: CosmeticIntent, playerId: string | null | undefined): boolean {
  return !intent.playerId || intent.playerId === playerId;
}

/**
 * The intent a transaction settles: the one already matched to its id,
 * else the oldest unmatched one for its product (which is then matched,
 * so a retry lands on the same cosmetic). Null when nothing was asked
 * for on this phone, or when what was asked for belongs to another
 * account than `playerId`.
 */
export async function intentFor(
  purchase: { productId: string; transactionId?: string | null; appAccountToken?: string | null },
  playerId?: string | null,
): Promise<CosmeticIntent | null> {
  const id = purchase.transactionId ?? null;
  if (!id) return null;
  /* Apple's own word on whose it is, when StoreKit hands it over. */
  if (purchase.appAccountToken && playerId && purchase.appAccountToken !== playerId) return null;
  const intents = await readIntents();
  const matched = intents.find((intent) => intent.transactionId === id);
  if (matched) return intentBelongsTo(matched, playerId) ? matched : null;
  const open = intents
    .filter(
      (intent) =>
        intent.productId === purchase.productId &&
        !intent.transactionId &&
        intentBelongsTo(intent, playerId),
    )
    .sort((a, b) => a.at - b.at)[0];
  if (!open) return null;
  open.transactionId = id;
  await writeIntents(intents).catch(() => {});
  return open;
}

/* ---------------------------------------------------------------- */
/* The store.                                                        */
/* ---------------------------------------------------------------- */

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

/**
 * Apple's own price strings by product id ("$4.99", "4,99 €"), falling
 * back to each point's own label for any the store did not answer.
 * Demo mode, and a phone with no store, get the labels.
 */
export async function priceLabels(
  /** The sets' own products on the shop floor right now. */
  setProducts: readonly string[] = [],
): Promise<Record<string, string>> {
  const labels: Record<string, string> = Object.fromEntries(
    PRICE_POINTS.map((point) => [point.appleProductId, point.label]),
  );
  const skus = setProducts.filter(isSetProduct);
  if (skus.length === 0) return labels;
  const iap = await store();
  if (!iap) return labels;
  try {
    const products = await iap.fetchProducts({ skus, type: "in-app" });
    for (const product of products ?? []) {
      if (skus.includes(product.id) && product.displayPrice) {
        labels[product.id] = product.displayPrice;
      }
    }
  } catch {
    /* The labels stand. */
  }
  return labels;
}

/* ---------------------------------------------------------------- */
/* Buying.                                                           */
/* ---------------------------------------------------------------- */

export type MoneyOutcome =
  /** Apple charged them and the server handed it over. */
  | { kind: "bought"; slugs: string[] }
  | { kind: "cancelled" }
  /** Ask to Buy, or a payment Apple has to check first. */
  | { kind: "pending" }
  /** Paid, but the server could not confirm yet: settled next launch. */
  | { kind: "unconfirmed" }
  /**
   * An EARLIER purchase, paid and never confirmed, came through instead
   * and was handed over (`slugs`); nothing new was charged. StoreKit
   * hands back an unfinished transaction for the same price point
   * rather than selling it again (2026-12-02, the endless spinner).
   */
  | { kind: "earlier"; slugs: string[] }
  /** StoreKit never answered and no payment was seen: try again. */
  | { kind: "no-answer" }
  /** Paid, and the server can never honour it as asked: support. */
  | { kind: "refused" }
  | { kind: "unavailable" }
  | { kind: "failed"; message: string };

type Confirmed = { kind: "bought"; slugs: string[] } | { kind: "refused" } | { kind: "unconfirmed" };

/* How long a sheet waits on StoreKit before it stops spinning. A minute
   is long past Face ID and a slow network; anything paid after it is
   still settled by the app-wide listener, from its intent. */
export const PURCHASE_WAIT_MS = 60 * 1000;
/* After an older transaction was settled mid-buy, how long this buy
   still waits for one of its own before saying the earlier one came
   through: StoreKit redelivers the old one INSTEAD of a new sheet. */
export const EARLIER_GRACE_MS = 8 * 1000;

/* True while a sheet's own buy is in flight, so the app-wide listener
   below leaves that purchase to buyWithMoney. */
let buying = false;

function isCosmetic(purchase: { productId: string }): boolean {
  return COSMETIC_PRODUCT_IDS.includes(purchase.productId) || isSetProduct(purchase.productId);
}

/* A set is a non-consumable: finished like one, so Apple keeps it. */
function consumable(purchase: { productId: string }): boolean {
  return !isSetProduct(purchase.productId);
}

function isPending(purchase: Purchase): boolean {
  return "purchaseState" in purchase && purchase.purchaseState === "pending";
}

/**
 * Where StoreKit says the transaction lives ("Production", "Sandbox",
 * "Xcode"). Handed to the server so it asks that Apple host first: a
 * TestFlight purchase used to pay for a production 404 before the
 * sandbox was tried. Null when StoreKit did not say.
 */
export function storeEnvironment(purchase: Purchase): string | null {
  return "environmentIOS" in purchase ? (purchase.environmentIOS ?? null) : null;
}

/**
 * The one door every cosmetic transaction goes through: the server
 * confirms it for its target, THEN StoreKit is told it was delivered.
 * A 400 is Apple having charged for something the server can never
 * honour as asked (sold out, wrong price): retrying would not change
 * that, so it is finished and the person is sent to support. Anything
 * else that fails leaves it unfinished, to come back next launch.
 */
export async function confirmThenFinish(
  iap: Pick<Iap, "finishTransaction">,
  purchase: Purchase,
  target: CosmeticTarget,
): Promise<Confirmed> {
  const id = purchase.transactionId ?? null;
  if (!id) return { kind: "unconfirmed" };
  let slugs: string[];
  try {
    const result = await confirmAppleCosmetic(id, target, storeEnvironment(purchase));
    if (!result.ok) return { kind: "unconfirmed" };
    slugs = result.slugs ?? [];
  } catch (caught) {
    if (caught instanceof ApiError && caught.status === 400) {
      await iap.finishTransaction({ purchase, isConsumable: consumable(purchase) });
      return { kind: "refused" };
    }
    throw caught;
  }
  await iap.finishTransaction({ purchase, isConsumable: consumable(purchase) });
  return { kind: "bought", slugs };
}

/**
 * Settles one transaction from what the phone remembers it was for. No
 * intent: nothing is done and it stays unfinished.
 */
export async function settle(
  iap: Pick<Iap, "finishTransaction">,
  purchase: Purchase,
  /** Who is signed in: only their intents settle. */
  playerId?: string | null,
): Promise<Confirmed | null> {
  if (!isCosmetic(purchase) || isPending(purchase)) return null;
  const intent = await intentFor(purchase, playerId);
  if (!intent) return null;
  const outcome = await confirmThenFinish(iap, purchase, intent.target);
  if (outcome.kind !== "unconfirmed") await forgetIntent(intent).catch(() => {});
  return outcome;
}

/**
 * The StoreKit exchange itself, for one point and one target: the
 * intent is written FIRST, then the sheet opens, and the purchase that
 * comes back is confirmed before it is finished.
 *
 * `onPaid` fires the moment StoreKit hands back a successful purchase,
 * BEFORE the server has confirmed it, so the sheet can say "Unlocking…"
 * instead of a spinner that sat ~25 s on build 120. It changes nothing
 * about the money: the transaction is still finished only after the
 * server confirms, and an unconfirmed one is still settled next launch.
 */
export async function purchaseWith(
  iap: Pick<
    Iap,
    "requestPurchase" | "purchaseUpdatedListener" | "purchaseErrorListener" | "finishTransaction" | "getAvailablePurchases"
  >,
  playerId: string,
  target: CosmeticTarget,
  point: PricePoint,
  onPaid?: () => void,
): Promise<MoneyOutcome> {
  /* Settle anything paid and waiting FIRST, before a new intent exists
     to be mistaken for it. An unfinished transaction is what StoreKit
     hands back instead of a new sheet: if one came through now, say so
     and charge nothing new (the shop shows it owned; tap again for
     this one if it is still wanted). */
  const earlier = await settleWaiting(iap, playerId);
  if (earlier) return { kind: "earlier", slugs: earlier };

  const intent: CosmeticIntent = { productId: point.appleProductId, target, at: Date.now(), playerId };
  try {
    await rememberIntent(intent);
  } catch {
    /* Without a note of what it is for, a closed app could not settle
       it later: do not take the money. */
    return { kind: "failed", message: "Purchase failed." };
  }

  buying = true;
  return new Promise<MoneyOutcome>((resolve) => {
    let done = false;
    /* This buy's own transaction was seen: StoreKit took the money. */
    let paid = false;
    /* An older transaction settled mid-buy, and how. */
    let older: Confirmed | null = null;
    let grace: ReturnType<typeof setTimeout> | null = null;
    const finish = (outcome: MoneyOutcome) => {
      if (done) return;
      done = true;
      buying = false;
      clearTimeout(timer);
      if (grace) clearTimeout(grace);
      updated.remove();
      failed.remove();
      /* Nothing was charged: the intent has nothing to settle. */
      if (outcome.kind === "cancelled" || outcome.kind === "failed" || outcome.kind === "unavailable") {
        void forgetIntent(intent).catch(() => {});
      }
      resolve(outcome);
    };

    /* Every path ends the wait, a silent StoreKit too. The intent is
       kept, so a payment that lands after it is still settled by the
       app-wide listener. */
    const ending = (): MoneyOutcome =>
      paid
        ? { kind: "unconfirmed" }
        : older
          ? older.kind === "bought"
            ? { kind: "earlier", slugs: older.slugs }
            : older
          : { kind: "no-answer" };
    const timer = setTimeout(() => finish(ending()), PURCHASE_WAIT_MS);

    const updated = iap.purchaseUpdatedListener((purchase) => {
      if (purchase.productId !== point.appleProductId) return;
      if (isPending(purchase)) {
        finish({ kind: "pending" });
        return;
      }
      void (async () => {
        /* Matched to this transaction now, so a retry next launch
           settles the same cosmetic. */
        if (purchase.transactionId) {
          const intents = await readIntents();
          /* An older transaction redelivered mid-buy belongs to the
             intent it was matched to: leave it to the app-wide sync. */
          const other = intents.find(
            (each) => each.transactionId === purchase.transactionId && each.at !== intent.at,
          );
          if (other) {
            /* An older transaction redelivered mid-buy (paid before, its
               confirm lost): settle it HERE, for the intent it belongs
               to. The app-wide listener stands aside while a sheet is
               buying, so nothing else would, and the sheet used to spin
               until the wait ran out. This buy keeps waiting for its
               own; if StoreKit sent only the old one, the wait ends
               shortly with "earlier". */
            const outcome = await settle(iap, purchase).catch(() => null);
            if (done) return;
            older = outcome ?? { kind: "unconfirmed" };
            if (!paid) {
              if (grace) clearTimeout(grace);
              grace = setTimeout(() => finish(ending()), EARLIER_GRACE_MS);
            }
            return;
          }
          const mine = intents.find((each) => each.at === intent.at && each.productId === intent.productId);
          if (mine && !mine.transactionId) {
            mine.transactionId = purchase.transactionId;
            await writeIntents(intents).catch(() => {});
          }
        }
        /* Paid, and this sheet's own: say so now, ahead of the server.
           (After the check above, so an older redelivered transaction
           never reads as this purchase.) */
        paid = true;
        if (grace) clearTimeout(grace);
        if (!done) {
          try {
            onPaid?.();
          } catch {
            /* The sheet's word only; the purchase goes on regardless. */
          }
        }
        const outcome = await confirmThenFinish(iap, purchase, target);
        if (outcome.kind !== "unconfirmed") await forgetIntent(intent).catch(() => {});
        finish(outcome);
      })().catch(() => finish({ kind: "unconfirmed" }));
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
        request: { apple: { sku: point.appleProductId, appAccountToken: playerId } },
        type: "in-app",
      })
      .catch(() => finish({ kind: "unavailable" }));
  });
}

/**
 * Buys one cosmetic or one bundle with money at its price point.
 * `appAccountToken` carries the playerId (a UUID), which comes back
 * inside Apple's signed transaction, so the server can tell whose it is
 * without trusting the phone.
 */
export async function buyWithMoney(
  playerId: string,
  target: CosmeticTarget,
  point: PricePoint,
  /** StoreKit said paid; the server's confirm is still running. */
  onPaid?: () => void,
): Promise<MoneyOutcome> {
  /* Demo mode: an instant, made-up purchase answered on the phone
     (demo-server.ts). No payment sheet, ever. */
  if (demoOn()) {
    try {
      const result = await confirmAppleCosmetic(`demo:${point.appleProductId}`, target);
      return result.ok ? { kind: "bought", slugs: result.slugs ?? [] } : { kind: "failed", message: "Purchase failed." };
    } catch {
      return { kind: "failed", message: "Purchase failed." };
    }
  }
  const iap = await store();
  if (!iap) return { kind: "unavailable" };
  return purchaseWith(iap, playerId, target, point, onPaid);
}

/**
 * Settles what was paid for and never delivered: a confirm lost to the
 * network, the app killed mid-purchase, an Ask to Buy approved later.
 * Returns how many were handed over now.
 */
export async function finishUnfinishedCosmetics(
  iap: Pick<Iap, "getAvailablePurchases" | "finishTransaction">,
  /** Who is signed in: only their intents settle. */
  playerId?: string | null,
): Promise<number> {
  return (await settleEach(iap, playerId)).length;
}

/** Each waiting transaction settled now: what each one handed over. */
async function settleEach(
  iap: Pick<Iap, "getAvailablePurchases" | "finishTransaction">,
  playerId?: string | null,
): Promise<string[][]> {
  const handed: string[][] = [];
  try {
    const waiting = (await iap.getAvailablePurchases()) ?? [];
    for (const purchase of waiting.filter(isCosmetic)) {
      try {
        const outcome = await settle(iap, purchase, playerId);
        if (outcome?.kind === "bought") handed.push(outcome.slugs);
      } catch {
        /* Next time tries again. */
      }
    }
  } catch {
    return handed;
  }
  return handed;
}

/**
 * Settles what is waiting. The slugs handed over, or null when nothing
 * was settled (a settled one whose things were owned already answers
 * an empty list: it still came through).
 */
async function settleWaiting(
  iap: Pick<Iap, "getAvailablePurchases" | "finishTransaction">,
  playerId?: string | null,
): Promise<string[] | null> {
  const handed = await settleEach(iap, playerId);
  return handed.length > 0 ? handed.flat() : null;
}

/**
 * The shop opened (2026-12-02): settle anything paid and waiting, as
 * PAY_UNCONFIRMED promises ("yours to wear the next time you open the
 * shop"). Launch alone did not keep that: the app stays open for days.
 * Stands aside while a sheet is buying, which settles them itself.
 * Returns the slugs handed over now (null: nothing came through), so
 * the shop can show them owned.
 */
export async function settleOnShopOpen(): Promise<string[] | null> {
  if (buying) return null;
  const iap = await store();
  if (!iap) return null;
  return settleWaiting(iap, await cachedPlayerId()).catch(() => null);
}

/**
 * Restore purchases (2026-12-16): every set this Apple ID bought, asked
 * of the server again. Apple keeps a non-consumable for good, so a new
 * phone, a reinstall or a lost confirm all come back here. The server
 * checks each with Apple and hands over what this account is owed; a
 * set bought under another account stays with it. Null: no store.
 */
export async function restoreSets(): Promise<{ restored: number; slugs: string[] } | null> {
  if (demoOn()) return { restored: 0, slugs: [] };
  const iap = await store();
  if (!iap) return null;
  const purchases = (await iap.getAvailablePurchases()) ?? [];
  let restored = 0;
  const slugs: string[] = [];
  for (const purchase of purchases) {
    if (!isSetProduct(purchase.productId) || isPending(purchase)) continue;
    const id = purchase.transactionId ?? null;
    if (!id) continue;
    try {
      const result = await confirmAppleCosmetic(id, null, storeEnvironment(purchase));
      if (!result.ok) continue;
      restored += 1;
      slugs.push(...(result.slugs ?? []));
      await iap.finishTransaction({ purchase, isConsumable: false }).catch(() => {});
    } catch {
      /* Another account's set (refused) or the network: left as it is. */
    }
  }
  return { restored, slugs };
}

let listening = false;

/**
 * Once per launch, signed in: settle what is waiting, and keep
 * listening for cosmetic transactions that arrive outside a sheet's own
 * buy (an Ask to Buy approved while the app is open).
 */
export async function startCosmeticSync(): Promise<number> {
  const iap = await store();
  if (!iap) return 0;
  /* The account /me last named (cache.ts), read each time: a purchase
     only settles for the account that made it. */
  const settled = await finishUnfinishedCosmetics(iap, await cachedPlayerId()).catch(() => 0);
  if (!listening) {
    listening = true;
    iap.purchaseUpdatedListener((purchase) => {
      if (buying) return;
      void (async () => settle(iap, purchase, await cachedPlayerId()))().catch(() => {});
    });
  }
  return settled;
}
