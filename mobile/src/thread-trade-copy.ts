/**
 * The button under a conversation's composer, and the row in its "⋯".
 * One name for it, the website's: src/lib/trades/thread-trade-copy.ts.
 * tests/unit/we-traded-visible.test.ts holds the two together.
 */
export const WE_TRADED = "We traded";

/** Under the form: what one tap does. No code, no Embers, no waiting. */
export const WE_TRADED_HINT =
  "One tap and it's done. Both binders update and they get a message.";

/** The chat's line once a "We traded" is confirmed (2026-12-02). */
export function tradeDoneLine(cardName: string, quantity: number): string {
  return `✓ Traded ${cardName}${quantity > 1 ? ` ×${quantity}` : ""}`;
}
