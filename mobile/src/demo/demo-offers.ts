import type {
  Binder,
  TradeOfferBinder,
  TradeOfferCard,
  TradeOfferLine,
  TradeOfferView,
} from "../api";
import { offerLine } from "../trade-offer-copy";
import { DEMO_CARDS, type DemoCardKey } from "./demo-cards";
import { demoGoingBinder, demoIsPickupBinder, demoPickupBinder } from "./demo-events";
import { PEOPLE } from "./demo-people";
import { demoOpenThread, demoReceive, demoSend } from "./demo-world";

/**
 * Demo mode's two-way trade offers (2026-12-02): you send one from a
 * made-up player's binder, and a few seconds later they pick back two
 * cards from your binders, so the chat shows "Your move" with Accept,
 * Change and Decline. In memory; gone on the next launch.
 */

const YOUR_BINDERS: { id: string; name: string; cover: string; keys: DemoCardKey[] }[] = [
  {
    id: "demo-your-trade",
    name: "Trade",
    cover: "lime",
    keys: ["charizardBase", "umbreonCol", "zoroSec", "shanksSec", "pikachuBase", "rayquazaSl"],
  },
  { id: "demo-your-pc", name: "PC", cover: "gold", keys: ["luffySr", "aceEb", "gengarBase"] },
];

const yourBinders = (): TradeOfferBinder[] =>
  YOUR_BINDERS.map((binder) => ({
    id: binder.id,
    name: binder.name,
    cover: binder.cover,
    cards: binder.keys.map((key) => ({
      entryId: `${binder.id}-${key}`,
      binderId: binder.id,
      cardId: DEMO_CARDS[key].cardId,
      name: DEMO_CARDS[key].cardName,
      number: DEMO_CARDS[key].cardNumber,
      imageUrl: DEMO_CARDS[key].imageUrl,
      available: 1,
      quantity: 0,
    })),
  }));

const asOfferBinder = (binder: Binder): TradeOfferBinder => ({
  id: binder.id,
  name: binder.name,
  cover: binder.cover,
  cards: binder.cards.map((card) => ({
    entryId: card.entryId,
    binderId: binder.id,
    cardId: card.cardId,
    name: card.name,
    number: card.number,
    imageUrl: card.imageUrl,
    available: card.quantity,
    quantity: 0,
  })),
});

/** An offer's cards, as the chat message carries them. */
const messageCards = (cards: { cardId: string; name: string; number: string; imageUrl: string | null }[]) =>
  cards.map(({ cardId, name, number, imageUrl }) => ({ cardId, name, number, imageUrl }));

interface DemoOffer {
  view: TradeOfferView;
}

const offers = new Map<string, DemoOffer>();

function pick(lines: TradeOfferLine[], binders: TradeOfferBinder[]): TradeOfferCard[] {
  const all = binders.flatMap((binder) => binder.cards);
  return lines.flatMap((line) => {
    const card = all.find((entry) => entry.entryId === line.entryId);
    return card ? [{ ...card, quantity: line.quantity }] : [];
  });
}

/** The binder a demo offer was made on, and whose it is. */
function binderOf(binderId: string): { binder: Binder; playerId: string } | null {
  for (const person of Object.values(PEOPLE)) {
    const going = demoGoingBinder(person.playerId, binderId);
    if (going) return { binder: going, playerId: person.playerId };
    if (demoIsPickupBinder(person.playerId, binderId)) {
      return { binder: demoPickupBinder(), playerId: person.playerId };
    }
  }
  return null;
}

export function demoIsOfferBinder(binderId: string): boolean {
  return binderOf(binderId) !== null;
}

export function demoCreateOffer(input: {
  binderId: string;
  items: TradeOfferLine[];
  note: string | null;
}): { ok: true; offerId: string; threadId: string; ownerName: string } {
  const found = binderOf(input.binderId);
  const person = Object.values(PEOPLE).find((entry) => entry.playerId === found?.playerId) ?? PEOPLE.maya;
  const theirs = found ? [asOfferBinder(found.binder)] : [];
  const threadId = demoOpenThread(person.playerId);
  const id = `demo-offer-${Date.now()}`;
  const youGet = pick(input.items, theirs);
  const view: TradeOfferView = {
    id,
    threadId,
    status: "open",
    yourTurn: false,
    round: 1,
    note: input.note,
    updatedAt: new Date().toISOString(),
    them: { playerId: person.playerId, displayName: person.displayName, avatarUrl: person.avatarUrl },
    youGet,
    youGive: [],
    theirBinders: theirs,
    yourBinders: yourBinders(),
  };
  offers.set(id, { view });
  demoSend(
    threadId,
    offerLine("sent", "You", youGet.map((card) => card.name), input.note),
    messageCards(youGet),
  );

  /* They pick back two of yours a moment later: your move. */
  setTimeout(() => {
    const live = offers.get(id);
    if (!live || live.view.status !== "open") return;
    const give = live.view.yourBinders[0]?.cards.slice(0, 2) ?? [];
    live.view = {
      ...live.view,
      status: "countered",
      yourTurn: true,
      round: 2,
      updatedAt: new Date().toISOString(),
      youGive: give.map((card) => ({ ...card, quantity: 1 })),
    };
    demoReceive(
      threadId,
      offerLine("changed", person.displayName, give.map((card) => card.name), null),
      messageCards(give),
    );
  }, 4000);

  return { ok: true, offerId: id, threadId, ownerName: person.displayName };
}

export function demoOffer(id: string): TradeOfferView | null {
  return offers.get(id)?.view ?? null;
}

export function demoOffersFor(threadId: string): TradeOfferView[] {
  return [...offers.values()]
    .map((entry) => entry.view)
    .filter((view) => view.threadId === threadId)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export function demoAnswerOffer(
  id: string,
  answer: { action: string; get?: TradeOfferLine[]; give?: TradeOfferLine[] },
): TradeOfferView | null {
  const entry = offers.get(id);
  if (!entry) return null;
  const now = new Date().toISOString();
  if (answer.action === "accept") {
    entry.view = { ...entry.view, status: "agreed", yourTurn: false, updatedAt: now };
    demoSend(entry.view.threadId, offerLine("agreed", "You", [], null));
  } else if (answer.action === "decline") {
    entry.view = { ...entry.view, status: "declined", yourTurn: false, updatedAt: now };
    demoSend(entry.view.threadId, offerLine("declined", "You", [], null));
  } else {
    const youGet = pick(answer.get ?? [], entry.view.theirBinders);
    entry.view = {
      ...entry.view,
      status: "countered",
      yourTurn: false,
      round: entry.view.round + 1,
      updatedAt: now,
      youGet,
      youGive: pick(answer.give ?? [], entry.view.yourBinders),
    };
    demoSend(
      entry.view.threadId,
      offerLine("changed", "You", youGet.map((card) => card.name), null),
      messageCards(youGet),
    );
  }
  return entry.view;
}
