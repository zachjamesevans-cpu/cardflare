/**
 * WHAT A BINDER IS WORTH (2026-12-18), the words and the sums.
 *
 * The founder, after watching a competitor's binder: prices on the
 * pockets, the binder's total in its header, and the running value of
 * the cards picked in somebody's binder. Pure and import-free, twinned
 * byte for byte at mobile/src/binder-value.ts, so both clients say the
 * same "$41" and "$1,583" (tests/unit/binder-value.test.ts).
 */

/** One printing's near-mint market price, as the price read shapes it. */
export interface PricedPrinting {
  printingId: string | null;
  variant: string;
  market: number | null;
}

/**
 * The price that means this pocket: the printing the owner put in when
 * it has a price, else the plain ("normal") one, else the cheapest
 * priced printing, so "any printing" is never valued at its rarest.
 */
export function marketFor(
  printings: readonly PricedPrinting[],
  printingId: string | null,
): number | null {
  const priced = printings.filter(
    (printing): printing is PricedPrinting & { market: number } =>
      typeof printing.market === "number" && Number.isFinite(printing.market),
  );
  if (priced.length === 0) return null;
  if (printingId) {
    const exact = priced.find((printing) => printing.printingId === printingId);
    if (exact) return exact.market;
  }
  const normal = priced.find((printing) => printing.variant === "normal");
  if (normal) return normal.market;
  return Math.min(...priced.map((printing) => printing.market));
}

/** On a pocket: "$41" from ten dollars up, "$8.24" under. */
export function pocketPrice(value: number): string {
  if (value >= 10) return `$${Math.round(value).toLocaleString("en-US")}`;
  return `$${value.toFixed(2)}`;
}

/** A total: whole dollars, "$1,583". */
export function totalPrice(value: number): string {
  return `$${Math.round(value).toLocaleString("en-US")}`;
}

/** The sum of every priced pocket, copies counted. */
export function binderTotal(
  cards: readonly { entryId: string; quantity: number }[],
  values: Readonly<Record<string, number | null>>,
): number {
  return cards.reduce((sum, card) => {
    const value = values[card.entryId];
    return typeof value === "number" ? sum + value * Math.max(1, card.quantity) : sum;
  }, 0);
}

/**
 * The header's total: "$1,583", or "$172 · 5 priced" while some cards
 * have no price, so a partial sum never reads as the whole binder's.
 * Empty when nothing is priced.
 */
export function totalLine(
  cards: readonly { entryId: string; quantity: number }[],
  values: Readonly<Record<string, number | null>>,
): string {
  const total = binderTotal(cards, values);
  if (total <= 0) return "";
  const priced = cards.filter(
    (card) => typeof values[card.entryId] === "number",
  ).length;
  return priced < cards.length
    ? `${totalPrice(total)} · ${priced} priced`
    : totalPrice(total);
}

/** The picks in an offer, copies counted: entryId -> copies. */
export function picksTotal(
  picks: Readonly<Record<string, number>>,
  values: Readonly<Record<string, number | null>>,
): number {
  return Object.entries(picks).reduce((sum, [entryId, copies]) => {
    const value = values[entryId];
    return typeof value === "number" ? sum + value * copies : sum;
  }, 0);
}
