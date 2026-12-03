import type {
  Binder,
  TradeOfferBinder,
  TradeOfferCard,
  TradeOfferLine,
  TradeOfferView,
} from "../api";
import { offerLine, sidedOfferLine } from "../trade-offer-copy";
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

function pick(
  lines: TradeOfferLine[],
  binders: TradeOfferBinder[],
  known: TradeOfferCard[] = [],
): TradeOfferCard[] {
  const all = [...binders.flatMap((binder) => binder.cards), ...known];
  return lines.flatMap((line) => {
    const card =
      "entryId" in line
        ? all.find((entry) => entry.entryId === line.entryId)
        : all.find(
            (entry) =>
              entry.cardId === line.cardId &&
              (entry.printingId ?? null) === (line.printingId ?? null),
          );
    return card ? [{ ...card, quantity: line.quantity }] : [];
  });
}

/* ------------------------------------------------------------------ */
/* Their binders, and offers from the conversation (2026-12-03)        */
/* ------------------------------------------------------------------ */

const THEIR_TRADE_KEYS: DemoCardKey[] = [
  "shanksSec",
  "yamatoSec",
  "luffySr",
  "lawEb3",
  "robinEb",
  "hancockEb",
  "pikachuA1",
  "mewtwoBase",
];

const theirBinderId = (playerId: string) => `demo-their-trade-${playerId}`;

/** A made-up player's trade binder, so "You get" has one to pick from. */
export function demoTheirBinder(playerId: string): Binder | null {
  const person = Object.values(PEOPLE).find((entry) => entry.playerId === playerId);
  if (!person) return null;
  return {
    id: theirBinderId(playerId),
    name: "Trades",
    forTrade: true,
    ownerId: playerId,
    ownerName: person.displayName,
    yours: false,
    isPublic: true,
    layout: 3,
    cover: "lime" as Binder["cover"],
    count: THEIR_TRADE_KEYS.length,
    onYourHunts: 0,
    cards: THEIR_TRADE_KEYS.map((key, pocket) => ({
      entryId: `${theirBinderId(playerId)}-${key}`,
      pocket,
      cardId: DEMO_CARDS[key].cardId,
      name: DEMO_CARDS[key].cardName,
      number: DEMO_CARDS[key].cardNumber,
      imageUrl: DEMO_CARDS[key].imageUrl,
      printingLabel: DEMO_CARDS[key].printingLabel,
      quantity: 1,
      note: null,
      onYourHunt: false,
    })),
  };
}

export function demoTheirBinderSummaries(playerId: string) {
  const binder = demoTheirBinder(playerId);
  if (!binder) return [];
  const { cards: _cards, ...summary } = binder;
  void _cards;
  return [{ ...summary, layout: 3 as const }];
}

/** Every card a demo offer could name: yours, theirs, the made-up deck. */
function knownCards(playerId: string): TradeOfferCard[] {
  const theirs = demoTheirBinder(playerId);
  return [
    ...(theirs ? [asOfferBinder(theirs)] : []).flatMap((binder) => binder.cards),
    ...Object.values(DEMO_CARDS).map((card) => ({
      entryId: `catalogue:${card.cardId}:any`,
      binderId: "",
      printingId: null,
      catalogue: true,
      cardId: card.cardId,
      name: card.cardName,
      number: card.cardNumber,
      imageUrl: card.imageUrl,
      available: 99,
      quantity: 0,
    })),
  ];
}

/**
 * Your picks, as a demo offer card: demo mode's catalogue and your own
 * binders are real, so the card's face rides in with the line.
 */
export interface DemoPicked {
  line: TradeOfferLine;
  cardId: string;
  name: string;
  number: string;
  imageUrl: string | null;
}

const asCard = (picked: DemoPicked, binderId = ""): TradeOfferCard => ({
  entryId:
    "entryId" in picked.line
      ? picked.line.entryId
      : `catalogue:${picked.cardId}:${picked.line.printingId ?? "any"}`,
  binderId,
  printingId: "entryId" in picked.line ? null : picked.line.printingId,
  catalogue: !("entryId" in picked.line),
  cardId: picked.cardId,
  name: picked.name,
  number: picked.number,
  imageUrl: picked.imageUrl,
  available: 99,
  quantity: picked.line.quantity,
});

/**
 * "Send offer" from the conversation's review: both sides, one message
 * carrying them with give_count, as the server writes it.
 */
export function demoCreateThreadOffer(input: {
  threadId: string;
  give: DemoPicked[];
  get: DemoPicked[];
  note: string | null;
}): { ok: true; offerId: string; threadId: string; otherName: string } {
  const playerId = input.threadId.replace(/^demo-t-/, "demo-");
  const person =
    Object.values(PEOPLE).find((entry) => entry.playerId === playerId) ?? PEOPLE.maya;
  const id = `demo-offer-${Date.now()}`;
  const youGive = input.give.map((card) => asCard(card, "yours"));
  const youGet = input.get.map((card) => asCard(card, "theirs"));
  const theirs = demoTheirBinder(person.playerId);
  offers.set(id, {
    view: {
      id,
      threadId: input.threadId,
      status: "open",
      yourTurn: false,
      round: 1,
      note: input.note,
      updatedAt: new Date().toISOString(),
      them: {
        playerId: person.playerId,
        displayName: person.displayName,
        avatarUrl: person.avatarUrl,
      },
      youGet,
      youGive,
      theirBinders: theirs ? [asOfferBinder(theirs)] : [],
      yourBinders: yourBinders(),
    },
  });
  demoSend(
    input.threadId,
    sidedOfferLine(
      "sent",
      "You",
      youGive.map((card) => card.name),
      youGet.map((card) => card.name),
      input.note,
    ),
    messageCards([...youGive, ...youGet]),
    youGive.length,
  );
  return { ok: true, offerId: id, threadId: input.threadId, otherName: person.displayName };
}

/* Jordan's two-sided offer, waiting on you (demo-world.ts message j4). */
{
  const jordan = PEOPLE.jordan;
  const theirs = demoTheirBinder(jordan.playerId);
  const theirCards = theirs ? asOfferBinder(theirs).cards : [];
  const mine = yourBinders()[0]?.cards ?? [];
  offers.set("demo-offer-jordan", {
    view: {
      id: "demo-offer-jordan",
      threadId: `demo-t-jordan`,
      status: "open",
      yourTurn: true,
      round: 1,
      note: "Both for your Zard? Can meet Friday",
      updatedAt: new Date(Date.now() - 120 * 60_000).toISOString(),
      them: {
        playerId: jordan.playerId,
        displayName: jordan.displayName,
        avatarUrl: jordan.avatarUrl,
      },
      youGet: theirCards.slice(0, 2).map((card) => ({ ...card, quantity: 1 })),
      youGive: mine.slice(0, 1).map((card) => ({ ...card, quantity: 1 })),
      theirBinders: theirs ? [asOfferBinder(theirs)] : [],
      yourBinders: yourBinders(),
    },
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
    const known = [
      ...knownCards(entry.view.them.playerId),
      ...entry.view.youGet,
      ...entry.view.youGive,
    ];
    const youGet = pick(answer.get ?? [], entry.view.theirBinders, known);
    const youGive = pick(answer.give ?? [], entry.view.yourBinders, known);
    entry.view = {
      ...entry.view,
      status: "countered",
      yourTurn: false,
      round: entry.view.round + 1,
      updatedAt: now,
      youGet,
      youGive,
    };
    demoSend(
      entry.view.threadId,
      sidedOfferLine(
        "changed",
        "You",
        youGive.map((card) => card.name),
        youGet.map((card) => card.name),
        null,
      ),
      messageCards([...youGive, ...youGet]),
      youGive.length,
    );
  }
  return entry.view;
}

/* ------------------------------------------------------------------ */
/* Your private collection (2026-12-03)                                */
/* ------------------------------------------------------------------ */

/**
 * The founder: "maybe you want to offer a card from your private
 * collection". Your real binders come from the server in demo mode;
 * this private one rides beside them so the "+" and "You give" have one
 * to show. Offered or sent, only the card goes: the server never
 * attaches a private binder to an offer (trade-offers.ts forTradeOnly).
 */
export const DEMO_PRIVATE_BINDER_ID = "demo-your-private";
const PRIVATE_KEYS: DemoCardKey[] = ["luffySr", "aceEb", "gengarBase", "umbreonBw"];

export function demoPrivateBinder(): Binder {
  return {
    id: DEMO_PRIVATE_BINDER_ID,
    name: "Private collection",
    forTrade: false,
    ownerId: "demo-you",
    ownerName: "You",
    yours: true,
    isPublic: false,
    layout: 3,
    cover: "gold" as Binder["cover"],
    count: PRIVATE_KEYS.length,
    onYourHunts: 0,
    cards: PRIVATE_KEYS.map((key, pocket) => ({
      entryId: `${DEMO_PRIVATE_BINDER_ID}-${key}`,
      pocket,
      cardId: DEMO_CARDS[key].cardId,
      name: DEMO_CARDS[key].cardName,
      number: DEMO_CARDS[key].cardNumber,
      imageUrl: DEMO_CARDS[key].imageUrl,
      printingLabel: DEMO_CARDS[key].printingLabel,
      quantity: 1,
      note: null,
      onYourHunt: false,
    })),
  };
}

export function demoPrivateBinderSummary() {
  const { cards: _cards, ...summary } = demoPrivateBinder();
  void _cards;
  return summary;
}
