import {
  type BinderCard,
  type MatchCard,
  type MatchPlayer,
  type NightMatches,
  type ProfileFlare,
  getBinder,
  listBinders,
} from "../api";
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

/**
 * A night's matches in demo mode, for the events experiments: Maya a
 * mutual match, Kaito after one of your cards, Jordan holding one you
 * want. Built from the same mock as above, so the numbers agree.
 */
export async function demoNightMatches(): Promise<NightMatches> {
  const who = (key: "maya" | "kaito" | "jordan"): MatchPlayer => ({
    playerId: PEOPLE[key].playerId,
    playerSessionId: null,
    displayName: PEOPLE[key].displayName,
    avatarUrl: PEOPLE[key].avatarUrl,
    frame: PEOPLE[key].frame,
    ring: null,
    aura: null,
  });
  const asCard = (card: BinderCard): MatchCard => ({
    cardId: card.cardId,
    name: card.name,
    number: card.number,
    imageUrl: card.imageUrl,
    printingLabel: card.printingLabel,
    match: "exact",
  });
  const flareCard = (flare: ProfileFlare): MatchCard => ({
    cardId: flare.cardId,
    name: flare.cardName,
    number: flare.cardNumber,
    imageUrl: flare.imageUrl,
    printingLabel: flare.printingLabel,
    match: "exact",
  });
  const mayaHas = demoTheyHave(PEOPLE.maya.playerId).map(asCard);
  const jordanHas = demoTheyHave(PEOPLE.jordan.playerId).map(asCard);
  const mayaWants = (await demoTheyWant(PEOPLE.maya.playerId)).map(flareCard);
  const kaitoWants = (await demoTheyWant(PEOPLE.kaito.playerId)).map(flareCard);
  const theyHave = [
    { player: who("maya"), cards: mayaHas.map((card) => ({ card, source: "binder" as const, fromYourFlare: false })) },
    { player: who("jordan"), cards: jordanHas.map((card) => ({ card, source: "binder" as const, fromYourFlare: false })) },
  ].filter((row) => row.cards.length > 0);
  const theyWant = [
    { player: who("maya"), cards: mayaWants },
    { player: who("kaito"), cards: kaitoWants },
  ].filter((row) => row.cards.length > 0);
  const wantedBy = new Map<string, { card: MatchCard; names: string[] }>();
  for (const row of theyWant) {
    for (const card of row.cards) {
      const entry = wantedBy.get(card.cardId) ?? { card, names: [] };
      entry.names.push(row.player.displayName);
      wantedBy.set(card.cardId, entry);
    }
  }
  return {
    summary: {
      total: mayaHas.length + jordanHas.length + mayaWants.length + kaitoWants.length,
      cardsHuntingHere: mayaHas.length + jordanHas.length,
      playersWantYours: theyWant.length,
      mutual: mayaHas.length && mayaWants.length ? 1 : 0,
    },
    mutual:
      mayaHas.length && mayaWants.length
        ? [{ player: who("maya"), youWant: mayaHas, theyWant: mayaWants }]
        : [],
    theyHave,
    theyWant,
    bring: [...wantedBy.values()].map(({ card, names }) => ({ card, wantedBy: names, packed: false })),
    perPlayer: {},
  };
}
