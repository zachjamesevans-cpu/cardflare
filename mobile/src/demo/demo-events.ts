import type {
  PublicStore,
  GoingList,
  GoingPerson,
  Binder,
  CheckIn,
  FeedEntry,
  PostComment,
  PostDetail,
  NightMatches,
  RoomFlare,
  RoomState,
  StoreHere,
  StorePeek,
} from "../api";
import type { BinderCoverId } from "../binder-covers";
import type { RoomTimerWire } from "../room-timer-wire";
import { DEMO_CARDS, type DemoCardKey } from "./demo-cards";
import { PEOPLE, type DemoPersonKey } from "./demo-people";
import { DRAGONS_LAIR_LOGO } from "./demo-store-logo";

/**
 * Demo mode's store night (2026-11-29): the founder, "show me a good demo
 * thing in demo mode with all these new features so i can see the ui on
 * all of them." A store the phone is standing in, its trade room with
 * clocks and Flares in three games, the check-in and first-in bonus, a
 * friend's pickup with a thread, a store's post about Saturday, and a
 * night that moved. All made up, all in memory, gone on the next launch.
 */

const now = Date.now();
const ago = (minutes: number) => new Date(now - minutes * 60_000).toISOString();
const ahead = (minutes: number) => new Date(now + minutes * 60_000).toISOString();

export const DEMO_STORE: StoreHere = {
  storeId: "demo-store-lair",
  storeName: "Dragon's Lair",
  code: "DEMOLAIR",
};

const isDemoCode = (code: string) => code.toUpperCase() === DEMO_STORE.code;

/* ------------------------------------------------------------------ */
/* The room                                                            */
/* ------------------------------------------------------------------ */

const YOU_SESSION = "demo-session-you";

/*
 * The clocks never run out in demo mode (2026-11-30): "maybe the timers
 * for the games reset when they get to zero, but only in demo mode". Each
 * one counts down its own round length and starts again at zero, so the
 * banner and the room always show a live clock however long a demo runs.
 */
const loopEndsAt = (minutesLeft: number, roundMinutes: number) => {
  const period = roundMinutes * 60_000;
  const first = now + minutesLeft * 60_000;
  const t = Date.now();
  if (t < first) return new Date(first).toISOString();
  return new Date(first + Math.ceil((t - first + 1) / period) * period).toISOString();
};

const timer = (
  id: string,
  game: string,
  gameName: string,
  round: number,
  minutesLeft: number,
  roundMinutes: number,
): RoomTimerWire => ({
  id,
  game,
  gameName,
  eventName: `${gameName} weekly`,
  round,
  phase: "running",
  headline: "",
  endsAt: loopEndsAt(minutesLeft, roundMinutes),
  overtimeSinceAt: null,
  overtimeCapMs: null,
  untimedSinceAt: null,
  staticMs: null,
  nextRoundAt: null,
  nextRound: null,
});

/* Read fresh on every answer, so a clock past zero has already looped. */
const timers = () => [
  timer("demo-timer-op", "one-piece", "One Piece", 3, 32, 50),
  timer("demo-timer-pk", "pokemon", "Pokémon", 5, 3, 5),
];

const GAME_OF: Partial<Record<DemoCardKey, string>> = {
  charizardBase: "pokemon",
  charizardBw: "pokemon",
  pikachuBase: "pokemon",
  umbreonCol: "pokemon",
  umbreonBw: "pokemon",
  mewtwoBase: "pokemon",
  gengarBase: "pokemon",
  rayquazaSl: "pokemon",
  rayquazaDp: "pokemon",
};

let flareSeq = 0;
const flare = (
  who: DemoPersonKey | "you",
  card: DemoCardKey,
  extra: Partial<RoomFlare> = {},
): RoomFlare => {
  const c = DEMO_CARDS[card];
  const person = who === "you" ? null : PEOPLE[who];
  flareSeq += 1;
  return {
    id: `demo-room-flare-${flareSeq}`,
    playerSessionId: person ? `demo-session-${who}` : YOU_SESSION,
    displayName: person ? person.displayName : "You",
    cardId: c.cardId,
    cardName: c.cardName,
    game: GAME_OF[card] ?? "one-piece",
    cardNumber: c.cardNumber,
    printingId: c.printingId,
    printingLabel: c.printingLabel,
    imageUrl: c.imageUrl,
    quantity: 1,
    note: null,
    deckLabel: null,
    postedBatch: null,
    intent: "want",
    acceptsTrade: true,
    acceptsCash: false,
    createdAt: ago(flareSeq * 3),
    foundQuantity: 0,
    match: null,
    heldCount: 0,
    counterMayHave: false,
    offers: [],
    ...extra,
  };
};

/*
 * The walk-in board (2026-12-24, the trade room redesign): wants and
 * offers in two games, built so every kind of match is on it and they
 * agree with demoRoomMatches below. Kaito wants your Shanks and is
 * offering the Ace you want (a two-way trade); Maya is offering the
 * Luffy you want; Maya wants a Robin you hold in another printing.
 */
const ROOM_FLARES: RoomFlare[] = [
  flare("kaito", "shanksSec", { match: "exact", heldCount: 1 }),
  flare("kaito", "zoroEb"),
  flare("kaito", "yamatoSec"),
  flare("kaito", "aceEb", { intent: "showcase" }),
  flare("maya", "hancockEb"),
  flare("maya", "robinEb", { match: "other-printing", heldCount: 1 }),
  flare("maya", "charizardBase"),
  flare("maya", "luffySr", { intent: "showcase" }),
  flare("maya", "shanksSt", { intent: "showcase" }),
  flare("jordan", "pikachuBase"),
  flare("jordan", "umbreonCol"),
  flare("jordan", "mewtwoBase"),
  flare("jordan", "charizardBw", { intent: "showcase" }),
  flare("priya", "sanjiSec"),
  flare("priya", "gengarBase"),
  flare("leo", "yamatoEb", { intent: "showcase" }),
  flare("leo", "zoroSec", { intent: "showcase" }),
  flare("hana", "rayquazaSl"),
  flare("hana", "umbreonBw"),
  /* Maya, who has it, offered on your Luffy: the room opens Manage on
     arrival and says so above your status. */
  flare("you", "luffySr", {
    offers: [
      {
        responderSessionId: "demo-session-maya",
        displayName: "Maya Chen",
        message: "I have this one, here till close",
        quantity: 1,
        present: true,
      },
    ],
  }),
  flare("you", "aceEb"),
  flare("you", "zoroSec"),
];

const ROOM_PEOPLE: DemoPersonKey[] = ["kaito", "maya", "jordan", "priya", "leo", "hana"];

/** The walk-in room's night, so the matcher has something to key on. */
export const DEMO_WALKIN_EVENT = "demo-event-walkin";

export function demoRoom(code: string): RoomState | null {
  if (!isDemoCode(code)) return null;
  return {
    state: "room",
    joined: true,
    room: {
      name: "Walk-in trading",
      status: "open",
      storeName: DEMO_STORE.storeName,
      storeId: DEMO_STORE.storeId,
      verified: true,
      kind: "walk_in",
      startsAt: ago(90),
      endsAt: null,
      early: false,
      phase: "live",
      goingCount: ROOM_PEOPLE.length + 1,
      youGoing: true,
      eventId: DEMO_WALKIN_EVENT,
    },
    following: true,
    yourGames: ["one-piece"],
    timers: timers(),
    account: { displayName: "You" },
    you: { sessionId: YOU_SESSION, displayName: "You" },
    participants: [
      { playerSessionId: YOU_SESSION, displayName: "You", present: true, openToTrades: true },
      ...ROOM_PEOPLE.map((key) => ({
        playerSessionId: `demo-session-${key}`,
        displayName: PEOPLE[key].displayName,
        present: true,
        /* Priya is here but browsing: not open to trades. */
        openToTrades: key !== "priya",
        avatarUrl: PEOPLE[key].avatarUrl,
        frame: PEOPLE[key].frame,
        ring: PEOPLE[key].ring,
        aura: PEOPLE[key].aura,
        playerId: PEOPLE[key].playerId,
      })),
    ],
    flares: ROOM_FLARES.filter((f) => !takenDown.has(f.id)),
  };
}

const takenDown = new Set<string>();

/**
 * Your matches in the walk-in room, from the board above and your trade
 * binder (YOUR_TRADE): the same shape the server's matcher answers. A
 * card you take down leaves its match too.
 */
export function demoRoomMatches(): NightMatches {
  const live = (who: DemoPersonKey | "you", card: DemoCardKey, intent: "want" | "showcase") =>
    ROOM_FLARES.some(
      (f) =>
        !takenDown.has(f.id) &&
        f.playerSessionId === (who === "you" ? YOU_SESSION : `demo-session-${who}`) &&
        f.cardId === DEMO_CARDS[card].cardId &&
        f.intent === intent,
    );
  const player = (who: DemoPersonKey) => ({
    playerId: PEOPLE[who].playerId,
    playerSessionId: `demo-session-${who}`,
    displayName: PEOPLE[who].displayName,
    avatarUrl: PEOPLE[who].avatarUrl,
    frame: PEOPLE[who].frame,
    ring: PEOPLE[who].ring,
    aura: PEOPLE[who].aura,
  });
  const card = (key: DemoCardKey, match: "exact" | "other-printing" = "exact") => ({
    cardId: DEMO_CARDS[key].cardId,
    name: DEMO_CARDS[key].cardName,
    number: DEMO_CARDS[key].cardNumber,
    imageUrl: DEMO_CARDS[key].imageUrl,
    printingLabel: DEMO_CARDS[key].printingLabel,
    match,
  });
  const kaitoWantsShanks = live("kaito", "shanksSec", "want");
  const kaitoHasAce = live("kaito", "aceEb", "showcase") && live("you", "aceEb", "want");
  const mayaHasLuffy = live("maya", "luffySr", "showcase") && live("you", "luffySr", "want");
  const mayaWantsRobin = live("maya", "robinEb", "want");
  const mutual =
    kaitoWantsShanks && kaitoHasAce
      ? [{ player: player("kaito"), youWant: [card("aceEb")], theyWant: [card("shanksSec")] }]
      : [];
  const theyHave = [
    ...(kaitoHasAce
      ? [{ player: player("kaito"), cards: [{ card: card("aceEb"), source: "flare" as const, fromYourFlare: true }] }]
      : []),
    ...(mayaHasLuffy
      ? [{ player: player("maya"), cards: [{ card: card("luffySr"), source: "flare" as const, fromYourFlare: true }] }]
      : []),
  ];
  const theyWant = [
    ...(kaitoWantsShanks ? [{ player: player("kaito"), cards: [card("shanksSec")] }] : []),
    ...(mayaWantsRobin ? [{ player: player("maya"), cards: [card("robinEb", "other-printing")] }] : []),
  ];
  const bring = [
    ...(kaitoWantsShanks ? [{ card: card("shanksSec"), wantedBy: ["Kaito"], packed: false }] : []),
    ...(mayaWantsRobin
      ? [{ card: card("robinEb", "other-printing"), wantedBy: ["Maya Chen"], packed: false }]
      : []),
  ];
  const perPlayer: Record<string, number> = {};
  for (const entry of [...theyHave, ...theyWant]) {
    perPlayer[entry.player.playerId] = (perPlayer[entry.player.playerId] ?? 0) + entry.cards.length;
  }
  return {
    summary: {
      total: theyHave.length + theyWant.length,
      cardsHuntingHere: theyHave.reduce((n, entry) => n + entry.cards.length, 0),
      playersWantYours: theyWant.length,
      mutual: mutual.length,
    },
    mutual,
    theyHave,
    theyWant,
    bring,
    perPlayer,
  };
}

/** Found it / Take down on your own demo card: off the board until relaunch. */
export function demoTakeDown(code: string, flareId: string): boolean {
  if (!isDemoCode(code)) return false;
  takenDown.add(flareId);
  return true;
}

export function demoIsRoom(code: string): boolean {
  return isDemoCode(code);
}

/* ------------------------------------------------------------------ */
/* The banner                                                          */
/* ------------------------------------------------------------------ */

export function demoPeek(): StorePeek {
  /* Your game first, wants before offers: the server's order. */
  const ordered = [
    ...ROOM_FLARES.filter((f) => f.game === "one-piece"),
    ...ROOM_FLARES.filter((f) => f.game !== "one-piece"),
  ].filter((f) => f.playerSessionId !== YOU_SESSION);
  return {
    flareCount: ROOM_FLARES.length,
    cards: ordered.slice(0, 8).map((f) => ({
      id: f.id,
      cardName: f.cardName,
      imageUrl: f.imageUrl,
      intent: f.intent,
    })),
    timers: timers(),
  };
}

let checkedIn = false;

/** The first look of the day pays 1 and the first-in 2; after that, "Checked in". */
export function demoCheckIn(): CheckIn {
  const first = !checkedIn;
  checkedIn = true;
  return {
    store: { id: DEMO_STORE.storeId, name: DEMO_STORE.storeName, code: DEMO_STORE.code },
    earned: first ? 1 : 0,
    alreadyToday: !first,
    ultra: false,
    started: first ? 2 : 0,
  };
}

/* ------------------------------------------------------------------ */
/* The Feed                                                            */
/* ------------------------------------------------------------------ */

const PICKUP_ID = "demo-pickup-kaito";
const PICKUP_BINDER = "demo-binder-pc";
const PICKUP_CARDS: DemoCardKey[] = ["shanksSec", "yamatoEb", "luffySr", "hancockEb"];

const comment = (who: DemoPersonKey, minutes: number, body: string): PostComment => ({
  id: `demo-c-pickup-${who}-${minutes}`,
  createdAt: ago(minutes),
  playerId: PEOPLE[who].playerId,
  displayName: PEOPLE[who].displayName,
  avatarUrl: PEOPLE[who].avatarUrl,
  frame: PEOPLE[who].frame,
  ring: PEOPLE[who].ring,
  kind: "comment",
  body,
  cardName: null,
});

const pickup = {
  likes: 7,
  liked: false,
  thread: [
    comment("maya", 40, "omg he finally got it"),
    comment("jordan", 25, "that Shanks is unreal. trade me"),
  ] as PostComment[],
};

export function demoIsPickup(id: string): boolean {
  return id === PICKUP_ID;
}

export function demoPickupLike(liked: boolean): void {
  if (pickup.liked === liked) return;
  pickup.liked = liked;
  pickup.likes += liked ? 1 : -1;
}

export function demoPickupComment(
  body: string,
  me: { playerId: string; displayName: string; avatarUrl: string | null },
  mentions: PostComment["mentions"] = [],
): PostComment {
  const line: PostComment = {
    id: `demo-c-pickup-mine-${Date.now()}`,
    createdAt: new Date().toISOString(),
    playerId: me.playerId,
    displayName: me.displayName,
    avatarUrl: me.avatarUrl,
    frame: null,
    ring: null,
    kind: "comment",
    body,
    cardName: null,
    mentions,
  };
  pickup.thread.push(line);
  return line;
}

const pickupCards = () =>
  PICKUP_CARDS.map((key) => ({
    cardId: DEMO_CARDS[key].cardId,
    cardName: DEMO_CARDS[key].cardName,
    cardNumber: DEMO_CARDS[key].cardNumber,
    imageUrl: DEMO_CARDS[key].imageUrl,
  }));

export function demoPickupPost(): PostDetail {
  const p = PEOPLE.kaito;
  return {
    postId: PICKUP_ID,
    author: {
      playerId: p.playerId,
      displayName: p.displayName,
      avatarUrl: p.avatarUrl,
      frame: p.frame,
      ring: p.ring,
      aura: p.aura,
    },
    code: null,
    storeName: null,
    eventName: null,
    deckLabel: null,
    direction: "showcase",
    caption: null,
    hunt: null,
    remainingCopies: 0,
    completed: false,
    cards: [],
    yours: false,
    thread: pickup.thread,
    likes: pickup.likes,
    comments: pickup.thread.length,
    liked: pickup.liked,
    store: null,
    pickup: {
      binderId: PICKUP_BINDER,
      binderName: "PC",
      binderCover: "gold",
      postedAt: ago(55),
      cards: pickupCards(),
    },
  };
}

/** The new kinds, at the top of Following, newest first. */
export function demoEventFeed(): FeedEntry[] {
  const kaito = PEOPLE.kaito;
  /* The same Saturday the Events tab lists (2026-12-24: the post and
     the tab used to name two different days). */
  const saturday = new Date(nextDay(6, 19));
  const sunday = new Date(now + 5 * 86_400_000);
  sunday.setHours(13, 0, 0, 0);
  return [
    {
      kind: "added",
      playerId: kaito.playerId,
      displayName: kaito.displayName,
      avatarUrl: kaito.avatarUrl,
      frame: kaito.frame,
      ring: kaito.ring,
      total: PICKUP_CARDS.length,
/* A PC binder: never "you're looking for" (the server's rule). */
      onYourListCount: 0,
      cards: pickupCards().map((card) => ({ ...card, onYourList: false })),
      postId: PICKUP_ID,
      binderName: "PC",
      binderId: PICKUP_BINDER,
      binderCover: "gold",
      cardIds: PICKUP_CARDS.map((key) => DEMO_CARDS[key].cardId),
      postedAt: ago(55),
      likes: pickup.likes,
      comments: pickup.thread.length,
      liked: pickup.liked,
      section: "people",
      tab: "following",
    },
    {
      kind: "storePost",
      postId: "demo-store-post-op12",
      storeId: DEMO_STORE.storeId,
      storeName: DEMO_STORE.storeName,
      logoUrl: DRAGONS_LAIR_LOGO,
      verified: true,
      title: "OP-12 Prerelease, Saturday",
      body: "20 seats. Sleeves on the house for anyone bringing a friend who's never played.",
      imageUrl: null,
      postedAt: ago(90),
      event: {
        id: GOING_EVENT_ID,
        code: "DEMOOP12",
        name: "OP-12 Prerelease",
        startsAt: saturday.toISOString(),
        opensAt: ago(10),
        timeZone: "America/Chicago",
        playersIn: nightCount(DEMO_NIGHTS[0]),
        open: true,
      },
      likes: 12,
      comments: 0,
      liked: false,
      going: youGoingTo(GOING_EVENT_ID),
      section: "people",
      tab: "following",
    },
    {
      kind: "eventUpdate",
      eventId: "demo-event-league",
      storeId: DEMO_STORE.storeId,
      storeName: DEMO_STORE.storeName,
      eventName: "Pokémon League",
      code: "DEMOLEAG",
      startsAt: sunday.toISOString(),
      timeZone: "America/Chicago",
      cancelled: false,
      postedAt: ago(120),
      section: "people",
      tab: "following",
    },
    {
      kind: "eventUpdate",
      eventId: "demo-event-lorcana",
      storeId: DEMO_STORE.storeId,
      storeName: DEMO_STORE.storeName,
      eventName: "Lorcana Thursday",
      code: null,
      startsAt: sunday.toISOString(),
      timeZone: "America/Chicago",
      cancelled: true,
      postedAt: ago(200),
      section: "people",
      tab: "following",
    },
  ];
}

/* ------------------------------------------------------------------ */
/* Kaito's PC binder, opened from the pickup                           */
/* ------------------------------------------------------------------ */

/** The binder the pickup's tile opens: older cards first, the new four
    on page two, so it opens there with them marked NEW. */
const PC_OLDER: DemoCardKey[] = [
  "zoroSec",
  "zoroEb",
  "shanksSt",
  "yamatoSec",
  "sanjiSec",
  "robinEb",
  "aceEb",
  "charizardBase",
  "umbreonCol",
  "rayquazaSl",
];

export function demoIsPickupBinder(playerId: string, binderId: string): boolean {
  return playerId === PEOPLE.kaito.playerId && binderId === PICKUP_BINDER;
}

export function demoPickupBinder(): Binder {
  const keys = [...PC_OLDER, ...PICKUP_CARDS];
  return {
    id: PICKUP_BINDER,
    name: "PC",
    forTrade: false,
    ownerId: PEOPLE.kaito.playerId,
    ownerName: PEOPLE.kaito.displayName,
    yours: false,
    isPublic: true,
    layout: 3,
    cover: "gold",
    count: keys.length,
    onYourHunts: 0,
    cards: keys.map((key, pocket) => ({
      entryId: `demo-pc-${key}`,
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

/* ------------------------------------------------------------------ */
/* Who's going to the OP-12 Prerelease (2026-12-01)                    */
/* ------------------------------------------------------------------ */

const GOING_CODE = "DEMOOP12";
const GOING_EVENT_ID = "demo-event-op12";

/* Dragon's Lair's nights, each answering Going and Who's going
   (2026-12-01): "undefined going" was a night demo mode never answered. */
const DEMO_NIGHTS = [
  { id: GOING_EVENT_ID, code: GOING_CODE, name: "OP-12 Prerelease", size: 12 },
  { id: "demo-event-locals-1", code: "DEMOLOC1", name: "Friday Locals", size: 9 },
  { id: "demo-event-league-1", code: "DEMOLEAG", name: "Pokémon League", size: 6 },
  { id: "demo-event-locals-2", code: "DEMOLOC2", name: "Friday Locals", size: 3 },
  { id: "demo-event-locals-3", code: "DEMOLOC3", name: "Friday Locals", size: 1 },
];

/* The nights you said Going to, flipped by any of the buttons. */
const yourNights = new Set<string>();
const youGoingTo = (eventId: string) => yourNights.has(eventId);
const nightCount = (night: (typeof DEMO_NIGHTS)[number]) =>
  night.size + (youGoingTo(night.id) ? 1 : 0);

export function demoIsGoingEvent(eventId: string): boolean {
  return DEMO_NIGHTS.some((night) => night.id === eventId);
}

export function demoSetGoing(
  eventId: string,
  going: boolean,
): { youGoing: boolean; goingCount: number; posted: number } {
  if (going) yourNights.add(eventId);
  else yourNights.delete(eventId);
  const night = DEMO_NIGHTS.find((entry) => entry.id === eventId);
  return { youGoing: going, goingCount: night ? nightCount(night) : 0, posted: 0 };
}

/* Your trade binder, as Who's going shows it in demo mode. */
const YOUR_TRADE: DemoCardKey[] = ["charizardBase", "umbreonCol", "zoroSec", "shanksSec", "pikachuBase"];

type GoingSeed = {
  who: DemoPersonKey;
  binder: { name: string; cover: BinderCoverId; cards: DemoCardKey[] } | null;
  has: number;
  following: boolean;
  more?: number;
};

/* In the order they said Going; the screen's own sort puts matches first. */
const GOING_SEEDS: GoingSeed[] = [
  { who: "leo", binder: { name: "Trade", cover: "charcoal", cards: ["luffySr", "aceEb", "sanjiSec", "yamatoEb", "zoroEb"] }, has: 0, following: false },
  { who: "maya", binder: { name: "Straw Hat trades", cover: "rose", cards: ["robinEb", "hancockEb", "zoroSec", "shanksSt", "luffySr", "aceEb", "sanjiSec"] }, has: 3, following: true },
  { who: "sam", binder: null, has: 0, following: false },
  { who: "kaito", binder: { name: "Trade", cover: "gold", cards: ["charizardBw", "umbreonBw", "mewtwoBase", "gengarBase", "rayquazaDp", "pikachuBase"] }, has: 1, following: true, more: 1 },
  { who: "hana", binder: { name: "Doubles", cover: "frost", cards: ["gengarBase", "pikachuBase", "umbreonCol"] }, has: 0, following: true },
  { who: "jordan", binder: { name: "For trade", cover: "ember", cards: ["shanksSec", "yamatoSec", "zoroEb", "hancockEb"] }, has: 2, following: false },
  { who: "theo", binder: { name: "Trade", cover: "charcoal", cards: ["rayquazaSl", "charizardBase"] }, has: 0, following: false },
  { who: "ava", binder: { name: "OP trades", cover: "galaxy", cards: ["luffySr", "zoroSec", "robinEb", "sanjiSec", "yamatoEb"] }, has: 0, following: false },
  { who: "priya", binder: { name: "Trade binder", cover: "lime", cards: ["umbreonCol", "mewtwoBase", "charizardBw"] }, has: 0, following: true },
  { who: "marcus", binder: null, has: 0, following: false },
  { who: "zoe", binder: { name: "Swaps", cover: "rose", cards: ["aceEb", "shanksSt", "hancockEb"] }, has: 1, following: false },
  { who: "eli", binder: { name: "Trade", cover: "frost", cards: ["yamatoSec", "luffySr"] }, has: 0, following: false },
];

const goingBinderId = (who: DemoPersonKey) => `demo-going-${who}`;

export function demoIsGoing(code: string): boolean {
  return DEMO_NIGHTS.some((night) => night.code === code.toUpperCase());
}

export function demoGoing(code: string): GoingList {
  const night = DEMO_NIGHTS.find((entry) => entry.code === code.toUpperCase()) ?? DEMO_NIGHTS[0];
  const event = { id: night.id, name: night.name, code: night.code };
  const youGoing = youGoingTo(night.id);
  /* Only people going see who else is (2026-12-01), as the server does. */
  if (!youGoing) return { event, people: [], locked: true, count: nightCount(night) };
  const people: GoingPerson[] = GOING_SEEDS.slice(0, night.size).map((seed) => {
    const person = PEOPLE[seed.who];
    return {
      playerId: person.playerId,
      displayName: person.displayName,
      avatarUrl: person.avatarUrl,
      you: false,
      following: seed.following,
      has: seed.has,
      binder: seed.binder
        ? {
            id: goingBinderId(seed.who),
            name: seed.binder.name,
            cover: seed.binder.cover,
            count: seed.binder.cards.length,
            cards: seed.binder.cards.slice(0, 4).map((key) => ({
              cardId: DEMO_CARDS[key].cardId,
              cardName: DEMO_CARDS[key].cardName,
              imageUrl: DEMO_CARDS[key].imageUrl,
            })),
          }
        : null,
      moreBinders: seed.more ?? 0,
    };
  });
  if (youGoing) {
    people.push({
      playerId: "demo-you",
      displayName: "You",
      avatarUrl: null,
      you: true,
      following: false,
      has: 0,
      binder: {
        id: "demo-going-you",
        name: "Trade",
        cover: "lime",
        count: YOUR_TRADE.length,
        cards: YOUR_TRADE.slice(0, 4).map((key) => ({
          cardId: DEMO_CARDS[key].cardId,
          cardName: DEMO_CARDS[key].cardName,
          imageUrl: DEMO_CARDS[key].imageUrl,
        })),
      },
      moreBinders: 0,
    });
  }
  /* The server's order (going-list.ts sortGoing): you, matches, follows. */
  const sorted = people
    .map((person, index) => ({ person, index }))
    .sort(
      (a, b) =>
        Number(b.person.you) - Number(a.person.you) ||
        b.person.has - a.person.has ||
        Number(b.person.following) - Number(a.person.following) ||
        a.index - b.index,
    )
    .map(({ person }) => person);
  return { event, people: sorted, locked: false, count: sorted.length };
}

/** A going person's binder, opened from its tile. */
export function demoGoingBinder(playerId: string, binderId: string): Binder | null {
  const seed = GOING_SEEDS.find(
    (entry) => PEOPLE[entry.who].playerId === playerId && goingBinderId(entry.who) === binderId,
  );
  if (!seed?.binder) return null;
  const person = PEOPLE[seed.who];
  return {
    id: binderId,
    name: seed.binder.name,
    forTrade: true,
    ownerId: person.playerId,
    ownerName: person.displayName,
    yours: false,
    isPublic: true,
    layout: 3,
    cover: seed.binder.cover,
    count: seed.binder.cards.length,
    onYourHunts: 0,
    cards: seed.binder.cards.map((key, pocket) => ({
      entryId: `demo-going-${seed.who}-${key}`,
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

/* ------------------------------------------------------------------ */
/* Dragon's Lair's page (2026-12-01): "click on dragon's lair in demo  */
/* mode and see a fully fleshed out page"                             */
/* ------------------------------------------------------------------ */

/* Dragon's Lair as your home store, flipped by the store page. */
let homeHere = false;
export function demoSetHome(home: boolean): void {
  homeHere = home;
}

export function demoIsStore(storeId: string): boolean {
  return storeId === DEMO_STORE.storeId;
}

/** The next `weekday` (0 Sunday) at `hour`, `weeks` weeks on. */
const nextDay = (weekday: number, hour: number, weeks = 0) => {
  const day = new Date(now);
  day.setHours(hour, 0, 0, 0);
  day.setDate(day.getDate() + ((weekday - day.getDay() + 7) % 7 || 7) + weeks * 7);
  return day.toISOString();
};

export function demoStoreProfile(): PublicStore {
  const posts = demoEventFeed().filter(
    (item): item is Extract<FeedEntry, { kind: "storePost" }> => item.kind === "storePost",
  );
  const lairPost = (
    id: string,
    title: string,
    body: string,
    minutes: number,
    likes: number,
    comments: number,
  ): Extract<FeedEntry, { kind: "storePost" }> => ({
    ...posts[0],
    postId: id,
    title,
    body,
    postedAt: ago(minutes),
    event: null,
    likes,
    comments,
    liked: false,
    going: false,
  });
  const night = (
    eventId: string,
    name: string,
    startsAt: string,
    code: string,
    going: number,
  ) => ({
    eventId,
    name,
    startsAt,
    endsAt: null,
    joinCode: code,
    live: false,
    boardOpensAt: null,
    goingCount: going,
    youGoing: false,
    phase: "early" as const,
  });
  return {
    storeId: DEMO_STORE.storeId,
    name: DEMO_STORE.storeName,
    /* Its @handle (2026-12-25), from the pool players share. */
    handle: "dragonslair",
    city: "Austin",
    region: "TX",
    address: "2438 W Anderson Ln, Austin, TX 78757",
    phone: "(512) 555-0142",
    website: null,
    verified: true,
    ultra: true,
    founding: true,
    unclaimed: false,
    description:
      "Austin's home for One Piece and Pokémon. Locals every Friday, prereleases on launch weekend, and a trade table that never sleeps. Bring a binder.",
    logoUrl: DRAGONS_LAIR_LOGO,
    coverUrl: null,
    /* Late nights run past midnight (2026-12-24), so the demo shows
       overnight hours and is open whenever its room is live. */
    hours: [
      { open: "09:00", close: "01:00" },
      { open: "09:00", close: "01:00" },
      { open: "09:00", close: "01:00" },
      { open: "09:00", close: "01:00" },
      { open: "09:00", close: "01:00" },
      { open: "09:00", close: "02:00" },
      { open: "09:00", close: "02:00" },
    ],
    games: ["one-piece", "pokemon", "lorcana", "riftbound"],
    timeZone: "America/Chicago",
    openNow: true,
    casePicks: (["shanksSec", "charizardBase", "umbreonCol", "luffySr", "yamatoSec"] as DemoCardKey[]).map(
      (key) => ({
        cardId: DEMO_CARDS[key].cardId,
        cardName: DEMO_CARDS[key].cardName,
        cardNumber: DEMO_CARDS[key].cardNumber,
        imageUrl: DEMO_CARDS[key].imageUrl,
      }),
    ),
    following: true,
    home: homeHere,
    board: {
      liveNow: true,
      joinCode: DEMO_STORE.code,
      nextEventAt: null,
      nextEventName: null,
      timeZone: "America/Chicago",
    },
    upcoming: [
      { night: DEMO_NIGHTS[1], at: nextDay(5, 18) },
      { night: DEMO_NIGHTS[0], at: nextDay(6, 19) },
      { night: DEMO_NIGHTS[2], at: nextDay(0, 13) },
      { night: DEMO_NIGHTS[3], at: nextDay(5, 18, 1) },
      { night: DEMO_NIGHTS[4], at: nextDay(5, 18, 2) },
    ].map(({ night: entry, at }) => ({
      ...night(entry.id, entry.name, at, entry.code, nightCount(entry)),
      youGoing: youGoingTo(entry.id),
    }))
      .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt)),
    attribution: null,
    page: {
      stats: { followers: 1240, trades: 312, nights: 48 },
      regulars: {
        faces: (["kaito", "maya", "hana", "priya"] as DemoPersonKey[]).map((key) => ({
          playerId: PEOPLE[key].playerId,
          displayName: PEOPLE[key].displayName,
          avatarUrl: PEOPLE[key].avatarUrl,
        })),
        total: 84,
      },
      posts: [
        ...posts,
        lairPost("demo-lair-post-restock", "Restock: OP-11 booster boxes", "Back in stock at MSRP, limit two per person. Singles case refreshed too.", 60 * 26, 31, 4),
        lairPost("demo-lair-post-tables", "New trade tables", "Six more seats by the window. Come trade.", 60 * 72, 18, 2),
        lairPost("demo-lair-post-league", "Pokémon League standings", "Week 6 results are up at the counter. Ava's still undefeated.", 60 * 120, 22, 6),
      ],
    },
  };
}

/**
 * A Flare on the demo room's board, and whose it is: an offer on it
 * opens the conversation with that player (demo-offers.ts). Null for
 * one of yours, or one that is not on the board.
 */
export function demoRoomFlare(
  flareId: string,
): { flare: RoomFlare; who: DemoPersonKey } | null {
  const flare = ROOM_FLARES.find((entry) => entry.id === flareId);
  if (!flare || flare.playerSessionId === YOU_SESSION) return null;
  const who = flare.playerSessionId.replace(/^demo-session-/, "") as DemoPersonKey;
  return PEOPLE[who] ? { flare, who } : null;
}
