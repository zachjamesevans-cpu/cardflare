/**
 * The trade bar's words (2026-12-18), twinned byte for byte at
 * src/lib/players/trade-bar-copy.ts for the website's bar.
 */

/** "3 you want · wants 2 of yours"; one side alone when the other is 0; null for none. */
export function tradeBarCounts(have: number, want: number): string | null {
  const parts = [
    have > 0 ? `${have} you want` : null,
    want > 0 ? `wants ${want} of yours` : null,
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(" · ") : null;
}
