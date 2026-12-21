import type {
  Binder,
  TradeOfferBinder,
  TradeOfferCard,
  TradeOfferLine,
  TradeOfferView,
} from "../api";
import { offerLine, sidedOfferLine } from "../trade-offer-copy";
import { haveItBody } from "../offer-message";
import { DEMO_CARDS, type DemoCardKey } from "./demo-cards";
import { demoGoingBinder, demoIsPickupBinder, demoPickupBinder } from "./demo-events";
import { PEOPLE } from "./demo-people";
import {
  demoEnsureThread,
  demoPerson,
  demoReceive,
  demoSend,
  demoThreadPerson,
  type DemoContact,
} from "./demo-world";

/**
 * Demo mode's offers, alive and offline (2026-12-02, and 2026-12-03 for
 * the founder: "please make it so i can see test offers in demo mode.
 * when i send one in here, it doesn't actually send a message ... this
 * will be good to show at vendor conventions").
 *
 * Every place an offer starts (a Flare in the Feed or a room, a hunt,
 * somebody's binder, the conversation's "+", Review offer, a change on
 * the trade screen) lands here: the conversation with that player is
 * opened (made, when there is none), the offer goes in as the message
 * card the server would write, and the offer is live in the chat.
 *
 * Then the other side answers like a person. After DEMO_REPLY_MS they
 * write a line and move, in a fixed order so a demo can be planned:
 * the 1st offer is accepted, the 2nd countered (one card swapped), the
 * 3rd accepted, the 4th declined, and round again (DEMO_REACTIONS).
 * Accepted, "We swapped" runs the normal confirmation: the binder lines
 * with Undo and "Add X to", "✓ Traded", and a row in the Trades tab.
 *
 * In memory; a fresh launch starts again.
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
  return tradeBinderFor(person);
}

/** The same binder for anybody: what a counter in demo mode picks from. */
function tradeBinderFor(person: { playerId: string; displayName: string }): Binder {
  const playerId = person.playerId;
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
  const person = demoThreadPerson(input.threadId) ?? contactOf(PEOPLE.maya);
  const id = nextOfferId();
  const youGive = input.give.map((card) => asCard(card, "yours"));
  const youGet = input.get.map((card) => asCard(card, "theirs"));
  const theirs = tradeBinderFor(person);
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
      theirBinders: [asOfferBinder(theirs)],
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
  scheduleReaction(id);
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
    const trade = demoTheirBinder(person.playerId);
    if (trade?.id === binderId) return { binder: trade, playerId: person.playerId };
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
  /** Cards of yours from the sheet's "+", with their faces. */
  give?: DemoPicked[];
}): { ok: true; offerId: string; threadId: string; ownerName: string } {
  const found = binderOf(input.binderId);
  const person = (found && demoPerson(found.playerId)) || contactOf(PEOPLE.maya);
  const theirs = found ? [asOfferBinder(found.binder)] : [];
  const threadId = demoEnsureThread(person);
  const id = nextOfferId();
  const youGet = pick(input.items, theirs);
  const youGive = (input.give ?? []).map((card) => asCard(card, "yours"));
  const view: TradeOfferView = {
    id,
    threadId,
    status: "open",
    yourTurn: false,
    round: 1,
    note: input.note,
    updatedAt: new Date().toISOString(),
    them: person,
    youGet,
    youGive,
    theirBinders: theirs,
    yourBinders: yourBinders(),
  };
  offers.set(id, { view });
  /* As the server writes it: what you give first; none, and the cards
     are all theirs. */
  demoSend(
    threadId,
    youGive.length > 0
      ? sidedOfferLine(
          "sent",
          "You",
          youGive.map((card) => card.name),
          youGet.map((card) => card.name),
          input.note,
        )
      : offerLine("sent", "You", youGet.map((card) => card.name), input.note),
    messageCards([...youGive, ...youGet]),
    youGive.length,
  );
  scheduleReaction(id);
  return { ok: true, offerId: id, threadId, ownerName: person.displayName };
}

/* ------------------------------------------------------------------ */
/* Offers on a Flare, a hunt, a room's board (2026-12-03)              */
/* ------------------------------------------------------------------ */

/** A card somebody is hunting, as an offer on it carries it. */
export interface DemoWantedCard {
  cardId: string;
  name: string;
  number: string;
  imageUrl: string | null;
  quantity: number;
}

/**
 * "I have these": cards somebody is hunting, offered from a Flare in the
 * Feed, a post, a hunt or a room's board. The server writes it as "Offer
 * on your Flare: ..." in your conversation with them; demo mode does the
 * same, and keeps it as an offer (you give the cards) so the answer,
 * the swap and the Trades tab all follow.
 */
export function demoOfferCards(input: {
  to: DemoContact;
  cards: DemoWantedCard[];
  note: string | null;
  /** Cards of yours from the review's "+": on the same, one offer. */
  give?: DemoPicked[];
}): { threadId: string; offerId: string | null } {
  const threadId = demoEnsureThread(input.to);
  /*
   * "I have it" alone is a message, as the server sends it
   * (src/lib/feed/posts.ts): no trade offer opens, so nothing pins
   * itself above the message box (founder, 2026-12-03: "it should just
   * send"). They answer in words. Only an older build's extra cards
   * from the "+" make it an offer, as the server still does.
   */
  if ((input.give ?? []).length === 0) {
    const label = (card: { name: string; quantity: number }) =>
      card.quantity > 1 ? `${card.name} ×${card.quantity}` : card.name;
    demoSend(
      threadId,
      haveItBody(input.cards.map(label), [], input.note),
      input.cards.map((card) => ({
        cardId: card.cardId,
        name: card.name,
        number: card.number,
        imageUrl: card.imageUrl,
      })),
      input.cards.length,
    );
    const first = input.cards[0]?.name ?? "it";
    setTimeout(
      () => demoReceive(threadId, `Oh amazing, you have the ${first}! What would you want for it?`),
      DEMO_REPLY_MS,
    );
    return { threadId, offerId: null };
  }
  const id = nextOfferId();
  const youGive: TradeOfferCard[] = input.cards.map((card) => ({
    entryId: `catalogue:${card.cardId}:any`,
    binderId: "",
    printingId: null,
    catalogue: true,
    cardId: card.cardId,
    name: card.name,
    number: card.number,
    imageUrl: card.imageUrl,
    available: card.quantity,
    quantity: card.quantity,
  }));
  youGive.push(...(input.give ?? []).map((card) => asCard(card, "yours")));
  offers.set(id, {
    view: {
      id,
      threadId,
      status: "open",
      yourTurn: false,
      round: 1,
      note: input.note,
      updatedAt: new Date().toISOString(),
      them: input.to,
      youGet: [],
      youGive,
      theirBinders: [asOfferBinder(tradeBinderFor(input.to))],
      yourBinders: yourBinders(),
    },
  });
  /* "I have it" (2026-12-03): what answers it, then yours from the "+". */
  const label = (card: { name: string; quantity: number }) =>
    card.quantity > 1 ? `${card.name} ×${card.quantity}` : card.name;
  demoSend(
    threadId,
    haveItBody(
      input.cards.map(label),
      (input.give ?? []).map((card) => card.name),
      input.note,
    ),
    messageCards(youGive),
    input.cards.length,
  );
  scheduleReaction(id);
  return { threadId, offerId: id };
}

/* ------------------------------------------------------------------ */
/* The other side answers (2026-12-03)                                 */
/* ------------------------------------------------------------------ */

/** How long the other side takes to answer: long enough to be read. */
export const DEMO_REPLY_MS = 3000;

/**
 * The order the other side answers in, so a demo can be planned: the
 * first offer is accepted, the second countered, the third accepted, the
 * fourth declined, and round again.
 */
export const DEMO_REACTIONS = ["accept", "counter", "accept", "decline"] as const;
export type DemoReaction = (typeof DEMO_REACTIONS)[number];

let reactions = 0;

/** The next answer in the order. */
export function demoNextReaction(): DemoReaction {
  const next = DEMO_REACTIONS[reactions % DEMO_REACTIONS.length];
  reactions += 1;
  return next;
}

let offerSeq = 0;
function nextOfferId(): string {
  offerSeq += 1;
  return `demo-offer-${Date.now()}-${offerSeq}`;
}

const contactOf = (person: { playerId: string; displayName: string; avatarUrl: string | null }) => ({
  playerId: person.playerId,
  displayName: person.displayName,
  avatarUrl: person.avatarUrl,
});

function scheduleReaction(offerId: string): void {
  setTimeout(() => demoReactTo(offerId), DEMO_REPLY_MS);
}

/**
 * The other side's move on an offer waiting on them: a friendly line and
 * an accept, a counter (one card of theirs swapped for another) or a
 * decline, as DEMO_REACTIONS says. Exported for the tests, which do not
 * wait for the timer.
 */
export function demoReactTo(offerId: string, reaction?: DemoReaction): void {
  const entry = offers.get(offerId);
  if (!entry) return;
  const view = entry.view;
  if (view.yourTurn || (view.status !== "open" && view.status !== "countered")) return;
  const move = reaction ?? demoNextReaction();
  const name = view.them.displayName;
  const now = new Date().toISOString();

  if (move === "accept") {
    entry.view = { ...view, status: "agreed", yourTurn: false, updatedAt: now };
    const count = view.youGet.length + view.youGive.length;
    demoReceive(
      view.threadId,
      count === 1 ? "Deal! I can bring it Friday 🤝" : "Deal! I can bring them Friday 🤝",
    );
    demoReceive(view.threadId, offerLine("agreed", name, [], null));
    return;
  }
  if (move === "decline") {
    entry.view = { ...view, status: "declined", yourTurn: false, updatedAt: now };
    demoReceive(view.threadId, "I'm going to hang on to mine for now. Thanks for the offer though!");
    demoReceive(view.threadId, offerLine("declined", name, [], null));
    return;
  }

  /* A counter: one card of theirs swapped for another from their binder,
     or, when nothing of theirs is on it yet, one of theirs put in. */
  const pool = view.theirBinders.flatMap((binder) => binder.cards);
  const fresh = pool.find((card) => !view.youGet.some((got) => got.cardId === card.cardId));
  if (!fresh) {
    demoReactTo(offerId, "accept");
    return;
  }
  const swapped = view.youGet.at(-1) ?? null;
  const youGet = [
    ...view.youGet.slice(0, swapped ? -1 : view.youGet.length),
    { ...fresh, quantity: 1 },
  ];
  entry.view = {
    ...view,
    status: "countered",
    yourTurn: true,
    round: view.round + 1,
    updatedAt: now,
    youGet,
  };
  /* What they say first, then the changed offer: the card, with its
     status, is the last thing in the chat, as a real counter reads. */
  demoReceive(
    view.threadId,
    swapped
      ? `Close! Could you do my ${fresh.name} instead of the ${swapped.name}?`
      : `Love it. I can throw in my ${fresh.name} for it, if you're in?`,
  );
  /* Their step, from their chair: they give what you get. */
  demoReceive(
    view.threadId,
    sidedOfferLine(
      "changed",
      name,
      youGet.map((card) => card.name),
      view.youGive.map((card) => card.name),
      null,
    ),
    messageCards([...youGet, ...view.youGive]),
    youGet.length,
  );
}

/** Cards sent to talk about: they answer with a line of their own. */
export function demoReactToShare(threadId: string, names: string[]): void {
  setTimeout(() => {
    const first = names[0] ?? "that one";
    demoReceive(
      threadId,
      names.length > 1
        ? `Ooh, nice pulls! The ${first} especially. Up for trade?`
        : `Ooh, nice ${first}! Is it up for trade?`,
    );
  }, DEMO_REPLY_MS);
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
  } else if (answer.action === "withdraw") {
    entry.view = {
      ...entry.view,
      status: "declined",
      yourTurn: false,
      withdrawnBy: "you",
      updatedAt: now,
    };
    demoSend(entry.view.threadId, "You withdrew the offer.");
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
    /* Sent back: their move again, and they make it. */
    scheduleReaction(id);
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
