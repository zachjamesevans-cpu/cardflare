/**
 * What a new player is told, once, right after signing up.
 *
 * The founder (2026-10-15): "id like a quick 30 second introduction to
 * the app when people first sign up - such as highlighting the post a
 * flare button, a quick 30 word summary or something." Five cards now,
 * about fifty-five words, then the one button that matters - the
 * founder: "if you had to summarize cardflare into the 4-5 most eye
 * catching slides and features what would you do? ... id love to
 * highlight the binder feature". What you want (Post a Flare, Find it
 * nearby), what you have (your binders and the link that shares one, in
 * one card, then the showcase you dress), then the payoff (Meet up and
 * trade). The showcase card joined with the shop (2026-12-02), and the
 * two binder cards became one to keep it at five.
 *
 * Free of imports so the app carries a word-for-word twin
 * (mobile/src/intro-copy.ts): both sign-ups say exactly this.
 */

export interface IntroCard {
  key: "post" | "nearby" | "binders" | "showcase" | "trade";
  title: string;
  body: string;
}

export const INTRO_CARDS: readonly IntroCard[] = [
  /* Posting and the followers' answer, one moment: it was two cards. */
  {
    key: "post",
    title: "Post a Flare",
    body: "Post the cards you’re hunting. Followers like and comment.",
  },
  /* "players near you find it for you from their binders" */
  {
    key: "nearby",
    title: "Find it nearby",
    body: "Players near you check their binders and offer it to you.",
  },
  /* Binders and the link that shares one, one card since the showcase
     took a place (2026-12-02). */
  {
    key: "binders",
    title: "Your binders, your way",
    body: "Name them, pick a cover, send anyone a link.",
  },
  {
    key: "showcase",
    title: "Show off your best",
    body: "Pin your proudest cards to your profile and dress them with borders and holos.",
  },
  {
    key: "trade",
    title: "Meet up and trade",
    body: "Message, meet at the store, mark it found.",
  },
];

export const INTRO_NEXT = "Next";
export const INTRO_SKIP = "Skip";
/** The last card's button: straight into the composer. */
export const INTRO_POST = "Post your first Flare";
/** The quieter way out: the Feed, with the + pointed at. */
export const INTRO_LOOK = "Look around first";
/**
 * The other quiet way out, beside it: straight to the binders, so a new
 * player can arrive with cards to trade and not only cards to find.
 * The third card has just shown what a binder is.
 */
export const INTRO_BINDER = "Add a binder";

/**
 * The one line beside the highlighted + on a first visit to the Feed.
 * The + is your Flare as a cart now (flare-cart.ts): cards go in from
 * any card's +, and are posted from here (2026-11-27).
 */
export const SPOTLIGHT_LINE =
  "Your Flare: the cards you’re hunting. Add them from any card, then post from here.";
export const SPOTLIGHT_DISMISS = "Got it";

/*
 * The question after games, optional. Nearby needs a place to measure
 * from, and the intro's second card promises "players near you", so it
 * is asked here rather than discovered later. The founder said yes to
 * adding it (2026-10-15).
 */
export const WHERE_TITLE = "Where do you play?";
export const WHERE_BODY =
  "Your ZIP code finds players and stores near you. Just the five digits, never an address.";
export const WHERE_SKIP = "Skip for now";

/** In Settings, under Help. */
export const REPLAY_LABEL = "Replay the intro";

/*
 * THE FOUNDER'S NOTE (2026-12-05). Once, on the Feed, the first time a
 * new player opens it after the intro (never on top of the intro), and
 * again from Settings -> Help, "A note from Zach & Savannah". Their words, exactly;
 * no em dashes, which he says "make things clearly look AI".
 */
export const FOUNDER_NOTE_TITLE = "Thanks for being here";
/* Ends on a heart drawn in CardFlare green (not an emoji) and no full
   stop. The founder's edits: "delete the second sentence... the green
   heart needs to be cardflare green. and delete the period from the last
   sentence", then "delete the 'thank you for downloading cardflare'
   part". */
export const FOUNDER_NOTE_BODY =
  "People we met across a table became some of our closest friends. CardFlare exists to connect people the same way, and we hope it helps these communities grow even further";
export const FOUNDER_NOTE_SIGN = "Love, Zach & Savannah";
export const FOUNDER_NOTE_ROLE = "CardFlare Cofounders";
export const FOUNDER_NOTE_GO = "Let's go";
/** In Settings, under Help. */
export const FOUNDER_NOTE_LABEL = "A note from Zach & Savannah";

/*
 * THE TOURS. The founder: "i think we need another similar vibe, but
 * when people click the profile for the first time", then, asked what
 * else would benefit, "build 1-3 go": a store room, your own binder, and
 * Nearby. The Feed spotlight's dim, ring and bubble, one stop at a time.
 *
 * The rules, the same for every tour: a new player only (all are queued
 * when the intro ends, so an update never shows one); each shows once,
 * on the first visit to its screen; a few stops (the profile's six,
 * since the shop and the showcase joined it, is the most); Skip
 * always ends it; a stop with nothing to point at is passed over; and
 * Settings -> Help -> "Replay tips" queues them all again.
 */
export type TourId = "profile" | "room" | "binder" | "nearby" | "card";

export interface TourStop {
  key: string;
  line: string;
}

export const TOURS: Record<TourId, readonly TourStop[]> = {
  profile: [
    {
      key: "binders",
      line: "Your binders live here. Tap New to start one: name it, pick a cover, keep it public or private.",
    },
    {
      key: "share",
      line: "Send anyone a link to your profile. Open a binder to share just that one.",
    },
    /* The shop and the showcase joined the tour with them (2026-12-02). */
    { key: "shop", line: "Borders, rings and scenes. Earn Embers, or buy outright." },
    {
      key: "wand",
      line: "Edit your profile and what you wear: rings, auras, name styles and more.",
    },
    { key: "tabs", line: "Your showcase, Flares and trades, all in one place." },
    { key: "showcase", line: "Tap a showcase card, then Edit to dress it." },
  ],
  /* No "open to trades" stop: a signed-in player meets that switch in
     the composer, not on the room, so it would never be there to ring. */
  room: [
    {
      key: "board",
      line: "Everyone’s Flares in this room. Tap a card you have to offer it.",
    },
    { key: "yours", line: "Your Flares went up when you joined." },
    { key: "add", line: "Post another for this room here." },
  ],
  /* The first time you open a binder of your own, empty or not
     (2026-12-17, the founder: tips "about how they can make it a trade
     binder (public, matchable) or other ways", in place of a line of
     text on the page). */
  /* The status pill left the binder's header (2026-12-22, the
     founder: the binder screen "needs to be simplified"), so what Up
     for trade does is told at the pencil, where the switch now is. */
  binder: [
    /* One "+ Add" at the end since the plain grid (2026-12-22). */
    { key: "pockets", line: "Tap + Add to put a card in. Hold a card to move it." },
    { key: "share", line: "Send this binder’s link to anyone." },
    {
      key: "settings",
      line: "Up for trade makes this binder public and matches its cards with players near you who are hunting them. Rename it or change the cover here too.",
    },
  ],
  nearby: [
    {
      key: "wanted",
      line: "People near you who want cards you have. Message them right from here.",
    },
    { key: "location", line: "Add your ZIP to see who’s close." },
  ],
  /* The first card a new player opens. Its + is a cart, and a second
     tap is another copy, which nobody would guess (2026-11-27). The
     arts stop is passed over on a card with one art. */
  card: [
    {
      key: "add",
      line: "Tap + to add this card to your Flare. Tap again for more copies.",
    },
    {
      key: "arts",
      line: "Swipe for other arts. Each one is its own card, with its own price.",
    },
  ],
};

export const TOUR_IDS = Object.keys(TOURS) as TourId[];

/** The first tour, kept by its old name for the profile's callers. */
export const PROFILE_TOUR = TOURS.profile;

export const TOUR_NEXT = "Next";
export const TOUR_SKIP = "Skip";
export const TOUR_DONE = "Got it";
/** One line in Help for every tour, rather than one per tour. */
export const REPLAY_TIPS_LABEL = "Replay tips";

/** "1 of 3" */
export function tourCount(at: number, total: number = PROFILE_TOUR.length): string {
  return `${at + 1} of ${total}`;
}

/*
 * THE SCENES. Each card shows a small scene of the app instead of an
 * icon - the founder: "the big screen that shows all the big icons ...
 * isn't enough. maybe a screenshot of the app or something for each".
 * Drawn from the app's own pieces, with art from the games the player
 * just picked: three cards per game, bundled (public/intro and
 * mobile/assets/intro), so the intro needs no network on first launch.
 */
export type IntroGame = "one-piece" | "pokemon" | "lorcana" | "mtg" | "flesh-and-blood";

/** The three cards per game, in rail order: names for the scenes' words. */
export const INTRO_ART: Record<IntroGame, readonly [string, string, string]> = {
  "one-piece": ["Luffy", "Zoro", "Nami"],
  pokemon: ["Pikachu", "Charizard", "Umbreon"],
  lorcana: ["Mickey Mouse", "Elsa", "Stitch"],
  mtg: ["Lightning Bolt", "Llanowar Elves", "Counterspell"],
  "flesh-and-blood": ["Dorinthea", "Bravo", "Katsu"],
};

/** The game whose art the scenes use: the first picked that has some. */
export function introGame(picked: readonly string[]): IntroGame {
  for (const slug of picked) {
    if (slug in INTRO_ART) return slug as IntroGame;
  }
  /* One Piece is cardflare's home game, and Riftbound has no catalogue
     art yet, so a Riftbound player sees it too. */
  return "one-piece";
}

/** Made-up players for the second scene, nearest first. */
export const INTRO_PEOPLE = [
  { name: "Zoe", miles: "Under 2 mi" },
  { name: "Kaito", miles: "2 mi" },
  { name: "Maya", miles: "3 mi" },
] as const;

/** The first scene's poster, and the nearby scene's answer: the app's
    own word for a card somebody has put forward ("OFFERED"). */
export const INTRO_YOU = "You";
export const INTRO_OFFERED = "Offered";

/** The post scene's answer: a like count, a comment count, and the
    first comment. */
export const INTRO_LIKES = 12;
export const INTRO_COMMENT_COUNT = 3;
export const INTRO_COMMENT = {
  name: "Maya",
  body: "Saw one at the shop on Main!",
} as const;

/*
 * The binders scene: three of a player's own, by cover and name, one
 * kept private. Real covers from the seven (BINDER_COVERS); a cover has
 * no picture on it by the founder's rule, so the art stays in the cards.
 */
export const INTRO_BINDERS = [
  { cover: "lime", name: "Trades", private: false },
  { cover: "gold", name: "Grails", private: false },
  { cover: "galaxy", name: "PC", private: true },
] as const;

/*
 * Under the covers, the link that shares the first one: the card a
 * message draws for a binder link, with the player's handle on it.
 */
/** A handle for the link's title before the player has one. */
export const INTRO_HANDLE_FALLBACK = "yourname";

/** The link, in the real shape: a binder's eight-letter share code
    (app/b/[binderId]), never the handle - that is not a link that
    exists. */
export const INTRO_SHARE_LINK = "cardflare.gg/b/k7q2m9xa";

/** The link card's title, as the friend sees it: whose, and which. */
export function introShareTitle(handle: string | null | undefined): string {
  const tidy = (handle ?? "").replace(/^@/, "").trim();
  return `@${tidy || INTRO_HANDLE_FALLBACK} · ${INTRO_BINDERS[0].name}`;
}

/*
 * The showcase scene: three cards on the profile's shelf, the middle
 * one dressed in a real catalogue border - the Ice, which moves - the
 * way the Dress view dresses one.
 */
export const INTRO_SHOWCASE_BORDER = "border-ice";

/** The last scene's two messages, about the rail's last card. */
export function introChat(card: string): readonly [string, string] {
  return [`I have ${card}. Want to trade?`, "Yes! Meet at the store Thursday?"];
}
