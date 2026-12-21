import { heldByCard, matchFor, type MatchKind } from "@/lib/matching/schema";

/**
 * Both sides of a possible trade between two people, as a rule: which of
 * their cards are on your list, which of yours are on theirs, and the
 * binder card each one stands for. Pure, so it is tested as a rule; the
 * reads are in trade-match.ts.
 *
 * Each card is counted once per side, however many binders hold it or
 * printings of it are asked for. The bar on a profile and the compare
 * screen it opens, on both platforms, count from this one answer.
 */

export interface MatchWant {
  cardId: string;
  /** Null for any printing. */
  printingId: string | null;
  quantity: number;
}

/** One pocket of a binder. */
export interface MatchEntry {
  entryId: string;
  cardId: string;
  printingId: string | null;
  quantity: number;
  /** In a binder up for trade: taken before one from a private binder. */
  forTrade: boolean;
}

export interface MatchRow {
  cardId: string;
  /** The printing the want named, or null for any. */
  printingId: string | null;
  /** The pocket to offer from; null when it is in no binder. */
  entryId: string | null;
  quantity: number;
  match: MatchKind;
}

export interface TradePlan {
  /** Theirs, on your list. */
  get: MatchRow[];
  /** Yours, on their list. */
  give: MatchRow[];
}

const byPreference = (want: MatchWant) => (a: MatchEntry, b: MatchEntry) =>
  Number(b.printingId === want.printingId) - Number(a.printingId === want.printingId) ||
  Number(b.forTrade) - Number(a.forTrade) ||
  b.quantity - a.quantity ||
  a.entryId.localeCompare(b.entryId);

/** One side: the wants the holder can answer, one row per card. */
function side(
  wants: readonly MatchWant[],
  held: readonly { cardId: string; printingId: string | null }[],
  entries: readonly MatchEntry[],
): MatchRow[] {
  const holding = heldByCard([...held]);
  const rows = new Map<string, MatchRow>();
  for (const want of wants) {
    const match = matchFor(want, holding);
    if (!match) continue;
    const before = rows.get(want.cardId);
    if (before && (before.match === "exact" || match !== "exact")) continue;
    const pocket = entries
      .filter((entry) => entry.cardId === want.cardId && entry.quantity > 0)
      .sort(byPreference(want))[0];
    rows.set(want.cardId, {
      cardId: want.cardId,
      printingId: want.printingId,
      entryId: pocket?.entryId ?? null,
      quantity: Math.min(Math.max(1, want.quantity), pocket?.quantity ?? 1),
      match,
    });
  }
  return [...rows.values()].sort(
    (a, b) => Number(b.match === "exact") - Number(a.match === "exact"),
  );
}

export function planTrade(input: {
  myWants: readonly MatchWant[];
  theirWants: readonly MatchWant[];
  /** Their binders up for trade: the only cards of theirs to ask for. */
  theirEntries: readonly MatchEntry[];
  /** Your Have list, which is what a profile marks their wants against. */
  myCards: readonly { cardId: string; printingId: string | null }[];
  /** Every binder of yours, private ones too: the card may be offered. */
  myEntries: readonly MatchEntry[];
}): TradePlan {
  return {
    get: side(input.myWants, input.theirEntries, input.theirEntries),
    give: side(input.theirWants, input.myCards, input.myEntries),
  };
}
