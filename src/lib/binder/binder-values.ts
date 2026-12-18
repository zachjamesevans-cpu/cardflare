import "server-only";

import { cardPrices } from "@/lib/cards/prices";

import type { Binder } from "./binder";
import { binderTotal, marketFor } from "./binder-value";

/**
 * Every pocket's market price and the binder's total, for a binder the
 * viewer may already see (the caller reads it with readBinder, so a
 * private binder never gets here).
 *
 * Each distinct card is one cardPrices read, which Next caches for
 * twelve hours per card (src/lib/cards/prices.ts): a binder holds at
 * most 200 cards, and a card anybody has priced today costs nothing
 * more. Eight at a time, so a full binder does not open 200 sockets.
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

const AT_ONCE = 8;

export async function binderValues(binder: Binder): Promise<BinderValues> {
  const cardIds = [...new Set(binder.cards.map((card) => card.cardId))];
  const byCard = new Map<string, Awaited<ReturnType<typeof cardPrices>>>();
  for (let at = 0; at < cardIds.length; at += AT_ONCE) {
    const batch = cardIds.slice(at, at + AT_ONCE);
    const read = await Promise.all(batch.map((cardId) => cardPrices(cardId)));
    batch.forEach((cardId, index) => byCard.set(cardId, read[index]));
  }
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
