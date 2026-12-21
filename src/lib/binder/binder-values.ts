import "server-only";

import { cardPricesMany } from "@/lib/cards/prices";

import type { Binder } from "./binder";
import { binderTotal, marketFor } from "./binder-value";

/**
 * Every pocket's market price and the binder's total, for a binder the
 * viewer may already see (the caller reads it with readBinder, so a
 * private binder never gets here).
 *
 * One cardPricesMany read for all of them (src/lib/cards/prices.ts):
 * prices are stored, and the ones that are old are bought by the set, so
 * a full binder costs a handful of credits, not one a card.
 */
export interface BinderValues {
  /** entryId -> one copy's near-mint market price, null when unpriced. */
  values: Record<string, number | null>;
  /** Every priced pocket, copies counted. */
  total: number;
  /** Pockets with a price, of all pockets: the total is partial below 1. */
  priced: number;
  pockets: number;
  currency: "USD";
}

export async function binderValues(binder: Binder): Promise<BinderValues> {
  const byCard = await cardPricesMany(binder.cards.map((card) => card.cardId));
  const values: Record<string, number | null> = {};
  for (const card of binder.cards) {
    const prices = byCard.get(card.cardId);
    values[card.entryId] =
      prices && prices.state === "ok"
        ? marketFor(prices.printings, card.printingId)
        : null;
  }
  return {
    values,
    total: binderTotal(binder.cards, values),
    priced: Object.values(values).filter((value) => value !== null).length,
    pockets: binder.cards.length,
    currency: "USD",
  };
}
