/**
 * The words for what a confirmed trade did to the binders (2026-12-02).
 * Twinned word for word at mobile/src/trade-binder-copy.ts.
 */

export const UNDO = "Undo";
/** Where a card goes when the player has no binder up for trade yet. */
export const NEW_TRADE_BINDER = "Trade binder";

type Named = { name: string; quantity: number };

function named(cards: Named[]): string {
  const names = cards.map((card) =>
    card.quantity > 1 ? `${card.name} ×${card.quantity}` : card.name,
  );
  if (names.length <= 1) return names[0] ?? "";
  if (names.length <= 3) return `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
  return `${names.slice(0, 2).join(", ")} and ${names.length - 2} more`;
}

/** "Took Luffy ×3 out of Trades" */
export function outLine(cards: (Named & { binderName: string })[]): string {
  const binders = [...new Set(cards.map((card) => card.binderName))];
  return `Took ${named(cards)} out of ${binders.join(" and ")}`;
}

/** "Add Charizard to" — the binder picker follows it. */
export function inLine(cards: Named[]): string {
  return `Add ${named(cards)} to`;
}
