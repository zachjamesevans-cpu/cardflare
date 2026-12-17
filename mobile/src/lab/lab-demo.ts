import { type BinderCard, type ProfileFlare, getBinder, listBinders } from "../api";
import { demoTheirBinder } from "../demo/demo-offers";
import { PEOPLE } from "../demo/demo-people";

/**
 * MOCK MATCH DATA, DEMO MODE ONLY (labelled so it is never mistaken for
 * real data).
 *
 * Demo mode's made-up traders have binders whose `onYourHunts` is 0 and
 * profiles with no `match`, so the matching experiments would draw
 * nothing there. While demo mode is on, src/lab/match-data.ts asks this
 * file instead:
 *
 * - they have: the first N cards of the made-up trader's demo binder,
 *   N being the `matchCount` the demo traders route already scripts;
 * - they want: cards from YOUR OWN first trade binder (a read, never a
 *   write), so the thumbnails are cards you really hold.
 *
 * Only the experiments read it. The original demo screens are unchanged.
 */

const THEY_HAVE: Record<string, number> = {
  [PEOPLE.maya.playerId]: 3,
  [PEOPLE.kaito.playerId]: 2,
  [PEOPLE.jordan.playerId]: 1,
};
const THEY_WANT: Record<string, number> = {
  [PEOPLE.maya.playerId]: 2,
  [PEOPLE.kaito.playerId]: 1,
};

export function demoTheyHave(playerId: string): BinderCard[] {
  const binder = demoTheirBinder(playerId);
  const count = THEY_HAVE[playerId] ?? 0;
  if (!binder || count === 0) return [];
  return binder.cards.slice(0, count).map((card) => ({ ...card, onYourHunt: true }));
}

let mineCache: Promise<BinderCard[]> | null = null;
function myTradeCards(): Promise<BinderCard[]> {
  if (!mineCache) {
    mineCache = listBinders()
      .then(async ({ binders }) => {
        const trade = binders.find((binder) => binder.forTrade && binder.count > 0);
        if (!trade) return [];
        const { binder } = await getBinder(undefined, trade.id);
        return binder.cards;
      })
      .catch(() => []);
  }
  return mineCache;
}

export async function demoTheyWant(playerId: string): Promise<ProfileFlare[]> {
  const count = THEY_WANT[playerId] ?? 0;
  if (count === 0) return [];
  const mine = await myTradeCards();
  const seen = new Set<string>();
  return mine
    .filter((card) => (seen.has(card.cardId) ? false : (seen.add(card.cardId), true)))
    .slice(0, count)
    .map((card) => ({
      id: `lab-demo-${playerId}-${card.cardId}`,
      cardId: card.cardId,
      cardName: card.name,
      cardNumber: card.number,
      printingLabel: card.printingLabel,
      imageUrl: card.imageUrl,
      quantity: 1,
      direction: "want" as const,
      deckLabel: null,
      match: "exact" as const,
    }));
}
