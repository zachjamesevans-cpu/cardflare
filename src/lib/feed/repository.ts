import { huntStartPosts } from "@/lib/feed/hunt-starts";
import { SHOP_ENABLED } from "@/lib/shop/shop-enabled";
import { slabOf, type Slab } from "@/lib/flares/slab";
import {
  nearbyMatchesForHolder,
  wantedSummaryOf,
  type NearbyMatch,
  type WantedSummary,
} from "@/lib/nearby/matching";
import "server-only";

import { showingAnnouncements } from "@/lib/announcements/repository";
import { findEventByJoinCode } from "@/lib/events/repository";
import {
  listRoomFlares,
  PRINTING_COLUMNS,
  toPrinting,
  type ListEntry,
  type PrintingRow,
} from "@/lib/lists/repository";
import { printingLabel } from "@/lib/cards/schema";
import { foundLast } from "@/lib/feed/card-copy";
import { listBinder } from "@/lib/lists/repository";
import { sessionsForPlayers } from "@/lib/players/accounts";
import { avatarWearFor } from "@/lib/players/equips";
import { avatarPathFor, avatarSrc } from "@/lib/players/profile-image";
import { listPlayerGames } from "@/lib/players/games";
import { TCG_GAMES, type GameSlug } from "@/lib/players/games-catalog";
import { listFollowing, type FollowedPlayer } from "@/lib/players/follows";
import { goingStates } from "@/lib/events/going";
import { listLocals, listOpenStores, type LocalStore } from "@/lib/players/locals";
import { heldFirst } from "@/lib/matching/held-first";
import { heldByCard, matchFor, type MatchKind } from "@/lib/matching/schema";
import { listCosmetics, ownedCosmetics, ownsCosmetic } from "@/lib/players/cosmetics";
import { listWants } from "@/lib/players/wants";
import { originForPlayer } from "@/lib/players/location";
import { storesNear } from "@/lib/stores/nearby";
import { storePostsFor, storePostsForFollowers } from "@/lib/stores/posts";
import { milesApart, pointForPostalCode, zipsWithin, type Point } from "@/lib/geo/zip";
import {
  DEFAULT_LOCAL_RADIUS,
  isLocalRadius,
  type LocalRadius,
} from "@/lib/local/shared";
import { SERIES } from "@/lib/packs";
import { shopSeries } from "@/lib/packs/catalog";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { threadsOnFlaresFor } from "@/lib/local/threads";
import { blockedSet } from "@/lib/players/safety";
import { withFeedSnapshot } from "./snapshot";
import { dropBlockedItems } from "./blocks";
import { answersFor, foundInPosts, socialForPosts } from "./post-queries";
import { pickupItems } from "./pickups";
import { eventUpdateItems, type EventUpdateItem } from "./event-updates";

export type { EventUpdateItem };

/** An item with the time it happened, for the Following stream. */
type Timed<T> = T & { postedAt: string };
import { wornFrame } from "@/lib/players/worn-frame";

/**
 * The Feed: the room's question asked from a sofa.
 *
 * A board tells you who has a card tonight, in this shop. This tells you the
 * same thing on a Tuesday — a board opening at your store on Friday with four
 * cards on it you are holding, and which of the people you follow are the ones
 * asking.
 *
 * Everything here is DERIVED. Nothing is authored, nobody posts to it, and
 * that is deliberate: a pilot with six players would otherwise open an empty
 * feed on its first day, which teaches "nothing happens here" more effectively
 * than having no feed at all. See PRODUCT.md.
 *
 * One flare read per board serves both item kinds below, because they are the
 * same fact at two sizes: what a whole board owes you, and which person it was.
 */

/** How many of a player's stores are worth pulling a board for. */
const LOCALS_SHOWN = 4;

/** Cards shown on a board item before it stops listing and starts counting. */
const BOARD_SAMPLE = 4;

/**
 * Cards carried on a row that draws them as a rail.
 *
 * This used to be four, on both the hunt and the recent row, and the
 * reason was the layout: four tiles were what fitted on ONE wrapped line
 * at phone width beside the "+N more" that followed them. Six wrapped and
 * stranded a lone tile on a second row.
 *
 * The rows scroll sideways now, so that reason is gone — the founder,
 * looking at a friend's hunt reading "+4 more": "it should be a carousel
 * for these types of things... so you can see all the cards." A rail has
 * no line to overflow, so the cap stops being about layout and starts
 * being about weight.
 *
 * Twenty, because a rail is still a Feed row and not a deck list. It
 * covers a hunt whole in nearly every case; past it the row keeps a
 * trailing count that opens the board, where the full list lives. The
 * payload is the reason for a ceiling at all: a pasted sixty-card deck
 * across several rows is a lot of card art to send a phone for a screen
 * somebody is scrolling past.
 */
const CARD_RAIL_CAP = 20;

/**
 * One entry per card, keeping the first of any repeat.
 *
 * A Flare carries a quantity, but the same card can still arrive twice:
 * two printings of it, or two lines of a pasted deck list. Every row that
 * draws card art was mapping Flares straight to tiles, so a repeat drew
 * the same picture twice - which the founder read off the simulator as a
 * glitch - and React saw two children with the same key, because a
 * FeedCard is identified by the CARD and a card that appears twice has
 * that id twice.
 *
 * Deduped here rather than keyed around on the clients: two identical
 * tiles are wrong on the screen whatever their keys are, and fixing it
 * once on the server fixes it on both platforms. The "added" item has
 * always done this with its own `unique` set; this is that rule, shared.
 *
 * FIRST wins, so callers sort before they call: the hunt row puts the
 * cards the viewer can answer at the front, and those are the copies
 * worth keeping.
 */
export function firstPerCard<T>(entries: T[], cardIdOf: (entry: T) => string): T[] {
  const kept = new Map<string, T>();
  for (const entry of entries) {
    const id = cardIdOf(entry);
    if (!kept.has(id)) kept.set(id, entry);
  }
  return [...kept.values()];
}

/** How far back "just added" and "traded recently" reach. */
const RECENT_DAYS = 7;

/**
 * How long an open Flare stays in the Feed. Not a week, like the news
 * items above: a Flare is a standing "I want this" or "I have this",
 * and still true until it is found or taken down (which takes it out at
 * once). The founder (2026-10-09), after a week-old Flare quietly left
 * his Feed: "go with 30 days." Read-time, so it reached back over the
 * Flares a week had already hidden.
 */
const FLARE_DAYS = 30;

/** Cards named on one "added to their binder" item before it counts instead. */
const ADDED_SAMPLE = 3;

/** Players suggested at once. A list of ten is a chore, not a suggestion. */
const SUGGESTIONS = 3;

/**
 * Rooms shown from stores the player has never been to.
 *
 * The day-one answer. Every other item on this screen is personalised —
 * a friend's hunt, a saved store's board, a trade where you play — so on
 * a new account they all return nothing and the Feed teaches "nothing
 * happens here" on the one render that decides whether anybody comes
 * back. A room open tonight is news whether or not we have been told
 * anything about the person reading it.
 *
 * Three, and below your own stores rather than above them: this is what
 * the Feed falls back on, not what it is for.
 */
const OPEN_ANYWHERE = 3;

/**
 * Recent Flares: how many rows to read, how many groups to show, and how
 * many cards to name inside one.
 *
 * Read wide and show narrow, because the read is grouped afterwards: one
 * pasted deck can be thirty rows and is one item, so a limit set at the
 * number of ITEMS wanted would return a single deck and call it a feed.
 */
const RECENT_READ = 120;

/**
 * "Wanted from you": how many of the reader's cards to ask about, how
 * many matching Flares to read, and how many to name in the item.
 *
 * A synced collection can be thousands of cards and Postgres has to be
 * handed that list, so the ask is capped - the newest Flares against the
 * first slice is a good answer, and a perfect one is not worth a query
 * that grows with somebody's binder.
 */
const WANTED_CARDS_ASKED = 400;
const WANTED_READ = 60;
const WANTED_SHOWN = 4;
/**
 * How far back a want still counts as wanted. The founder opened the
 * app to a guest's three-week-old ask with nothing to do about it; a
 * Flare from last month is a Flare the room has moved on from.
 */
const WANTED_WINDOW_DAYS = 30;
const RECENT_SHOWN = 4;

/** Cosmetics named in the shop item. Three is a look; twelve is a catalogue. */
const SHOP_SAMPLE = 3;

/** How far a "nearby store" may be, and how many to name. */
/** How far "near you" reaches, for the Feed and for Nights alike. */
export const NEARBY_RADIUS_MILES = 25;
const NEARBY_SHOWN = 4;

export interface CardFacts {
  cardName: string;
  cardNumber: string;
  imageUrl: string | null;
}

/**
 * Names, numbers and art for a set of cards.
 *
 * The board items get theirs free, because a Flare already carries them.
 * Everything derived from `trades` and `player_cards` holds a card id and
 * nothing else, so this is the one place that turns ids into something a
 * person can read. One printing per card is enough: the feed shows the art,
 * not the edition.
 */
export async function cardFacts(cardIds: string[]): Promise<Map<string, CardFacts>> {
  const facts = new Map<string, CardFacts>();
  const ids = [...new Set(cardIds)];
  if (ids.length === 0) return facts;

  const admin = getSupabaseAdmin();

  const [cards, printings] = await Promise.all([
    admin.from("cards").select("id, exact_name, canonical_card_number").in("id", ids),
    admin.from("card_printings").select("card_id, image_url").in("card_id", ids),
  ]);

  const art = new Map<string, string>();
  for (const row of printings.data ?? []) {
    if (row.image_url && !art.has(row.card_id)) art.set(row.card_id, row.image_url);
  }

  for (const row of cards.data ?? []) {
    facts.set(row.id, {
      cardName: row.exact_name,
      cardNumber: row.canonical_card_number,
      imageUrl: art.get(row.id) ?? null,
    });
  }

  return facts;
}

export interface FeedCard {
  cardId: string;
  cardName: string;
  cardNumber: string;
  imageUrl: string | null;
  /**
   * What the viewer's own binder says about it, or null for nothing.
   *
   * Nullable since a friend's hunt shows cards the viewer does NOT hold
   * — that is the point of seeing what a friend is chasing. A board's
   * sample only ever carries matches, and still does.
   */
  match: MatchKind | null;
  /**
   * The Flare behind the card, on a hunt, so "I have this" can name it.
   * Absent on the items that are not posts.
   */
  flareId?: string;
  /**
   * OFFERED when somebody has raised a hand on it, FOUND when it has
   * traded. Only this card dims - the founder: "do not gray out the
   * whole Flare. Only the specific card that has been answered."
   */
  state?: "open" | "offered" | "found";
  /** The viewer is one of the hands up. */
  youOffered?: boolean;
  /** The printing asked for, or null for any. */
  printingId?: string | null;
  /** "OP01 · SR · Alt art", or null for any printing. */
  printingLabel?: string | null;
  /** Copies asked for, and copies still wanted after what is in hand. */
  quantity?: number;
  remaining?: number;
  /** The hunt request this card answers, when the post is in a hunt. */
  huntRequestId?: string | null;
  /**
   * Why this card, in the poster's words (flares.card_note). Shown under
   * the card when it is opened; on the tile only as a small mark.
   */
  cardNote?: string | null;
  /** A card on offer that is graded, shown as "PSA 10" (lib/flares/slab.ts). */
  slab?: Slab | null;
}

export interface BoardItem {
  kind: "board";
  code: string;
  storeName: string;
  /**
   * Where the shop is, for a board at a store the player has never been
   * to. One of your own locals needs no address — you drive there — but
   * "a room is open right now" is only useful with a place attached.
   */
  city: string | null;
  /** True when this is one of the player's own stores. */
  yours: boolean;
  eventName: string;
  /** Open now, or a board taking Flares ahead of doors. */
  live: boolean;
  startsAt: string | null;
  /** The store's clock, so "Friday 7pm" means their Friday and not UTC. */
  timeZone: string;
  /** Flares on this board that the viewer's own binder answers. */
  youCanAnswer: number;
  sample: FeedCard[];
}

/**
 * What somebody you follow is hunting, in one item.
 *
 * ONE per person per posting action, not one per card. A player building
 * a deck posts thirty Flares in a sitting, and the first cut turned that
 * into thirty separate items from the same face — the founder's words:
 * "I don't want all of those notifications to show up as separate posts
 * or notifications in the feed."
 *
 * It also appears when the viewer holds NONE of it. The earlier version
 * only surfaced cards your own binder could answer, which quietly meant
 * you could not see what your friends were chasing unless you happened
 * to own it. "You can see which friends are looking for which cards" is
 * the founder's ask, and `youCanAnswer` carries the actionable part
 * without hiding the rest.
 */
export interface HuntItem {
  kind: "hunt";
  /**
   * The posting action, which is what a heart or a comment hangs off:
   * a deck of thirty cards is one post with one thread.
   */
  postId: string;
  likes: number;
  comments: number;
  /** The viewer's own heart. */
  liked: boolean;
  /**
   * The board it was posted to, or null when it was posted to nobody's
   * board at all.
   *
   * A Flare from the Flare tab is an AREA Flare: `event_id` null,
   * anchored to a postcode rather than a room. Every builder in this
   * file used to require an event, so those Flares reached no feed -
   * the founder posted one and watched nothing happen. They are hunts
   * like any other; they just have no room to send you to, so the three
   * fields that name one are absent rather than invented.
   */
  code: string | null;
  storeName: string | null;
  eventName: string | null;
  playerId: string;
  displayName: string;
  avatarUrl: string | null;
  frame: string | null;
  ring: string | null;
  /**
   * Which way the card points: wanted, or offered up.
   *
   * A hunt was always a want, so this did not exist. The rows that used
   * to be a separate "recent" kind carry both directions, and a
   * showcase post that said "is hunting" would be backwards.
   */
  direction?: "want" | "showcase";
  /** The hunt's name, when they gave it one ("Red Luffy"). */
  deckLabel: string | null;
  /** When it went up, so the card can say "12m ago". */
  postedAt: string;
  /**
   * How far the post is from the viewer, or null when either side has
   * no position: a store's pin for a board Flare, the posted postcode
   * for an area one, against the viewer's device or ZIP.
   */
  milesAway: number | null;
  /** The store behind a board Flare, for the distance above. */
  storeId: string | null;
  /** What the poster will do for it. Drawn as the Trade and Cash chips. */
  acceptsTrade: boolean;
  acceptsCash: boolean;
  /** What they wrote with it, or null. Collapsed entirely when absent. */
  note: string | null;
  /** How many people have raised a hand on any card in it. */
  offers: number;
  /**
   * The hunt the post belongs to, named in the status line. `started`
   * is true for the hunt's first post: "started a hunt", where a later
   * one reads "added 3 cards to" (hunt-starts.ts).
   */
  hunt: { id: string; name: string; started?: boolean } | null;
  /** Copies still wanted across every card shown. */
  remainingCopies: number;
  /** Every copy is in hand: nothing left to offer on. */
  completed: boolean;
  /** Every card in this batch, the ones the viewer holds first. */
  cards: FeedCard[];
  /** How many they posted, which can exceed what is shown. */
  total: number;
  /** How many of them the viewer's own binder answers. */
  youCanAnswer: number;
  /**
   * The viewer's own post, rather than somebody they follow.
   *
   * The founder: "whenever i post a flare, it should also show in my
   * feed, like how instagram does that for ur own posts." Your own
   * Flares were the one thing the Feed knew about and would not show
   * you - the hunt builder only ever accepted authors from the follow
   * list, and nobody follows themselves.
   *
   * It is a flag rather than a separate kind because it IS the same
   * item: a person, a board, and what they are chasing. Only the
   * heading above it and the line under it change, and both of those
   * live in one place.
   */
  yours: boolean;
  /**
   * Posted by somebody near you: the Nearby tab's "Flares near you". The
   * founder: "let's bring back nearby as a kinda flares near me vibe".
   * Everyone in reach, people you follow included (2026-11-27).
   */
  around?: boolean;
  /** On Nearby, from somebody you follow: a "Following" tag by the name. */
  followed?: boolean;
  /**
   * A post from somebody you do not follow, shown to a new player so the
   * Feed is not empty on day one, with why: "Popular in One Piece". The
   * founder: "i think we need something that populates into someones
   * feed when they first sign up so that things are waiting for them."
   * Real posts by real players - never made up - so an offer on one
   * reaches a person. Drawn with a "Suggested" label in the header.
   */
  suggested?: string | null;
}

/**
 * A trade that happened, at one of your stores.
 *
 * The only purely social item, and it costs nothing to produce: the trades
 * table already records every confirmed one. It is also the best advert a
 * store has, because it names a place and a night somebody actually got
 * something.
 */
export interface TradedItem {
  kind: "traded";
  storeName: string;
  eventName: string;
  requester: string;
  holder: string | null;
  cardName: string;
  cardNumber: string;
  imageUrl: string | null;
  confirmedAt: string;
}

/**
 * Somebody you follow put cards in their binder: a pickup, a post their
 * friends can like and comment on (2026-11-29, "omg he finally got it").
 * The social fields are absent before binder_pickups exists, when the
 * item is read the old way and has no thread to open.
 */
export interface AddedItem {
  kind: "added";
  playerId: string;
  displayName: string;
  avatarUrl: string | null;
  frame: string | null;
  ring: string | null;
  total: number;
  cards: (CardFacts & { cardId: string; onYourList: boolean })[];
  /** How many of them you are hunting. The reason to read the item. */
  onYourListCount: number;
  /** The pickup's own id: what its hearts and comments key on. */
  postId?: string;
  /** "their PC binder"; "their Trade binder" for player_cards. */
  binderName?: string;
  /** The binder to open, null for the Trade binder. */
  binderId?: string | null;
  /** The binder's cover (binder-covers), for its tile at the head of the row. */
  binderCover?: string;
  /** Every card that went in, for NEW on the binder's pockets when opened. */
  cardIds?: string[];
  postedAt?: string;
  likes?: number;
  comments?: number;
  liked?: boolean;
}

/**
 * People worth following, because their binder answers your list.
 *
 * The thing a general social product cannot do. Follow suggestions elsewhere
 * are a guess; here they are a query, which is why the Feed does not have the
 * cold-start problem that kills small social products. See PRODUCT.md.
 */
export interface SuggestionItem {
  kind: "suggest";
  players: {
    playerId: string;
    displayName: string;
    avatarUrl: string | null;
    frame: string | null;
    ring: string | null;
    aura: string | null;
    /** How many cards on your want list they are carrying. */
    answers: number;
    /** Said instead when they answer none of your wants: why they are
        here at all, "Active in One Piece" for a new player. */
    note?: string | null;
  }[];
}

/**
 * A notice from cardflare.
 *
 * The only authored item on the Feed, and the only one that is not a
 * player: it wears the mark rather than a face, and there is nothing to
 * follow or unfollow. The founder floated an official cardflare account
 * instead — "everyone has one following when they first load the app" —
 * and this is deliberately not that. A cardflare row in `players` would
 * be a fake person on a screen where every other face belongs to
 * somebody who stood in a shop.
 *
 * It carries its own expiry in the database, so it leaves without
 * anybody remembering to take it down.
 */
export interface AnnouncementItem {
  kind: "announcement";
  id: string;
  headline: string;
  body: string;
  linkLabel: string | null;
  /** A path on our own origin. The database refuses anything else. */
  linkHref: string | null;
}

/**
 * The two things the Feed cannot derive until the player tells it
 * something.
 *
 * Both appear only while the answer is missing and vanish the moment it
 * arrives, so this is not onboarding bolted to the top of a screen —
 * it is the screen saying which of its own questions it cannot answer
 * yet. A player with a local and a want list never sees either.
 */
export interface StartItem {
  kind: "start";
  /** `store` when they have no locals, `deck` when they have no wants. */
  topic: "store" | "deck";
}

/**
 * Open Flares, anywhere, that the reader's own collection answers.
 *
 * THE ITEM THE FEED WAS MISSING, and the reason it read as a log of
 * strangers' cards. Nine of the eleven kinds before this one were a
 * record of an event: true, inert, and identical whether you own the
 * card or have never heard of the person. This one is a fact about the
 * READER, it changes on its own, and its only resolution is a trade.
 *
 * It costs nobody anything to produce. The collection is already synced
 * and already private - "matched quietly in every room and never
 * listed" - so demand for somebody's cards is computable the moment they
 * have a binder, with no have-list to publish and no extra input at all.
 *
 * Deliberately NOT limited to recent, unlike `recent` items: a Flare
 * somebody posted a fortnight ago is still a card they want and you
 * still have it. What ages out is the room, not the wanting.
 */
export interface WantedItem {
  kind: "wanted";
  /** Everything your binder answers, which may exceed what is listed. */
  total: number;
  entries: {
    playerSessionId: string;
    /**
     * The account behind the session. Never null any more: a guest's
     * want is left out of this item altogether, because the one thing
     * this row is for — messaging them that you have it — needs an
     * inbox on the other end, and a guest has none. The founder, on
     * seeing a guest's three-week-old ask here: "there's no way for me
     * to interact with this."
     */
    playerId: string;
    /** The Flare itself, which is what "I have this" opens a thread on. */
    flareId: string;
    /** The conversation you already have open on it, if any. */
    threadId: string | null;
    displayName: string | null;
    avatarUrl: string | null;
    /** Worn, so a ring somebody paid Embers for is seen here too. */
    frame: string | null;
    ring: string | null;
    aura: string | null;
    storeName: string;
    joinCode: string;
    when: string;
    card: FeedCard;
  }[];
}

/**
 * A store you have saved, with something to come.
 *
 * THE ITEM THAT ANSWERS A TUESDAY. Every other board item requires a room
 * to be open now or a board already taking Flares, which on a pilot-size
 * roster is true on perhaps two evenings a week. Measured on the founder's
 * own account - a saved store, a want list, nothing live - the whole Feed
 * came back empty, which is the one thing PRODUCT.md says it may not be.
 *
 * So a store is news before it is live. A night on the calendar is "bring
 * it Friday", which is the spec's own example of place and time; a counter
 * code with nothing scheduled is "walk in whenever you like", which is what
 * a Counter Code is for. Only ever for stores NOT already shown as a live
 * board above, so a shop never appears twice.
 */
export interface UpcomingItem {
  kind: "upcoming";
  storeId: string;
  storeName: string;
  city: string | null;
  /** The permanent counter code, for walking in without a QR. */
  joinCode: string;
  /** The next scheduled night, when the calendar has one. */
  nextEventAt: string | null;
  nextEventName: string | null;
  nextEventCode: string | null;
  /** The store's clock, so "Friday 7pm" is their Friday and not UTC's. */
  timeZone: string;
  /** True when the store takes walk-ins on its counter code. */
  walkIn: boolean;
  /** How many cards are on your want list — what there is to go and ask for. */
  wants: number;
  /**
   * The next night's own id, for the Going button; null when the
   * calendar is empty and the card is only the counter code.
   */
  nextEventId: string | null;
  /** Who has said Going to that night, and whether you have. 0/false without one. */
  goingCount: number;
  youGoing: boolean;
}

/**
 * A Flare somebody posted lately, wherever they posted it.
 *
 * The founder, asking for this by name: "maybe most recent flares from
 * people". The board items only ever show a room that is OPEN, so a card
 * posted at a shop on Friday is invisible by Saturday morning even though
 * the person is still looking for it. This is the same fact without the
 * requirement that the room still be running.
 *
 * One row per person per store per day, so a player working through a
 * deck arrives as one answer to "who do I walk over to, and about what"
 * rather than as one row per card.
 */
export interface RecentItem {
  kind: "recent";
  /** Stable per group: the batch, or the first flare's id. */
  id: string;
  playerSessionId: string;
  /**
   * The account behind the session, or null for a guest.
   *
   * Two things at once, and deliberately one field. A session linked
   * to an account has a profile worth opening, so the row becomes a
   * link; a session that is not IS A GUEST — somebody who scanned the
   * counter code and typed a name without signing up — and a guest
   * has no profile to open, so it says so rather than looking like a
   * link that does nothing.
   *
   * The founder asked for both in one breath: "make sure that we are
   * able in the feed to click on profiles", and "if someone joins a
   * room as a guest, it should have 'guest' written after their
   * profile guest name". Null answers both.
   */
  playerId: string | null;
  displayName: string | null;
  avatarUrl: string | null;
  frame: string | null;
  ring: string | null;
  aura: string | null;
  storeName: string;
  city: string | null;
  joinCode: string;
  /** When it was posted. */
  when: string;
  /** Which way the card points, the board's own word. */
  direction: "want" | "showcase";
  /** The named hunt this belonged to, when it had one. */
  deckLabel: string | null;
  cards: FeedCard[];
  /** Cards in the group beyond the ones named. */
  more: number;
  /*
   * What the row needs to become a POST, carried so `asPost` below does
   * not have to read the table a second time. Optional because an older
   * row - or this file with FLARES_AS_POSTS off - has no use for them.
   */
  postId?: string;
  note?: string | null;
  acceptsTrade?: boolean;
  acceptsCash?: boolean;
}

/**
 * Shops near the player, whether or not they are cardflare customers.
 *
 * The half of "cardflare knows where cards are" that works with nobody
 * else present. A store listing is true on the quietest Tuesday in the
 * emptiest market, which is exactly the cold start this is for - and the
 * founder's rule holds: real shops only, never an invented one.
 *
 * VERIFIED AND ULTRA TRAVEL SEPARATELY, because they mean different
 * things. Verified is "cardflare confirmed this profile is controlled by
 * the listed business"; Ultra is a product tier. A row may show one,
 * both, or neither, and nothing here infers one from the other.
 *
 * No coordinate reaches this item. `storesNear` drops latitude and
 * longitude at the edge of the server and hands back rounded miles.
 */
export interface NearbyStoresItem {
  kind: "nearbyStores";
  stores: {
    storeId: string;
    name: string;
    city: string | null;
    /** Rounded to a tenth. A distance, never a position. */
    miles: number;
    /** True once an admin has confirmed who controls the profile. */
    verified: boolean;
    /** The commercial tier, kept apart from verification. */
    ultra: boolean;
    /** Nobody at the shop has claimed the listing yet. */
    unclaimed: boolean;
  }[];
  /**
   * True when we do not know where the player is, and the card should
   * ask instead of listing. An empty section reads as broken; a
   * question reads as a question, and is how anybody discovers the
   * feature exists at all.
   */
  needsLocation?: boolean;
  /**
   * How we placed them - a granted device position, or the ZIP on
   * their profile. Lets the card say "near 97477" rather than a bare
   * "near you", so a wrong ZIP is visible rather than mysterious.
   *
   * Optional because a client on an older build predates it: the app
   * and the server ship on different clocks, and a missing field has
   * to mean "say nothing", never a crash.
   */
  source?: "device" | "postal";
}

/**
 * A pack in the shop, and the Embers to open it with.
 *
 * Evergreen: true with nobody else in the product, which is the whole
 * reason it is here. See PRODUCT.md's round-two note - it sits below
 * everything derived, it is capped at one, and it never displaces a room.
 */
export interface PackItem {
  kind: "pack";
  slug: string;
  name: string;
  description: string;
  priceEmbers: number;
  artUrl: string | null;
  /** What the reader has to spend, so the item knows if it is reachable. */
  balance: number;
}

/**
 * Cosmetics worth a look, with what they cost.
 *
 * PRODUCT.md names this as one of three reasons the Feed earns its place:
 * "a player buys a ring today and three people at a counter notice. Rings,
 * showcases and Embers only make sense where people look at each other,
 * and the Feed is that place." Until there are people to notice, the Feed
 * is at least where they are seen.
 */
export interface ShopItem {
  kind: "shop";
  cosmetics: {
    slug: string;
    name: string;
    description: string;
    /** ring, aura, border, and the rest - the section it lives under. */
    family: string;
    costEmbers: number;
  }[];
  balance: number;
}

/**
 * Somebody near you is hunting a card you marked Trade locally.
 *
 * Nearby matching's card, and the only place a match is seen before a
 * conversation exists. Computed for the reader at read time from
 * their own list and the asks nearby; nobody else's Feed carries it,
 * and the wanter is not told until the reader answers.
 */
export interface NearbyMatchItem {
  kind: "nearbyMatch";
  /**
   * The nearest five, the way the card was drawn before "Wanted near
   * you". Kept so an app build from before it still draws something;
   * this build reads `summary`.
   */
  matches: NearbyMatch[];
  /** The top cards with a few faces each, and the totals behind them. */
  summary: WantedSummary;
}

/**
 * A store you follow, saying something.
 *
 * The founder: "a store announcing 'OP-12 prerelease Saturday, 20
 * seats' as a Flare-shaped post to its followers. This is the thing
 * that makes following worth it." The one authored item beside the
 * cardflare notice, and unlike that one it hangs off a follow: a
 * `player_locals` row, which joining a room while signed in writes and
 * the Follow button writes. Drawn as the post a Flare is - logo for
 * the face, "posted an update" where a Flare says "is hunting", the
 * same heart and thread - and when it is about an event night, "I'll
 * be there" is the same RSVP the upcoming item has always had.
 */
export interface StorePostItem {
  kind: "storePost";
  postId: string;
  storeId: string;
  storeName: string;
  /** The store's logo, or null: the card draws a storefront instead. */
  logoUrl: string | null;
  verified: boolean;
  title: string;
  body: string | null;
  /** A wide picture, 16:9, or null for words alone. */
  imageUrl: string | null;
  postedAt: string;
  /** The event night it is about, or null for plain news. */
  event: {
    /** The night, for its Going toggle (2026-12-01). */
    id: string;
    code: string;
    name: string;
    startsAt: string;
    /** When the board starts taking Flares, for "Opens Friday" while it is not. */
    opensAt: string;
    timeZone: string;
    playersIn: number;
    /** Whether "I'll be there" works right now: the board is early or live. */
    open: boolean;
  } | null;
  likes: number;
  comments: number;
  liked: boolean;
  /** The viewer already has a seat at the event. */
  going: boolean;
}

export type FeedItem =
  | AnnouncementItem
  | StorePostItem
  | EventUpdateItem
  | NearbyMatchItem
  | WantedItem
  | BoardItem
  | HuntItem
  | UpcomingItem
  | RecentItem
  | TradedItem
  | AddedItem
  | PackItem
  | ShopItem
  | NearbyStoresItem
  | SuggestionItem
  | StartItem;

/**
 * What the reader has to spend.
 *
 * Only the two evergreen items use it, and only to say whether the thing
 * they are showing is reachable today: an item that offers a pack somebody
 * cannot afford is an advert, and one that knows the difference is a
 * suggestion.
 */
async function embersBalance(playerId: string): Promise<number> {
  const { data } = await getSupabaseAdmin()
    .from("players")
    .select("embers_balance")
    .eq("id", playerId)
    .maybeSingle();

  return data?.embers_balance ?? 0;
}

/**
 * Which part of the screen an item belongs to.
 *
 * The order was always an argument - things that go stale above things
 * that do not - and it was invisible, so the Feed read as one flat pile.
 * Naming the argument turns the same list into a screen somebody can
 * scan, and it means a quiet week reads as "nothing on tonight" rather
 * than as an empty app.
 */
export type FeedSection =
  | "wanted"
  | "tonight"
  | "yours"
  | "people"
  /* Posts by people near you that you do not follow: the Nearby tab's
     "Flares near me". */
  | "around"
  /* Real posts in a new player's games, while their Feed is new. */
  | "popular"
  | "walkin"
  | "nearby"
  | "store";

/** The heading each section is drawn under, on both platforms. */
export const SECTION_TITLES: Record<FeedSection, string> = {
  wanted: "Wanted from you",
  tonight: "Coming up",
  yours: "Your flares",
  people: "People you follow",
  around: "Flares near you",
  popular: "Popular in your games",
  walkin: "Where you play",
  nearby: "Nearby stores",
  store: "New in the store",
};

function sectionFor(item: FeedItem): FeedSection {
  switch (item.kind) {
    case "wanted":
    case "nearbyMatch":
      return "wanted";
    case "announcement":
    case "board":
    case "start":
      return "tonight";
    /*
     * A night on the calendar is news; a shop that merely accepts
     * walk-ins is a place.
     *
     * Both arrived here as "upcoming" and both were filed under Tonight,
     * so a Feed with nothing actually on opened with two identical "Walk
     * in any time" cards beneath a heading promising an event. The
     * founder, looking at exactly that: "seeing two rooms that you can
     * open on the main feed maybe isn't the first thing that should be
     * showing." It is not. A store with a real date keeps its place at
     * the top; one without drops to its own quieter heading further
     * down, beside the other places.
     */
    case "upcoming":
      return item.nextEventAt ? "tonight" : "walkin";
    case "hunt":
      /* Your own post is not news about somebody else; a post from
         somebody near you that you do not follow is the Nearby tab's. */
      return item.yours
        ? "yours"
        : item.around
          ? "around"
          : item.suggested
            ? "popular"
            : "people";
    /* A shop you follow, under the same heading as the people you
       follow: it is the same relationship, and the founder's whole
       point was that following a store should read like following a
       person. */
    case "storePost":
    case "eventUpdate":
      return "people";
    case "recent":
    case "added":
    case "traded":
    case "suggest":
      return "people";
    case "nearbyStores":
      return "nearby";
    default:
      return "store";
  }
}

/**
 * Why this item is on this person's screen.
 *
 * The founder: "seeing a bunch of random cards posted just doesn't feel
 * great." A feed that explains itself stops feeling arbitrary even when
 * it is thin, and every one of these reasons was already known at the
 * moment the item was built - it was simply never said out loud.
 *
 * Written as a fragment rather than a sentence, because it is drawn as a
 * quiet line under the row and not as prose.
 */
function reasonFor(item: FeedItem): string {
  switch (item.kind) {
    case "wanted":
      return "Because these are in your collection";
    case "nearbyMatch":
      return "Because you marked these Trade locally";
    case "announcement":
      return "From cardflare";
    case "board":
      return item.yours ? "At a store you follow" : "A room open right now";
    case "upcoming":
      return "At a store you follow";
    case "hunt":
      /* Drawn as a small label inside the post's header, never as a
         line between cards - the founder: "do not interrupt the feed
         with separate text between cards." */
      if (item.around) return "Near you";
      if (item.suggested) return item.suggested;
      return item.yours ? "Your Flare" : "Because you follow them";
    case "added":
      return "Because you follow them";
    case "eventUpdate":
      return `Because you follow ${item.storeName}`;
    case "storePost":
      return `Because you follow ${item.storeName}`;
    case "recent":
      return `Posted at ${item.storeName}`;
    case "traded":
      return "At a store you go to";
    case "suggest":
      return "Their binders answer your wants";
    case "nearbyStores":
      /* The reason has to track the model, and this one did not: it
         still said "shops near the ones you have saved" for a week
         after the origin stopped being a saved store. A reason line
         that describes a rule we no longer follow is worse than none,
         because it is the sentence a reader trusts to explain why they
         are looking at something. */
      if (item.needsLocation) return "Tell us roughly where you are";

      return item.source === "postal" ? "Near your ZIP code" : "Near you right now";
    case "pack":
    case "shop":
      return "Yours to spend Embers on";
    case "start":
      /* No line above the starters: the founder, "delete the 'the feed
         cannot answer this one for you' text at top" (2026-11-25). */
      return "";
  }
}

/** One item, with the two things the screen needs to place it. */
export type FeedEntry = FeedItem & {
  section: FeedSection;
  reason: string;
  tab: FeedTab;
};

/**
 * The three filters over the Feed: Following, Nearby and My Flares.
 * Decided here so the two clients cannot file the same item under
 * different tabs.
 *
 * Following is people: their Flares, YOURS, what everyone added and
 * traded, who to follow next, and the store's own news at the tail.
 * Nearby is places and the cards wanted around you. My Flares is
 * yours.
 *
 * MY FLARES WENT AND CAME BACK, and the way it came back is the part
 * worth reading. It was cut as "a second door" to a list that already
 * had a tab, and the founder asked for it again: "bring back the my
 * flares tab so everything is equally split into 3 tabs at the top."
 *
 * It is NOT a third destination for your posts. `tabFor` still files
 * them under Following, so posting still changes the feed you are
 * looking at - the thing the cut was really about, and the Instagram
 * behaviour the founder asked for before it. My Flares is a view of
 * the same posts, not a place they are moved to, so `belongsToTab`
 * reads the post's own `yours` rather than its `tab`. One item can sit
 * under two filters; nothing has to agree about which one owns it.
 *
 * AND THEN IT WENT AGAIN (2026-10-11), on the app first: the founder,
 * "is my flares even useful anymore now that they're displaying in your
 * own profile?" Nearby took the second slot in the tab bar the same
 * day, so neither client draws a filter row now: the Feed tab is
 * Following and the Nearby tab is Nearby, on the app and the website
 * alike. `mine` stays a value here because an installed build or an old
 * link may still name it; both clients land it on Following.
 */
/**
 * The heading a section is drawn under, or null when it should not be
 * drawn at all.
 *
 * "YOUR FLARES" is the one section whose every post already says so:
 * each carries a "Your Flare" badge in its own header, and since the
 * filter came back there is a whole tab with the same name. A heading
 * over them is the third telling of one fact, and it was spending the
 * vertical space the founder asked to get back - "see how under
 * 'following' there's a big gap? close that gap."
 *
 * A heading earns its line by saying something the posts beneath it do
 * not. "People you follow" and "Nearby stores" do; this one does not.
 */
export function sectionHeading(section: FeedSection | undefined): string | null {
  if (!section) return null;
  if (section === "yours") return null;
  return SECTION_TITLES[section] ?? null;
}

export type FeedTab = "following" | "nearby" | "mine";

export const TAB_TITLES: Record<FeedTab, string> = {
  following: "Following",
  nearby: "Nearby",
  mine: "My Flares",
};

/**
 * Whether an item shows under a filter. Both clients call this, so the
 * website and the app can never disagree about what a tab contains.
 *
 * Two forgiving cases, both about version skew - the app ships on
 * TestFlight's clock and the server on Vercel's:
 *
 * - An item with NO tab is from a server older than tabs, and shows
 *   everywhere rather than nowhere.
 * - An item filed under a tab THIS BUILD HAS NEVER HEARD OF shows
 *   everywhere too. Matching only the known tabs would hide it
 *   completely, which is how a new server would silently empty an old
 *   phone's feed.
 */
export function belongsToTab(
  item: { tab?: FeedTab; yours?: boolean },
  tab: FeedTab,
): boolean {
  if (tab === "mine") return item.yours === true;
  if (!item.tab) return true;
  if (item.tab === tab) return true;
  return !FEED_TAB_VALUES.includes(item.tab);
}

/** The filters this build knows, in the order they are drawn. */
export const FEED_TAB_VALUES: FeedTab[] = ["following", "nearby", "mine"];

export function tabFor(item: FeedItem, section: FeedSection): FeedTab {
  /* Your own Flares sit in the main feed with everyone else's, still
     under their own "Your flares" heading so they are not mistaken for
     somebody you follow. */
  if (section === "yours") return "following";
  if (item.kind === "start" && item.topic === "deck") return "following";
  if (
    section === "people" ||
    section === "popular" ||
    section === "store" ||
    item.kind === "announcement" ||
    item.kind === "storePost"
  ) {
    return "following";
  }
  return "nearby";
}

/**
 * Draw a Flare somebody posted at a store as a POST, like every other
 * Flare in the Feed, rather than as the older row with a rail and a
 * button.
 *
 * The founder, looking at the two side by side: "look at the my flares
 * section. the goal is to have that design be the main feed, but also so
 * I can revert back to what it ats now if i dont like it."
 *
 * So it is one constant. The old row is still built, still typed, still
 * drawn by both clients - flip this to false and the Feed goes back to
 * exactly what it was, with no other edit anywhere.
 *
 * What changes when it is true: these rows become the same `hunt` shape
 * the rest of the Feed uses, which means they inherit the post design,
 * the heart, the thread and "I have this" without any of that being
 * written a second time. It is the same event either way - somebody
 * posted Flares at a shop - and it was only ever two shapes by accident.
 */
const FLARES_AS_POSTS = true;

/**
 * A store Flare, redrawn as the post every other Flare is.
 *
 * It is the same event in both shapes: somebody posted cards at a shop.
 * One shape had a rail, a button and no way to answer; the other has the
 * card, the chips, a heart and a thread. Keeping two was an accident of
 * the order they were written in.
 *
 * Returns the row UNCHANGED when the flag is off, or when the poster has
 * no account behind their session - a post hangs off a person, and a
 * guest in a room is answerable there rather than followable here.
 */
function asPost(item: RecentItem): FeedItem {
  if (!FLARES_AS_POSTS || !item.playerId || !item.postId) return item;

  return {
    kind: "hunt",
    postId: item.postId,
    /* Filled in by decorateHunts, one query for every post on screen. */
    likes: 0,
    comments: 0,
    liked: false,
    code: item.joinCode,
    storeName: item.storeName,
    /* A store row names the shop, never the night. */
    eventName: null,
    playerId: item.playerId,
    displayName: item.displayName ?? "A player",
    avatarUrl: item.avatarUrl,
    frame: item.frame,
    ring: item.ring,
    direction: item.direction,
    deckLabel: item.deckLabel,
    postedAt: item.when,
    /* Distance belongs to an area Flare, which knows a postcode. This
       one knows a shop, and says so in the button instead. */
    milesAway: null,
    storeId: null,
    acceptsTrade: item.acceptsTrade ?? true,
    acceptsCash: item.acceptsCash ?? false,
    note: item.note ?? null,
    offers: 0,
    hunt: null,
    remainingCopies: 0,
    completed: false,
    total: item.cards.length + item.more,
    youCanAnswer: item.cards.filter((card) => card.match).length,
    cards: item.cards,
    yours: false,
  };
}

/** ISO for "this many days ago", the cut both recent items share. */
function since(days: number): string {
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
}

/**
 * Trades confirmed lately at the stores this player goes to.
 *
 * Deliberately the whole store rather than only people they follow: the point
 * of the item is that Friday is worth turning up to, and a stranger's trade
 * says that as well as a friend's does.
 */
async function tradedItems(storeIds: string[]): Promise<TradedItem[]> {
  if (storeIds.length === 0) return [];
  const admin = getSupabaseAdmin();

  const { data: events } = await admin
    .from("events")
    .select("id, name, store_id")
    .in("store_id", storeIds);

  const byEvent = new Map((events ?? []).map((row) => [row.id, row]));
  if (byEvent.size === 0) return [];

  const { data: trades, error } = await admin
    .from("trades")
    .select("event_id, requester_session_id, holder_session_id, card_id, confirmed_at")
    .in("event_id", [...byEvent.keys()])
    .gt("confirmed_at", since(RECENT_DAYS))
    .order("confirmed_at", { ascending: false })
    .limit(5);

  if (error || !trades?.length) return [];

  const sessionIds = trades.flatMap((row) =>
    [row.requester_session_id, row.holder_session_id].filter(
      (id): id is string => !!id,
    ),
  );

  const [{ data: sessions }, { data: stores }, facts] = await Promise.all([
    admin.from("player_sessions").select("id, display_name").in("id", sessionIds),
    admin.from("stores").select("id, name").in("id", storeIds),
    cardFacts(trades.map((row) => row.card_id)),
  ]);

  const nameOf = new Map((sessions ?? []).map((row) => [row.id, row.display_name]));
  const storeName = new Map((stores ?? []).map((row) => [row.id, row.name]));

  return trades.flatMap((row) => {
    /* Filtered to these rooms above, so the id is there; the column
       is nullable now for trades confirmed in a conversation. */
    const event = row.event_id ? byEvent.get(row.event_id) : undefined;
    const card = facts.get(row.card_id);
    const requester = row.requester_session_id
      ? nameOf.get(row.requester_session_id)
      : null;
    if (!event || !card || !requester) return [];

    return [
      {
        kind: "traded" as const,
        storeName: storeName.get(event.store_id) ?? "a store",
        eventName: event.name,
        requester,
        /* Null is a real answer: a trade with somebody who never tapped
           "offer" is recorded partnerless, and saying so is honest. */
        holder: row.holder_session_id
          ? (nameOf.get(row.holder_session_id) ?? null)
          : null,
        ...card,
        confirmedAt: row.confirmed_at,
      },
    ];
  });
}

/**
 * Cards the people this player follows have just put in their binder.
 *
 * Grouped per person rather than per card: "Alexandrina added 3 cards" is one
 * thing that happened, and three separate items for it would be a wall.
 */
async function addedItems(
  followed: Map<
    string,
    {
      playerId: string;
      displayName: string;
      avatarUrl: string | null;
      frame: string | null;
      ring: string | null;
    }
  >,
  playerBySession: Map<string, string>,
  wanted: Set<string>,
): Promise<AddedItem[]> {
  const sessionIds = [...playerBySession.keys()];
  if (sessionIds.length === 0) return [];

  const { data, error } = await getSupabaseAdmin()
    .from("player_cards")
    .select("player_session_id, card_id, created_at")
    .in("player_session_id", sessionIds)
    .gt("created_at", since(RECENT_DAYS))
    .order("created_at", { ascending: false })
    .limit(40);

  if (error || !data?.length) return [];

  const byPlayer = new Map<string, string[]>();
  for (const row of data) {
    const owner = playerBySession.get(row.player_session_id);
    if (!owner) continue;
    byPlayer.set(owner, [...(byPlayer.get(owner) ?? []), row.card_id]);
  }

  const facts = await cardFacts(data.map((row) => row.card_id));

  return [...byPlayer.entries()].flatMap(([owner, cardIds]) => {
    const person = followed.get(owner);
    if (!person) return [];

    const unique = [...new Set(cardIds)];

    return [
      {
        kind: "added" as const,
        playerId: person.playerId,
        displayName: person.displayName,
        avatarUrl: person.avatarUrl,
        frame: person.frame,
        ring: person.ring,
        total: unique.length,
        onYourListCount: unique.filter((id) => wanted.has(id)).length,
        cards: unique.slice(0, ADDED_SAMPLE).flatMap((cardId) => {
          const card = facts.get(cardId);
          return card ? [{ cardId, ...card, onYourList: wanted.has(cardId) }] : [];
        }),
      },
    ];
  });
}

/**
 * Players carrying cards from this player's want list, who they do not
 * already follow.
 *
 * One query over `player_cards` rather than a scan of every account: the want
 * list is short, and the cards on it are the whole question.
 */
async function suggestionItem(
  playerId: string,
  wanted: Set<string>,
  alreadyFollowing: Set<string>,
): Promise<SuggestionItem[]> {
  if (wanted.size === 0) return [];
  const admin = getSupabaseAdmin();

  const { data: rows, error } = await admin
    .from("player_cards")
    .select("player_session_id, card_id")
    .in("card_id", [...wanted])
    .limit(400);

  if (error || !rows?.length) return [];

  const { data: sessions } = await admin
    .from("player_sessions")
    .select("id, player_id")
    .in("id", [...new Set(rows.map((row) => row.player_session_id))]);

  const ownerOf = new Map(
    (sessions ?? []).flatMap((row) =>
      row.player_id ? [[row.id, row.player_id] as const] : [],
    ),
  );

  /* Distinct cards per player: somebody holding four copies of one card is
     not four reasons to follow them. */
  const answers = new Map<string, Set<string>>();
  for (const row of rows) {
    const owner = ownerOf.get(row.player_session_id);
    if (!owner || owner === playerId || alreadyFollowing.has(owner)) continue;
    answers.set(owner, (answers.get(owner) ?? new Set()).add(row.card_id));
  }

  const ranked = [...answers.entries()]
    .sort((a, b) => b[1].size - a[1].size)
    .slice(0, SUGGESTIONS);

  if (ranked.length === 0) return [];

  const [{ data: players }, faces] = await Promise.all([
    admin
      .from("players")
      .select("id, display_name")
      .in(
        "id",
        ranked.map(([id]) => id),
      ),
    /* Dressed, like every other face on this screen. A suggestion is a
       person you might follow; showing them undressed is showing them
       as less than they made themselves. */
    facesFor(ranked.map(([id]) => id)),
  ]);

  const byId = new Map((players ?? []).map((row) => [row.id, row]));

  return [
    {
      kind: "suggest",
      players: ranked.flatMap(([id, cards]) => {
        const person = byId.get(id);
        return person
          ? [
              {
                playerId: id,
                displayName: person.display_name,
                ...(faces.get(id) ?? NO_FACE),
                answers: cards.size,
              },
            ]
          : [];
      }),
    },
  ];
}

/**
 * One store's board, and the people on it worth naming.
 *
 * Lifted out of `listFeed` so the stores a player saved and the stores
 * with something on tonight go through exactly the same reading — and
 * so the reads happen side by side rather than one store at a time.
 * Seven stores of sequential round trips is a screen that arrives late
 * on a shop's wifi, which is where this screen is actually opened.
 */
async function boardWithHunts(
  local: LocalStore,
  yours: boolean,
  held: ReturnType<typeof heldByCard>,
  followed: Map<
    string,
    {
      playerId: string;
      displayName: string;
      avatarUrl: string | null;
      frame: string | null;
      ring: string | null;
    }
  >,
  playerBySession: Map<string, string>,
  /* Whose feed this is, so their own posts can be told apart from the
     people they follow. `followed` carries them as an author. */
  viewerId: string,
): Promise<FeedItem[]> {
  const code = local.liveNow ? local.joinCode : local.nextEventCode;
  if (!code) return [];

  const event = await findEventByJoinCode(code);
  if (!event) return [];

  const flares = await listRoomFlares(event.id);

  /* Matched once, read twice: the board's count and the people below it. */
  const answerable = flares.flatMap((flare) => {
    const match = matchFor(flare, held);
    if (!match) return [];
    return [{ flare, match }];
  });

  const eventName = local.liveNow
    ? (event.name ?? "Trading now")
    : (local.nextEventName ?? event.name);

  const items: FeedItem[] = [
    {
      kind: "board",
      code,
      storeName: local.name,
      city: local.city,
      yours,
      eventName,
      live: local.liveNow,
      startsAt: local.liveNow ? null : local.nextEventAt,
      timeZone: event.storeTimeZone,
      /*
       * Flares, not cards: two players wanting the same card are two
       * people you could help, and that is what the number is for.
       */
      youCanAnswer: answerable.length,
      /*
       * The PICTURES are one per card, though - the same rule the hunt
       * and recent rows follow, and for the same two reasons: a board
       * where three people want the same card drew it three times, and
       * a FeedCard is keyed by the card, so React saw one key twice.
       */
      sample: firstPerCard(answerable, (entry) => entry.flare.cardId)
        .slice(0, BOARD_SAMPLE)
        .map(({ flare, match }) => ({
          cardId: flare.cardId,
          cardName: flare.cardName,
          cardNumber: flare.cardNumber,
          imageUrl: flare.imageUrl,
          match,
        })),
    },
  ];

  /*
   * The same board again, read as people rather than cards: a
   * stranger's Flare is a board entry, a friend's is a plan.
   *
   * Grouped by poster AND posting action, so a deck put up in one
   * sitting is one item. A Flare with no batch — posted alone, or
   * before batches existed — falls back to its own id, which makes it
   * a group of one rather than lumping every loose card together.
   */
  const hunts = new Map<string, { flare: ListEntry; match: MatchKind | null }[]>();

  for (const flare of flares) {
    /* Wants and offers alike: a board takes both, and the Feed draws
       both, each the way the post says. */
    const author = playerBySession.get(flare.playerSessionId);
    if (!author || !followed.has(author)) continue;

    const key = `${author}::${flare.postedBatch ?? flare.id}`;
    hunts.set(key, [
      ...(hunts.get(key) ?? []),
      { flare, match: matchFor(flare, held) },
    ]);
  }

  for (const [key, group] of hunts) {
    const person = followed.get(key.split("::")[0]);
    if (!person) continue;

    /* The ones they can act on first: a friend's list is worth
       reading, and the card in your binder is worth reading first.
       Your own post is left as you posted it. */
    const ordered = heldFirst(
      group,
      (entry) => key.split("::")[0] !== viewerId && entry.match !== null,
    );

    /*
     * ONE TILE PER CARD, not one per Flare.
     *
     * A Flare carries a quantity, but somebody can still post the same
     * card twice - two printings of it, or the same card on two lines of
     * a pasted deck list - and each one arrived here as its own entry.
     * The row then drew the same picture twice, which the founder read
     * off the simulator as a glitch, and React saw it as two children
     * with the same key, because a FeedCard carries the CARD's id and a
     * card that appears twice has it twice.
     *
     * Deduping here rather than keying around it on the client: two
     * identical tiles are wrong on the screen whatever their keys are,
     * and the "added" item has always done exactly this with its
     * `unique` set. Sorted first, so the copy that survives is the one
     * the viewer can answer.
     */
    const cards = firstPerCard(ordered, (entry) => entry.flare.cardId);

    items.push({
      kind: "hunt",
      postId: key.split("::")[1] ?? ordered[0].flare.id,
      /* Filled in by decorateHunts once every board is read: one query
         for every post on the screen rather than one per store. */
      likes: 0,
      comments: 0,
      liked: false,
      code,
      storeName: local.name,
      eventName,
      playerId: person.playerId,
      displayName: person.displayName,
      avatarUrl: person.avatarUrl,
      frame: person.frame,
      ring: person.ring,
      direction: ordered[0]?.flare.intent === "showcase" ? "showcase" : "want",
      deckLabel: ordered[0]?.flare.deckLabel ?? null,
      postedAt: ordered[0]?.flare.createdAt ?? new Date().toISOString(),
      /* Filled in by decorateHunts from the store's pin. */
      milesAway: null,
      storeId: local.storeId,
      acceptsTrade: ordered.some(({ flare }) => flare.acceptsTrade),
      acceptsCash: ordered.some(({ flare }) => flare.acceptsCash),
      note: ordered.find(({ flare }) => flare.note)?.flare.note ?? null,
      offers: 0,
      hunt: null,
      remainingCopies: 0,
      completed: false,
      yours: key.split("::")[0] === viewerId,
      /* Both counts are of CARDS now, so "you can answer 3 of 8" and the
         trailing "+N more" are counting the same things the tiles are. */
      total: cards.length,
      /* Nobody answers an offer with a copy of their own, and nobody
         answers their own post: the audit saw "You can answer 1 of 4"
         on the poster's own Flare. */
      youCanAnswer:
        ordered[0]?.flare.intent === "showcase" || key.split("::")[0] === viewerId
          ? 0
          : cards.filter(({ match }) => match).length,
      cards: cards.slice(0, CARD_RAIL_CAP).map(({ flare, match }) => ({
        cardId: flare.cardId,
        cardName: flare.cardName,
        cardNumber: flare.cardNumber,
        imageUrl: flare.imageUrl,
        match,
        flareId: flare.id,
        state: "open",
        youOffered: false,
        printingId: flare.printingId,
        quantity: flare.quantity,
        remaining: Math.max(0, flare.quantity - flare.foundQuantity),
        huntRequestId: flare.huntRequestId,
        cardNote: flare.cardNote,
        slab: flare.slab,
      })),
    });
  }

  return items;
}

/**
 * The social half of every hunt on the screen, in three queries.
 *
 * Hearts and comment counts per post; which cards have a hand up, and
 * whether one of the hands is the viewer's; and the cards in each post
 * that already traded, which the room's open-only list never returns
 * and which the founder wants kept and marked FOUND rather than gone.
 */
/**
 * Your own Flares that went up without a board.
 *
 * The founder: "when i post a flare. it should also show in my feed.
 * like how instagram does." It did not, and the reason was not the
 * follow list this time - it was that a Flare posted from the Flare tab
 * is an AREA Flare, written with `event_id: null` and `player_id` set
 * directly, while every builder in this file reads flares through an
 * event and a session. So those posts reached no feed at all, anyone's,
 * and the composer's own promise - "No room needed. Your friends see it
 * in the Feed" - was not true.
 *
 * Read for EVERY author the feed cares about - the follow list and the
 * viewer together - because the other half of the same gap is the one
 * that mattered most. Following somebody showed you almost nothing:
 * their Flares reached you only if they had posted to a board at a shop
 * you had also saved, and a Flare posted the ordinary way reached
 * nobody. The founder, on being told: "yep I want it."
 *
 * Grouped by posting action, like a board's hunts, so a pasted deck is
 * one post with one thread rather than thirty rows.
 */
/**
 * The viewer's own Flares posted from inside a room.
 *
 * A board Flare is keyed to the room SESSION, not the account: its
 * `player_id` is null, and the only thread back to a person is
 * `player_session_id`. So this reads the account's sessions first and
 * the Flares hanging off them second.
 *
 * The rows are stamped with the viewer's `player_id` on the way out.
 * That is not a fudge - it is the fact the row was missing, recovered
 * from the session that owns it - and the grouping downstream keys on
 * it, as does "is this mine".
 */
async function ownRoomFlares(viewerId: string) {
  const admin = getSupabaseAdmin();

  const { data: sessions } = await admin
    .from("player_sessions")
    .select("id")
    .eq("player_id", viewerId);

  const ids = (sessions ?? []).map((session) => session.id);
  if (ids.length === 0) return [];

  const { data, error } = await admin
    .from("flares")
    .select(
      "id, created_at, card_id, printing_id, posted_batch, deck_label, quantity, note, card_note, grader, grade, accepts_trade, accepts_cash, posted_postal_code, player_id, hunt_request_id, found_quantity, intent",
    )
    .in("player_session_id", ids)
    /* Room Flares only: the ones with no event are already in the read
       this joins, and reading them twice would double every post. */
    .not("event_id", "is", null)
    .eq("status", "open")
    .in("intent", ["want", "showcase"])
    .gte("created_at", since(FLARE_DAYS))
    .order("created_at", { ascending: false })
    .limit(RECENT_READ);

  if (error) {
    console.error("Could not read your own room Flares", error);
    return [];
  }

  return (data ?? []).map((flare) => ({ ...flare, player_id: viewerId }));
}

const AREA_FLARE_COLUMNS =
  "id, created_at, card_id, printing_id, posted_batch, deck_label, quantity, note, card_note, grader, grade, accepts_trade, accepts_cash, posted_postal_code, player_id, hunt_request_id, found_quantity, intent";

async function areaHuntsFor(
  authors: Map<string, FollowedPlayer>,
  viewerId: string,
  held: ReturnType<typeof heldByCard>,
  /* Where the viewer is, for "2 mi away". Null says nothing. */
  origin: Point | null,
): Promise<HuntItem[]> {
  if (authors.size === 0) return [];

  /* The viewer's own room Flares are read alongside, not after: see
     ownRoomFlares below for why they are a second question. */
  const [first, mine] = await Promise.all([
    getSupabaseAdmin()
      .from("flares")
      .select(AREA_FLARE_COLUMNS)
      /* One query for everybody rather than one per person followed. */
      .in("player_id", [...authors.keys()])
      .eq("status", "open")
      /* Both directions. An offering ("I have these") is a post like any
         other; reading wants alone left every offer posted from the
         composer nowhere at all. */
      .in("intent", ["want", "showcase"])
      .is("event_id", null)
      .gte("created_at", since(FLARE_DAYS))
      .order("created_at", { ascending: false })
      .limit(RECENT_READ),
    ownRoomFlares(viewerId),
  ]);
  let flares = first.data;

  /*
   * A READ THAT HIT ITS LIMIT CAN CUT A POST IN HALF.
   *
   * The limit counts Flares, and a pasted deck is thirty of them, so the
   * oldest batch in a full read may have only some of its rows - and a
   * post that says "View all 12" while holding 7 is the count lying.
   * When the read came back full, every batch it touched is read again
   * by id, whole, and the missing rows merged in. One extra query, only
   * on a busy feed.
   */
  if (flares && flares.length >= RECENT_READ) {
    const batches = [
      ...new Set(
        flares.map((flare) => flare.posted_batch).filter((id): id is string => !!id),
      ),
    ];
    if (batches.length > 0) {
      const { data: rest } = await getSupabaseAdmin()
        .from("flares")
        .select(AREA_FLARE_COLUMNS)
        .in("posted_batch", batches)
        .in("player_id", [...authors.keys()])
        .eq("status", "open")
        .in("intent", ["want", "showcase"])
        .is("event_id", null)
        .order("created_at", { ascending: false });
      const have = new Set(flares.map((flare) => flare.id));
      flares = [...flares, ...(rest ?? []).filter((row) => !have.has(row.id))];
    }
  }

  /*
   * YOUR OWN FLARES COUNT WHEREVER YOU POSTED THEM.
   *
   * The founder: "when i post a flare, at least, a flare with multiple
   * cards, it doesn't show in feed at all... i am in a room, if that
   * helps. seems maybe if ur in a room it doesnt post to feed."
   *
   * Exactly that, and for two reasons at once. The read above wants
   * `event_id is null` and a `player_id` in the followed set; a Flare
   * posted from inside a room has an event AND carries no player_id at
   * all - it is keyed to the room session instead. So it failed both
   * filters. Nothing else caught it either: the "recent" list covers
   * rooms, but only for people you FOLLOW, and nobody follows
   * themselves. Every Flare posted from a room was invisible to its own
   * author - single or batched, which is why it read as a multi-card
   * bug.
   *
   * Read separately rather than by widening the query above, because
   * the two ask different questions: that one is "people I follow, out
   * in the world", this one is "me, anywhere". Merged before grouping,
   * so a batch posted in a room still becomes one post.
   */
  /*
   * MERGED BY TIME, not by which query found them.
   *
   * Two reads, each already sorted, concatenated - so every room Flare
   * sorted BELOW every area one no matter when it was posted. The
   * founder posted four Bonney cards and reported the Feed "still not
   * posting": it was there, sixth, under five posts from days earlier.
   * A feed out of order is a feed that looks broken, and from the top
   * of the screen it looks exactly like a feed that dropped the post.
   *
   * Sorted before grouping, so the groups form newest-first and the
   * map's insertion order carries that all the way out.
   */
  const all = [...(flares ?? []), ...mine].sort((a, b) =>
    b.created_at.localeCompare(a.created_at),
  );

  if (all.length === 0) return [];

  const facts = await cardFacts(all.map((flare) => flare.card_id));

  /* One group per posting act: the batch if it had one, else the Flare.
     Keyed by author as well, the way a board's hunts are. `postId` stays
     the batch alone, because that is what a heart and a thread hang
     off. */
  const groups = new Map<string, typeof all>();
  for (const flare of all) {
    if (!flare.player_id) continue;
    const key = `${flare.player_id}::${flare.posted_batch ?? flare.id}`;
    groups.set(key, [...(groups.get(key) ?? []), flare]);
  }

  return [...groups.entries()].flatMap(([key, group]) => {
    const authorId = key.split("::")[0];
    const author = authors.get(authorId);
    if (!author) return [];
    const postId = key.slice(authorId.length + 2);
    const posted = pointForPostalCode(group[0]?.posted_postal_code);
    const milesAway =
      origin && posted ? Math.round(milesApart(origin, posted) * 10) / 10 : null;
    /* Cards you hold first, ordered BEFORE the cap below so a card in
       your binder is never the one the cap cuts. */
    const cards = heldFirst(
      firstPerCard(group, (flare) => flare.card_id).map((flare) => {
        const fact = facts.get(flare.card_id);
        return {
          cardId: flare.card_id,
          cardName: fact?.cardName ?? "Unknown card",
          cardNumber: fact?.cardNumber ?? "",
          imageUrl: fact?.imageUrl ?? null,
          match: matchFor(
            { cardId: flare.card_id, printingId: flare.printing_id },
            held,
          ),
          flareId: flare.id,
          state: "open" as const,
          youOffered: false,
          printingId: flare.printing_id,
          quantity: flare.quantity,
          remaining: Math.max(0, flare.quantity - (flare.found_quantity ?? 0)),
          huntRequestId: flare.hunt_request_id ?? null,
          cardNote: flare.card_note ?? null,
          slab: slabOf(flare.grader, flare.grade),
        };
      }),
      (card) => authorId !== viewerId && card.match !== null,
    );

    return [
      {
        kind: "hunt" as const,
        postId,
        likes: 0,
        comments: 0,
        liked: false,
        /* No room to send anyone to. */
        code: null,
        storeName: null,
        eventName: null,
        playerId: author.playerId,
        displayName: author.displayName,
        avatarUrl: author.avatarUrl,
        frame: author.frame,
        ring: author.ring,
        direction: group[0]?.intent === "showcase" ? "showcase" : "want",
        deckLabel: group[0]?.deck_label ?? null,
        postedAt: group[0]?.created_at ?? new Date().toISOString(),
        milesAway,
        storeId: null,
        acceptsTrade: group.some((flare) => flare.accepts_trade ?? true),
        acceptsCash: group.some((flare) => flare.accepts_cash ?? false),
        note: group.find((flare) => flare.note)?.note ?? null,
        offers: 0,
        hunt: null,
        remainingCopies: 0,
        completed: false,
        total: cards.length,
        youCanAnswer:
          group[0]?.intent === "showcase"
            ? 0
            : cards.filter((card) => card.match).length,
        cards: cards.slice(0, CARD_RAIL_CAP),
        yours: authorId === viewerId,
      },
    ];
  });
}

async function decorateHunts(
  items: FeedItem[],
  viewerId: string,
  /* Where the viewer is, for a board Flare's "2 mi away". */
  origin: Point | null,
): Promise<void> {
  const hunts = items.filter((item): item is HuntItem => item.kind === "hunt");
  if (hunts.length === 0) return;

  const postIds = hunts.map((hunt) => hunt.postId);
  const flareIds = hunts.flatMap((hunt) =>
    hunt.cards.flatMap((card) => (card.flareId ? [card.flareId] : [])),
  );
  const storeIds = [
    ...new Set(hunts.flatMap((hunt) => (hunt.storeId ? [hunt.storeId] : []))),
  ];
  const requestIds = [
    ...new Set(
      hunts.flatMap((hunt) =>
        hunt.cards.flatMap((card) => (card.huntRequestId ? [card.huntRequestId] : [])),
      ),
    ),
  ];
  const printingIds = [
    ...new Set(
      hunts.flatMap((hunt) =>
        hunt.cards.flatMap((card) => (card.printingId ? [card.printingId] : [])),
      ),
    ),
  ];
  const admin = getSupabaseAdmin();

  const [social, sessions, found, pins, posts, requests, printings] = await Promise.all(
    [
      socialForPosts(postIds, viewerId),
      sessionsForPlayers([viewerId]),
      foundInPosts(postIds),
      origin && storeIds.length > 0
        ? admin
            .from("stores")
            .select("id, latitude, longitude")
            .in("id", storeIds)
            .then((result) => result.data ?? [])
        : Promise.resolve([]),
      /* The post behind the batch: its caption, its intent, its hunt. Older
       batches have none and the flare's own words stand in. */
      admin
        .from("flare_posts")
        .select("id, caption, intent, hunt_id")
        .in("id", postIds)
        .then((result) => result.data ?? []),
      /* Progress for every card in a hunt: the one record, read once. */
      requestIds.length > 0
        ? admin
            .from("hunt_requests")
            .select("id, quantity_needed, quantity_found")
            .in("id", requestIds)
            .then((result) => result.data ?? [])
        : Promise.resolve([]),
      printingIds.length > 0
        ? admin
            .from("card_printings")
            .select(PRINTING_COLUMNS)
            .in("id", printingIds)
            .then((result) => (result.data ?? []) as PrintingRow[])
        : Promise.resolve([] as PrintingRow[]),
    ],
  );
  const huntIds = [
    ...new Set(posts.flatMap((post) => (post.hunt_id ? [post.hunt_id] : []))),
  ];
  const [huntRows, huntStarts] = await Promise.all([
    huntIds.length > 0
      ? admin
          .from("hunts")
          .select("id, name")
          .in("id", huntIds)
          .then((result) => result.data ?? [])
      : Promise.resolve([]),
    huntStartPosts(huntIds),
  ]);
  const huntNames = new Map(huntRows.map((hunt) => [hunt.id, hunt.name] as const));
  const postById = new Map(posts.map((post) => [post.id, post]));
  const requestById = new Map(requests.map((request) => [request.id, request]));
  const printingById = new Map(printings.map((row) => [row.id, toPrinting(row)]));
  const [answers, facts] = await Promise.all([
    answersFor(flareIds, new Set(sessions.keys())),
    cardFacts(found.map((flare) => flare.cardId)),
  ]);
  const pinByStore = new Map(
    pins.flatMap((store) =>
      store.latitude != null && store.longitude != null
        ? [
            [
              store.id,
              { latitude: store.latitude, longitude: store.longitude },
            ] as const,
          ]
        : [],
    ),
  );

  for (const hunt of hunts) {
    const counts = social.get(hunt.postId);
    if (counts) {
      hunt.likes = counts.likes;
      hunt.comments = counts.comments;
      hunt.liked = counts.liked;
    }

    const post = postById.get(hunt.postId);
    if (post) {
      hunt.direction = post.intent === "showcase" ? "showcase" : "want";
      if (post.caption) hunt.note = post.caption;
      const name = post.hunt_id ? huntNames.get(post.hunt_id) : undefined;
      hunt.hunt =
        post.hunt_id && name
          ? {
              id: post.hunt_id,
              name,
              started: huntStarts.get(post.hunt_id) === post.id,
            }
          : null;
    }

    /* Hands up across the whole post, each person once; copies still
       wanted per card, from the hunt request when there is one. */
    const hands = new Set<string>();
    for (const card of hunt.cards) {
      const answer = card.flareId ? answers.get(card.flareId) : undefined;
      if (answer?.offered) card.state = "offered";
      if (answer?.youOffered) card.youOffered = true;
      for (const responder of answer?.responders ?? []) hands.add(responder);

      const request = card.huntRequestId
        ? requestById.get(card.huntRequestId)
        : undefined;
      if (request) {
        card.remaining = Math.max(
          0,
          Math.min(
            card.quantity ?? 1,
            request.quantity_needed - request.quantity_found,
          ),
        );
      }
      if (card.state === "found") card.remaining = 0;
      /* Done is a count, not a status: every copy found, or on an
         offer every copy gone, and the card goes grey with the tick on
         every surface, whatever hands went up on it before. */
      if ((card.remaining ?? 1) === 0) card.state = "found";
      const printing = card.printingId ? printingById.get(card.printingId) : undefined;
      card.printingLabel = printing ? printingLabel(printing, card.cardName) : null;
      /* The picture is the version they asked for. cardFacts hands every
         card its first printing's art, which for an alternate art is
         the wrong picture; the hunt page and the post already draw the
         printing's own. The founder: "I am selecting the alt arts but
         it still only shows the regular arts after flare is posted." */
      if (printing?.imageUrl) card.imageUrl = printing.imageUrl;
    }
    hunt.offers = hands.size;

    const pin = hunt.storeId ? pinByStore.get(hunt.storeId) : undefined;
    if (origin && pin) hunt.milesAway = Math.round(milesApart(origin, pin) * 10) / 10;

    /* The traded ones, after the open ones: crossed off, not cut out. */
    const shownCards = new Set(hunt.cards.map((card) => card.cardId));
    for (const flare of found) {
      if (flare.postId !== hunt.postId || shownCards.has(flare.cardId)) continue;
      shownCards.add(flare.cardId);
      const fact = facts.get(flare.cardId);
      hunt.total += 1;
      if (hunt.cards.length >= CARD_RAIL_CAP) continue;
      hunt.cards.push({
        cardId: flare.cardId,
        cardName: fact?.cardName ?? "Unknown card",
        cardNumber: fact?.cardNumber ?? "",
        imageUrl: fact?.imageUrl ?? null,
        match: null,
        flareId: flare.id,
        state: "found",
        youOffered: false,
        remaining: 0,
      });
    }

    /* The open cards first, the found ones at the far end. */
    hunt.cards.sort(foundLast);

    hunt.remainingCopies = hunt.cards.reduce(
      (sum, card) => sum + (card.remaining ?? 0),
      0,
    );
    /* Nothing left to find, or on an offer nothing left to give. */
    hunt.completed = hunt.remainingCopies === 0;
  }
}

/**
 * Who wants what the reader is holding, everywhere, right now.
 *
 * One query in the OPPOSITE direction to every other item on this
 * screen. The rest ask "what is on this board"; this asks "where am I
 * wanted", which is the question somebody opens the app to have
 * answered even when they could not have said so.
 *
 * Showcases are excluded: a card somebody is letting go of is not a
 * card they want, and answering it with "you have one too" is noise.
 * The reader's own Flares are excluded for the obvious reason.
 */
async function wantedItems(
  ownSessionId: string | null,
  playerId: string | null,
  held: ReturnType<typeof heldByCard>,
): Promise<WantedItem[]> {
  const cardIds = [...held.keys()];
  if (cardIds.length === 0) return [];

  const admin = getSupabaseAdmin();

  const since = new Date(Date.now() - WANTED_WINDOW_DAYS * 24 * 60 * 60 * 1000);
  const { data: flares, error } = await admin
    .from("flares")
    .select(
      "id, created_at, event_id, player_session_id, card_id, printing_id, quantity, found_quantity",
    )
    .eq("status", "open")
    .eq("intent", "want")
    .gte("created_at", since.toISOString())
    .in("card_id", cardIds.slice(0, WANTED_CARDS_ASKED))
    .order("created_at", { ascending: false })
    .limit(WANTED_READ);

  if (error || !flares || flares.length === 0) {
    if (error) console.error("Could not read who wants your cards", error);
    return [];
  }

  /*
   * Board Flares only. This section is "what happened in rooms near you",
   * built by walking events to stores; an area Flare has neither, and
   * Local is where it belongs.
   */
  const usable = flares.filter(
    (flare): flare is typeof flare & { event_id: string; player_session_id: string } =>
      Boolean(flare.event_id) &&
      Boolean(flare.player_session_id) &&
      flare.player_session_id !== ownSessionId &&
      /* A card already found is not wanted from anybody. */
      (flare.found_quantity ?? 0) < flare.quantity,
  );
  if (usable.length === 0) return [];

  /* Where each one is, so the item can end in a place like every other. */
  const { data: events } = await admin
    .from("events")
    .select("id, store_id")
    .in("id", [...new Set(usable.map((flare) => flare.event_id))]);
  const storeOf = new Map((events ?? []).map((event) => [event.id, event.store_id]));

  const { data: stores } = await admin
    .from("stores")
    .select("id, name, join_code")
    .in("id", [...new Set([...storeOf.values()])]);
  const storeById = new Map((stores ?? []).map((store) => [store.id, store]));

  const { data: sessions } = await admin
    .from("player_sessions")
    .select("id, display_name, player_id")
    .in("id", [...new Set(usable.map((flare) => flare.player_session_id))]);
  const people = new Map((sessions ?? []).map((row) => [row.id, row]));

  const [facts, faces, threads] = await Promise.all([
    cardFacts(usable.map((flare) => flare.card_id)),
    facesFor((sessions ?? []).flatMap((row) => (row.player_id ? [row.player_id] : []))),
    playerId
      ? threadsOnFlaresFor(
          playerId,
          usable.map((flare) => flare.id),
        )
      : Promise.resolve(new Map<string, string>()),
  ]);

  const entries: WantedItem["entries"] = [];

  for (const flare of usable) {
    const storeId = storeOf.get(flare.event_id);
    const store = storeId ? storeById.get(storeId) : undefined;
    const fact = facts.get(flare.card_id);
    if (!store || !fact) continue;

    const person = people.get(flare.player_session_id);
    /* Accounts only: see the field's note. */
    if (!person?.player_id || person.player_id === playerId) continue;
    const face = faces.get(person.player_id) ?? NO_FACE;
    entries.push({
      playerSessionId: flare.player_session_id,
      playerId: person.player_id,
      flareId: flare.id,
      threadId: threads.get(flare.id) ?? null,
      displayName: person.display_name,
      ...face,
      storeName: store.name,
      joinCode: store.join_code,
      when: flare.created_at,
      card: {
        cardId: flare.card_id,
        ...fact,
        match: matchFor({ cardId: flare.card_id, printingId: flare.printing_id }, held),
      },
    });
  }

  if (entries.length === 0) return [];

  return [
    {
      kind: "wanted",
      total: entries.length,
      entries: entries.slice(0, WANTED_SHOWN),
    },
  ];
}

/**
 * Stores you have saved that are worth knowing about, though nothing is
 * open at them right now.
 *
 * The gate the first cut got wrong. `liveNow || earlyOpen` is a good rule
 * for "which board do I show cards from" and a bad one for "is this shop
 * worth a line", because a shop is worth a line on the four days a week it
 * has nothing on - and those are most of them. Measured on the founder's
 * own account, with a saved store and a want list, the entire Feed came
 * back empty.
 *
 * A store with neither a night on the calendar nor walk-ins is genuinely
 * not news and is dropped. "Nothing is happening at four shops" is worse
 * than a short feed, which was true of the first cut and still is.
 */
function upcomingItems(
  locals: LocalStore[],
  alreadyShown: Set<string>,
  wants: number,
): UpcomingItem[] {
  return locals
    .filter((local) => !alreadyShown.has(local.storeId))
    .filter((local) => local.nextEventAt !== null || local.walkIn)
    .slice(0, LOCALS_SHOWN)
    .map((local) => ({
      kind: "upcoming" as const,
      storeId: local.storeId,
      storeName: local.name,
      city: local.city,
      joinCode: local.joinCode,
      nextEventAt: local.nextEventAt,
      nextEventName: local.nextEventName,
      nextEventCode: local.nextEventCode,
      timeZone: local.timeZone,
      walkIn: local.walkIn,
      wants,
      nextEventId: null,
      goingCount: 0,
      youGoing: false,
    }));
}

/**
 * The Going half of an upcoming card: the next night's id, who has
 * said Going, and whether you have. A local carries the night's code,
 * not its id, so the codes are resolved in one query and the counts
 * in one more; a card with no night on the calendar is left at zero.
 */
async function withGoing(
  items: UpcomingItem[],
  playerId: string,
): Promise<UpcomingItem[]> {
  const codes = items.flatMap((item) =>
    item.nextEventCode ? [item.nextEventCode] : [],
  );
  if (codes.length === 0) return items;

  const { data, error } = await getSupabaseAdmin()
    .from("events")
    .select("id, join_code")
    .in("join_code", codes);
  if (error) {
    console.error("Could not resolve the upcoming nights", error);
    return items;
  }

  const idByCode = new Map(
    (data ?? []).flatMap((row) => (row.join_code ? [[row.join_code, row.id]] : [])),
  );
  const states = await goingStates([...idByCode.values()], playerId);

  return items.map((item) => {
    const eventId = item.nextEventCode
      ? (idByCode.get(item.nextEventCode) ?? null)
      : null;
    const state = eventId ? states.get(eventId) : undefined;
    return {
      ...item,
      nextEventId: eventId,
      goingCount: state?.goingCount ?? 0,
      youGoing: state?.youGoing ?? false,
    };
  });
}

/** Profile pictures for a batch of accounts. */
interface FeedFace {
  avatarUrl: string | null;
  frame: string | null;
  ring: string | null;
  aura: string | null;
}

const NO_FACE: FeedFace = {
  avatarUrl: null,
  frame: null,
  ring: null,
  aura: null,
};

/**
 * The picture and what is worn around it, for a batch of accounts.
 *
 * DRESSED, not just the photograph. PRODUCT.md names "it gives the
 * cosmetics somewhere to be seen" as one of three reasons the Feed earns
 * its place, and until now it showed a bare circle: a player could buy a
 * ring, wear it, and have it appear nowhere anybody else looks. The
 * founder, off the deployed feed: "steven b should show his gif he has
 * selected and his avatar and ring effects."
 *
 * Catalogue rings and auras only. A dropped-in art file is drawn by a
 * WebView, and a feed row is not the place to mount four of them - the
 * profile is where uploaded art gets its full size and its own render.
 */
/**
 * The viewer, in the shape the hunt row draws a person in.
 *
 * The follow list arrives with names and faces already attached; the
 * viewer does not, because nothing else in this file needed them. One
 * row and the same dressing every other face gets, so your own post
 * wears your ring and aura exactly as it does on everybody else's
 * screen.
 */
/** How many strangers' posts the Nearby tab reads at most, by author. */
const AROUND_AUTHORS = 20;
/** Postal codes per query, the Local feed's own chunking. */
const AROUND_ZIP_CHUNK = 150;

/** The viewer's chosen reach for Nearby, 10/25/50/100 miles. */
export async function feedRadiusFor(playerId: string): Promise<LocalRadius> {
  const { data } = await getSupabaseAdmin()
    .from("players")
    .select("local_radius_miles")
    .eq("id", playerId)
    .maybeSingle();
  const stored = data?.local_radius_miles ?? DEFAULT_LOCAL_RADIUS;
  return isLocalRadius(stored) ? stored : DEFAULT_LOCAL_RADIUS;
}

/**
 * The people posting near the viewer whom the viewer does not follow,
 * as authors for the hunt builder: the Nearby tab's "Flares near you".
 *
 * Found the way the Local feed finds an area Flare - the radius turned
 * into postal codes, Flares posted from them - newest poster first, and
 * capped so one busy town cannot flood the tab. Nobody blocked either
 * way, nobody already followed, never the viewer.
 */
async function nearbyAuthorsFor(
  viewerId: string,
  origin: Point | null,
  exclude: Set<string>,
  reach: number,
): Promise<Map<string, FollowedPlayer>> {
  const out = new Map<string, FollowedPlayer>();
  if (!origin) return out;

  const zips = zipsWithin(origin, reach);
  if (zips.length === 0) return out;

  const chunks: string[][] = [];
  for (let at = 0; at < zips.length; at += AROUND_ZIP_CHUNK) {
    chunks.push(zips.slice(at, at + AROUND_ZIP_CHUNK));
  }
  const [pages, blocked] = await Promise.all([
    Promise.all(
      chunks.map((chunk) =>
        getSupabaseAdmin()
          .from("flares")
          .select("player_id, created_at")
          .in("posted_postal_code", chunk)
          .not("player_id", "is", null)
          .is("event_id", null)
          .eq("status", "open")
          .in("intent", ["want", "showcase"])
          .gte("created_at", since(FLARE_DAYS))
          .order("created_at", { ascending: false })
          .limit(RECENT_READ),
      ),
    ),
    blockedSet(viewerId),
  ]);

  const newest = new Map<string, string>();
  for (const page of pages) {
    for (const row of page.data ?? []) {
      const id = row.player_id as string | null;
      if (!id || id === viewerId || exclude.has(id) || blocked.has(id)) continue;
      const at = row.created_at as string;
      if (!newest.has(id) || newest.get(id)! < at) newest.set(id, at);
    }
  }
  const ids = [...newest.entries()]
    .sort((a, b) => (a[1] < b[1] ? 1 : -1))
    .slice(0, AROUND_AUTHORS)
    .map(([id]) => id);
  if (ids.length === 0) return out;

  const [{ data: players }, faces] = await Promise.all([
    getSupabaseAdmin().from("players").select("id, display_name").in("id", ids),
    facesFor(ids),
  ]);
  for (const player of players ?? []) {
    if (!player.display_name) continue;
    const face = faces.get(player.id);
    out.set(player.id, {
      playerId: player.id,
      displayName: player.display_name,
      avatarUrl: face?.avatarUrl ?? null,
      frame: face?.frame ?? null,
      ring: face?.ring ?? null,
      aura: face?.aura ?? null,
      ringArt: null,
      auraArt: null,
      partners: false,
    });
  }
  return out;
}

/** How long a new player's Feed is topped up with suggested posts. */
const NEW_PLAYER_DAYS = 14;
/** How many players' posts, at most: a taste, not a takeover. */
const POPULAR_AUTHORS = 4;

/**
 * The most active posters in a new player's games, for "Popular in One
 * Piece" while their Feed is new - the founder: "something that
 * populates into someones feed when they first sign up so that things
 * are waiting for them." Real players and their real posts, ranked by
 * how many Flares they have up this month; nobody followed, blocked, or
 * the viewer. Nothing once the account is two weeks old, or for an
 * account that follows enough people to fill the Feed itself.
 */
async function popularAuthorsFor(
  viewerId: string,
  exclude: Set<string>,
): Promise<{ authors: Map<string, FollowedPlayer>; label: string }> {
  const none = { authors: new Map<string, FollowedPlayer>(), label: "" };
  const admin = getSupabaseAdmin();
  const { data: viewer } = await admin
    .from("players")
    .select("created_at")
    .eq("id", viewerId)
    .maybeSingle();
  if (!viewer?.created_at || viewer.created_at < since(NEW_PLAYER_DAYS)) return none;
  /* Following a handful already (the founder, plus a few): their Feed
     has people in it, and suggestions would crowd them. */
  if (exclude.size > 4) return none;

  const games = await listPlayerGames(viewerId);
  const [{ data: rows }, blocked] = await Promise.all([
    admin
      .from("flares")
      .select("player_id, card_id")
      .not("player_id", "is", null)
      .is("event_id", null)
      .eq("status", "open")
      .in("intent", ["want", "showcase"])
      .gte("created_at", since(FLARE_DAYS))
      .order("created_at", { ascending: false })
      .limit(RECENT_READ * 3),
    blockedSet(viewerId),
  ]);
  const usable = (rows ?? []).filter((row) => {
    const id = row.player_id as string | null;
    return id && id !== viewerId && !exclude.has(id) && !blocked.has(id);
  });
  if (usable.length === 0) return none;

  /* In their games, when they named any. */
  let inGames = usable;
  if (games.length > 0) {
    const { data: cards } = await admin
      .from("cards")
      .select("id, game")
      .in("id", [...new Set(usable.map((row) => row.card_id as string))]);
    const gameOf = new Map((cards ?? []).map((card) => [card.id, card.game]));
    inGames = usable.filter((row) =>
      games.includes(gameOf.get(row.card_id as string) as GameSlug),
    );
  }

  const count = new Map<string, number>();
  for (const row of inGames) {
    const id = row.player_id as string;
    count.set(id, (count.get(id) ?? 0) + 1);
  }
  const ids = [...count.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, POPULAR_AUTHORS)
    .map(([id]) => id);
  if (ids.length === 0) return none;

  const [{ data: players }, faces] = await Promise.all([
    admin.from("players").select("id, display_name").in("id", ids),
    facesFor(ids),
  ]);
  const authors = new Map<string, FollowedPlayer>();
  for (const player of players ?? []) {
    if (!player.display_name) continue;
    const face = faces.get(player.id);
    authors.set(player.id, {
      playerId: player.id,
      displayName: player.display_name,
      avatarUrl: face?.avatarUrl ?? null,
      frame: face?.frame ?? null,
      ring: face?.ring ?? null,
      aura: face?.aura ?? null,
      ringArt: null,
      auraArt: null,
      partners: false,
    });
  }
  const name =
    games.length === 1
      ? TCG_GAMES.find((game) => game.slug === games[0])?.shortName
      : null;
  return { authors, label: name ? `Popular in ${name}` : "Popular on cardflare" };
}

async function viewerAsAuthor(playerId: string): Promise<FollowedPlayer | null> {
  const [{ data }, faces] = await Promise.all([
    getSupabaseAdmin()
      .from("players")
      .select("display_name")
      .eq("id", playerId)
      .maybeSingle(),
    facesFor([playerId]),
  ]);

  if (!data?.display_name) return null;

  const face = faces.get(playerId);
  return {
    playerId,
    displayName: data.display_name,
    avatarUrl: face?.avatarUrl ?? null,
    frame: face?.frame ?? null,
    ring: face?.ring ?? null,
    aura: face?.aura ?? null,
    /* The Rive files behind a ring or aura are only read for people you
       follow, to decide what the app has to download. Your own post is
       drawn from the same catalogue slugs above; nothing here needs a
       file it has not already got. */
    ringArt: null,
    auraArt: null,
    /* "Trade partners" is a statement about two people. You are not your
       own partner, and the row does not ask. */
    partners: false,
  };
}

async function facesFor(playerIds: string[]): Promise<Map<string, FeedFace>> {
  const out = new Map<string, FeedFace>();
  const ids = [...new Set(playerIds)];
  if (ids.length === 0) return out;

  const [{ data }, wear] = await Promise.all([
    getSupabaseAdmin()
      .from("players")
      .select("id, avatar_url, avatar_animated, tier, equipped_avatar_frame")
      .in("id", ids),
    avatarWearFor(ids),
  ]);

  for (const row of data ?? []) {
    const worn = wear.get(row.id);
    out.set(row.id, {
      /*
       * Through `avatarPathFor`, which is the one place that knows a GIF
       * is only shown while the tier allows it - "every read of a
       * player's picture goes through here". Reading `avatar_url`
       * directly, as this did, is how a pro player's animated avatar
       * came out as their still poster in the feed and nowhere else.
       */
      avatarUrl: avatarSrc(avatarPathFor(row)),
      frame: wornFrame(row),
      ring: worn?.ring ?? null,
      aura: worn?.aura ?? null,
    });
  }

  return out;
}

/**
 * Flares posted lately, wherever they were posted.
 *
 * Asked for by name: "maybe most recent flares from people". Every other
 * card-bearing item on this screen reads through a board that is OPEN, so
 * a card somebody posted on Friday has left the Feed by Saturday even
 * though they are still looking for it. This reads the Flares themselves
 * and asks only that they still be open, and recent.
 *
 * GROUPED BY PERSON, PLACE AND DAY, not by batch.
 *
 * Batch alone was the first cut and it was visibly wrong the moment real
 * data arrived: one player's three separate Flares at one shop on one
 * afternoon came out as three near-identical rows, same face, same store,
 * same "4d ago", one small card each. The founder, looking at it: "it
 * would look a little silly to have separate flares in the feed for each
 * card someone needs, if theyre building a full deck."
 *
 * A batch only ever exists when somebody pasted a list, so grouping by it
 * groups the one case that was already tidy and leaves the messy one
 * alone. What a reader actually wants is the question the room's board
 * asks: who do I walk over to, and about what. So one row per person per
 * store per day - and per named hunt, because a player who named two
 * decks meant two answers to that question, not one.
 *
 * The reader's own Flares are left out: you know what you posted, and a
 * feed that opens with your own words is a mirror rather than a room.
 */
async function recentItems(
  ownSessionId: string | null,
  held: ReturnType<typeof heldByCard>,
  stores: Map<string, { name: string; city: string | null; joinCode: string }>,
  /**
   * The accounts this player follows. The item is filed under a heading
   * that says "People you follow", and until now it was not filtered by
   * them at all — it took every open Flare at your stores, which is how
   * three guests came to sit under that exact heading.
   *
   * The founder's split, and the one that makes both screens mean
   * something: "the feed should only show flares of the people you
   * follow, while local is an algorithm showing flares in your area."
   * A guest cannot be followed and so cannot appear here; they are
   * answerable in the room they posted in, which is where they show.
   */
  followedSessions: Set<string>,
): Promise<RecentItem[]> {
  const admin = getSupabaseAdmin();

  const { data: flares, error } = await admin
    .from("flares")
    .select(
      "id, created_at, event_id, player_session_id, card_id, intent, deck_label, posted_batch, note, card_note, grader, grade, accepts_trade, accepts_cash, printing_id, quantity, hunt_request_id, found_quantity",
    )
    .eq("status", "open")
    .gte("created_at", since(FLARE_DAYS))
    .order("created_at", { ascending: false })
    .limit(RECENT_READ);

  if (error || !flares || flares.length === 0) {
    if (error) console.error("Could not read recent flares", error);
    return [];
  }

  /* Board Flares only: this list is what happened in rooms near you, and
     it is built by walking events to stores. An area Flare has neither. */
  const usable = flares.filter(
    (flare): flare is typeof flare & { event_id: string; player_session_id: string } =>
      Boolean(flare.event_id) &&
      Boolean(flare.player_session_id) &&
      flare.player_session_id !== ownSessionId &&
      /* Somebody you follow, or it is not your Feed's business. */
      followedSessions.has(flare.player_session_id ?? ""),
  );
  if (usable.length === 0) return [];

  const { data: events } = await admin
    .from("events")
    .select("id, store_id")
    .in("id", [...new Set(usable.map((flare) => flare.event_id))]);
  const storeOf = new Map((events ?? []).map((event) => [event.id, event.store_id]));

  const { data: sessions } = await admin
    .from("player_sessions")
    .select("id, display_name, player_id")
    .in("id", [...new Set(usable.map((flare) => flare.player_session_id))]);
  const people = new Map((sessions ?? []).map((row) => [row.id, row]));

  const [facts, faces] = await Promise.all([
    cardFacts(usable.map((flare) => flare.card_id)),
    facesFor((sessions ?? []).flatMap((row) => (row.player_id ? [row.player_id] : []))),
  ]);

  /* One group per posting act: the batch if it had one, else the flare. */
  const groups = new Map<string, RecentItem>();

  /*
   * The cards each group has already drawn, so the same card posted
   * twice in one act is one tile - see the hunt builder above for why.
   * A duplicate must not quietly become "+1 more" either.
   */
  const seen = new Map<string, Set<string>>();

  for (const flare of usable) {
    const storeId = storeOf.get(flare.event_id);
    const store = storeId ? stores.get(storeId) : undefined;
    const fact = facts.get(flare.card_id);
    if (!store || !fact) continue;

    /* The day in the store's own terms is overkill here: a Flare posted
       either side of midnight is the same trip, and a UTC date is stable
       and cheap. Deck label included, so two named hunts stay two rows. */
    const day = flare.created_at.slice(0, 10);
    const key = [
      flare.player_session_id,
      storeId,
      flare.intent,
      flare.deck_label ?? "",
      day,
    ].join(":");
    const card: FeedCard = {
      cardId: flare.card_id,
      ...fact,
      match: matchFor({ cardId: flare.card_id, printingId: null }, held),
      flareId: flare.id,
      state: "open",
      youOffered: false,
      printingId: flare.printing_id,
      quantity: flare.quantity,
      remaining: Math.max(0, flare.quantity - (flare.found_quantity ?? 0)),
      huntRequestId: flare.hunt_request_id ?? null,
      cardNote: flare.card_note ?? null,
      slab: slabOf(flare.grader, flare.grade),
    };

    /* Every card is collected; the cap is applied once the group is
       whole, below, so it can never cut a card you hold. */
    const existing = groups.get(key);
    if (existing) {
      const drawn = seen.get(key);
      if (drawn?.has(flare.card_id)) continue;
      drawn?.add(flare.card_id);
      existing.cards.push(card);
      continue;
    }

    if (groups.size >= RECENT_SHOWN) continue;

    seen.set(key, new Set([flare.card_id]));

    const person = people.get(flare.player_session_id);
    const face = (person?.player_id ? faces.get(person.player_id) : null) ?? NO_FACE;
    groups.set(key, {
      kind: "recent",
      id: key,
      playerSessionId: flare.player_session_id,
      playerId: person?.player_id ?? null,
      displayName: person?.display_name ?? null,
      ...face,
      storeName: store.name,
      city: store.city,
      joinCode: store.joinCode,
      when: flare.created_at,
      direction: flare.intent === "showcase" ? "showcase" : "want",
      deckLabel: flare.deck_label,
      cards: [card],
      more: 0,
      /* Carried so the row can be turned into a post below without
         reading the table twice. Never sent: `asPost` strips them. */
      postId: flare.posted_batch ?? flare.id,
      note: flare.note ?? null,
      acceptsTrade: flare.accepts_trade ?? true,
      acceptsCash: flare.accepts_cash ?? false,
    });
  }

  /*
   * Cards you hold first, then the cap. In that order: capping while
   * collecting kept the first twenty POSTED, and a card in your binder
   * posted twenty-first was the one the row never drew.
   */
  for (const group of groups.values()) {
    const ordered = heldFirst(group.cards, (card) => card.match !== null);
    group.cards = ordered.slice(0, CARD_RAIL_CAP);
    group.more = Math.max(0, ordered.length - CARD_RAIL_CAP);
  }

  return [...groups.values()];
}

/**
 * Shops near the player, wherever the player told us that is.
 *
 * The origin comes from `originForPlayer`: a device coordinate this
 * request carried, or the ZIP on their profile. It used to come from a
 * store they had saved, which the founder rightly called the wrong
 * model - "nothing to do with 'my store', because most of this is
 * customer/player facing." A shop ticked months ago is not where
 * somebody is standing, and most players have ticked none.
 *
 * WITH NO ORIGIN THIS RETURNS AN ASK, NOT NOTHING. An empty Local
 * section reads as a broken feature; a card that says "tell us roughly
 * where you are" reads as a question, and is the only way a player ever
 * finds out the section exists.
 *
 * Their own stores are still excluded, because those already have items
 * of their own further up the screen.
 */
async function nearbyStoreItems(
  playerId: string,
  locals: LocalStore[],
  device: Point | null,
): Promise<NearbyStoresItem[]> {
  const origin = await originForPlayer(playerId, device);
  if (!origin.point) return [{ kind: "nearbyStores", stores: [], needsLocation: true }];

  const near = await storesNear(origin.point, NEARBY_RADIUS_MILES, NEARBY_SHOWN + 4);
  const own = new Set(locals.map((local) => local.storeId));

  const stores = near
    .filter((store) => !own.has(store.storeId))
    .slice(0, NEARBY_SHOWN)
    .map((store) => ({
      storeId: store.storeId,
      name: store.name,
      city: store.city,
      miles: store.miles,
      verified: store.verified,
      ultra: store.tier === "ultra",
      unclaimed: store.claimStatus === "unclaimed",
    }));

  /*
   * Nothing within the radius is still worth a card when we know where
   * they are, because "no stores near you yet" is information and an
   * absent section is not. It carries the source so the reader can tell
   * an empty map from a wrong ZIP.
   */
  return [
    {
      kind: "nearbyStores",
      stores,
      source: origin.source === "device" ? "device" : "postal",
    },
  ];
}
/**
 * A pack worth opening, and what the reader has to open it with.
 *
 * The first of the two evergreen items - see PRODUCT.md's round-two note.
 * True with nobody else in the product, which is exactly why it is here
 * and exactly why it sits at the bottom: a shop is what the Feed falls
 * back on, never what it is for.
 *
 * The NEWEST live pack rather than the cheapest, because "there is a new
 * one" is news and "there is a cheap one" is inventory.
 */
async function packItem(balance: number): Promise<PackItem[]> {
  /* The newest pack that can actually be BOUGHT: a set that is live but
     not released, short of items or not adding up used to be advertised
     here and could not be opened (lib/packs/catalog.ts). */
  /* A set built in the console is news; Origin, on sale forever and in
     every new account's hands already, is not. */
  const pack = (await shopSeries()).find((series) => !(series.id in SERIES));
  if (!pack) return [];

  return [
    {
      kind: "pack",
      slug: pack.id,
      name: pack.name,
      description: pack.description,
      priceEmbers: pack.priceEmbers,
      artUrl: pack.artUrl,
      balance,
    },
  ];
}

/**
 * Cosmetics to look at, with what they cost.
 *
 * PRODUCT.md's third reason the Feed earns its place is that it "gives the
 * cosmetics somewhere to be seen". Until there are enough people around to
 * see them on each other, this is where they are seen.
 *
 * Only ones the reader does not already own: a list of things somebody has
 * already bought is a wardrobe, and they have one of those.
 */
async function shopItem(playerId: string, balance: number): Promise<ShopItem[]> {
  const [catalogue, owned] = await Promise.all([
    listCosmetics(),
    ownedCosmetics(playerId),
  ]);

  const fresh = catalogue
    .filter((row) => row.cost_embers > 0)
    .filter((row) => !ownsCosmetic(row, owned))
    .slice(0, SHOP_SAMPLE);

  if (fresh.length === 0) return [];

  return [
    {
      kind: "shop",
      cosmetics: fresh.map((row) => ({
        slug: row.slug,
        name: row.name,
        description: row.description,
        family: row.kind,
        costEmbers: row.cost_embers,
      })),
      balance,
    },
  ];
}

/**
 * Builds the feed for one player.
 *
 * `sessionId` is the room identity whose binder answers the boards — the
 * account has exactly one, so the two are the same person by construction.
 * Without it there is no binder to match against and the feed is still worth
 * showing: a board opening on Friday is news whether or not you can answer it.
 */
/**
 * Followed Flares and store posts in one order, newest first.
 *
 * Stable for equal dates, so two posts from the same second keep the
 * order their builders gave them.
 */
function byPostedAt<T extends { postedAt: string }>(items: T[]): T[] {
  return items
    .map((item, index) => ({ item, index, at: Date.parse(item.postedAt) || 0 }))
    .sort((a, b) => b.at - a.at || a.index - b.index)
    .map((entry) => entry.item);
}

/**
 * ONE POST, ONCE.
 *
 * A Flare posted into a room reaches the Feed by two doors: the board
 * draws it as the room's post, and the viewer's own room Flares ride
 * in beside their area Flares so a post made from inside a shop still
 * shows under My Flares. Both carry the same author and the same post
 * id, which is why the second audit saw the same post twice, and why
 * one Take down removed both: they were one post drawn twice. The
 * room's copy wins, since it knows the shop and the night; the other
 * is dropped here, before anything is sorted or decorated.
 */
export function dedupeHunts<
  T extends {
    kind: string;
    playerId?: string | null;
    postId?: string;
    code?: string | null;
  },
>(items: T[]): T[] {
  const kept = new Map<string, number>();
  const out: T[] = [];
  for (const item of items) {
    if (item.kind !== "hunt" || !item.playerId || !item.postId) {
      out.push(item);
      continue;
    }
    const key = `${item.playerId}::${item.postId}`;
    const seenAt = kept.get(key);
    if (seenAt === undefined) {
      kept.set(key, out.length);
      out.push(item);
      continue;
    }
    /* Two copies: keep whichever names a room. */
    const seen = out[seenAt];
    if (seen && !seen.code && item.code) out[seenAt] = item;
  }
  return out;
}

/**
 * What the shops this player follows have said this week.
 *
 * `going` is read here rather than in the store module because it is
 * a fact about the viewer's seat, which the Feed already knows how to
 * ask: the account's room sessions, and which events have one of them.
 */
async function storePostItems(
  playerId: string,
  sessionId: string | null,
): Promise<StorePostItem[]> {
  const posts = await storePostsForFollowers(playerId, since(RECENT_DAYS));
  return toStorePostItems(posts, playerId, sessionId, true);
}

/**
 * One store's posts as Feed cards, for its page's Posts tab (2026-12-01):
 * every post, not one per night, and `going` for a signed-in viewer.
 */
export async function storePagePosts(
  storeId: string,
  viewerId: string | null,
): Promise<StorePostItem[]> {
  const posts = await storePostsFor(storeId, viewerId);
  return toStorePostItems(posts, viewerId, null, false);
}

async function toStorePostItems(
  posts: Awaited<ReturnType<typeof storePostsForFollowers>>,
  playerId: string | null,
  sessionId: string | null,
  onePerNightOnly: boolean,
): Promise<StorePostItem[]> {
  if (posts.length === 0) return [];

  const eventIds = [
    ...new Set(posts.flatMap((post) => (post.event ? [post.event.id] : []))),
  ];
  const sessionIds = new Set(
    playerId ? (await sessionsForPlayers([playerId])).keys() : [],
  );
  if (sessionId) sessionIds.add(sessionId);

  const seated = new Set<string>();
  if (eventIds.length > 0 && sessionIds.size > 0) {
    const { data } = await getSupabaseAdmin()
      .from("event_participants")
      .select("event_id")
      .in("event_id", eventIds)
      .in("player_session_id", [...sessionIds]);
    for (const row of data ?? []) seated.add(row.event_id);
  }

  /* One card per night (2026-11-29): a store that posts three times about
     Saturday shows its newest post, with the night under it, once. */
  const newestFirst = [...posts].sort(
    (a, b) => Date.parse(b.postedAt) - Date.parse(a.postedAt),
  );
  const nights = new Set<string>();
  const onePerNight = newestFirst.filter((post) => {
    if (!onePerNightOnly || !post.event) return true;
    if (nights.has(post.event.id)) return false;
    nights.add(post.event.id);
    return true;
  });

  return onePerNight.map((post) => ({
    kind: "storePost",
    postId: post.postId,
    storeId: post.storeId,
    storeName: post.storeName,
    logoUrl: post.logoUrl,
    verified: post.verified,
    title: post.title,
    body: post.body,
    imageUrl: post.imageUrl,
    postedAt: post.postedAt,
    event: post.event
      ? {
          id: post.event.id,
          code: post.event.code,
          name: post.event.name,
          startsAt: post.event.startsAt,
          opensAt: post.event.opensAt,
          timeZone: post.event.timeZone,
          playersIn: post.event.playersIn,
          open: post.event.phase === "early" || post.event.phase === "live",
        }
      : null,
    likes: post.likes,
    comments: post.comments,
    liked: post.liked,
    going: post.event ? seated.has(post.event.id) : false,
  }));
}

export async function listFeed(
  playerId: string,
  sessionId: string | null,
  /* Coordinates this request carried from a phone that granted
     permission. Optional so every existing caller keeps working, and
     never persisted - see originForPlayer. */
  device: Point | null = null,
): Promise<FeedEntry[]> {
  /* Every read below answered from one database trip where it can be
     (src/lib/feed/snapshot.ts). What the Feed says does not change. */
  return withFeedSnapshot(playerId, device, () =>
    buildFeed(playerId, sessionId, device),
  );
}

async function buildFeed(
  playerId: string,
  sessionId: string | null,
  device: Point | null,
): Promise<FeedEntry[]> {
  /*
   * FOUR STAGES, NOT FIFTEEN.
   *
   * This function used to await its reads one after another: about
   * fifteen stops, each a round trip or several, and the Feed is the
   * first screen of both clients. Nothing below changed in what it
   * reads or what it returns. What changed is that every read now
   * starts as soon as the things it depends on are known, so the wait
   * is the longest read in each stage rather than the sum of them.
   *
   * Stage one: everything that needs only the viewer.
   */
  const [
    locals,
    following,
    binder,
    wants,
    notices,
    balance,
    me,
    originInfo,
    reach,
    blocked,
    nearby,
    storePosts,
  ] = await Promise.all([
    listLocals(playerId),
    listFollowing(playerId),
    sessionId ? listBinder(sessionId) : Promise.resolve([]),
    listWants(playerId),
    showingAnnouncements(),
    embersBalance(playerId),
    viewerAsAuthor(playerId),
    originForPlayer(playerId, device),
    feedRadiusFor(playerId),
    /* Nothing from a blocked person, and nothing of yours to them: both
       directions in one set, applied to every kind the same way. */
    blockedSet(playerId),
    nearbyMatchesForHolder(playerId).catch(() => []),
    storePostItems(playerId, sessionId),
  ]);

  /* The want list as a set of cards, which is the question two of the item
     kinds below are asking in different words. */
  const wanted = new Set(wants.map((want) => want.cardId));

  const held = heldByCard(binder);
  const followed = new Map(following.map((player) => [player.playerId, player]));

  /*
   * The people whose Flares can reach this feed: everyone followed, plus
   * the viewer.
   *
   * "Whenever i post a flare, it should also show in my feed, like how
   * instagram does that for ur own posts." Nobody follows themselves, so
   * the hunt builder - which only ever accepted authors from the follow
   * list - dropped the viewer's own posts on the floor.
   *
   * Kept SEPARATE from `followed`, deliberately. That map also decides
   * who can appear in "just added to their binder" and who is worth
   * suggesting, and neither of those wants to start talking about you.
   * Only Flares are yours to see.
   */
  const authors = new Map(followed);
  if (me) authors.set(playerId, me);

  /* Where the viewer is, once, for every "2 mi away" on the screen. */
  const origin = originInfo.point;

  /*
   * A store earns a place only when there is somewhere to go: a room open
   * now, or a board already taking Flares. A shop with nothing on is not
   * news, and a feed of "nothing is happening at four shops" is worse than a
   * short feed.
   */
  const live = locals
    .filter((local) => local.liveNow || local.earlyOpen)
    .slice(0, LOCALS_SHOWN);

  /*
   * Stage two: everything that needed the follow list, the binder, the
   * origin or the saved stores, and nothing from each other.
   */
  const [
    areaHunts,
    aroundHunts,
    suggestedPosts,
    playerBySession,
    elsewhere,
    traded,
    matched,
    pack,
    shop,
    nearbyStores,
    wantedFromYou,
  ] = await Promise.all([
    /* Flares with no board behind them - yours and your followed players'.
       They belong to no store, so they are read once here rather than
       per-local like everything else. */
    areaHuntsFor(authors, playerId, held, origin),
    /*
     * And the posts of EVERYONE near you, for the Nearby tab: the same
     * builder, fed the authors found by distance. People you follow are
     * in it too. They were left out, and the founder found a friend nine
     * miles away posting a Flare that never reached his Nearby: "she
     * turned on location and posted a flare, yet, it didnt show in
     * nearby for me." Their posts show on both tabs, each a filter of its
     * own, and on Nearby they wear a "Following" tag.
     */
    nearbyAuthorsFor(playerId, origin, new Set<string>(), reach)
      .then((around) => areaHuntsFor(around, playerId, held, origin))
      .then((hunts) =>
        hunts
          /* An author is found by one post near you, but the builder reads
             all of theirs: only the posts inside the reach stay. */
          .filter((hunt) => hunt.milesAway !== null && hunt.milesAway <= reach)
          .map((hunt) => ({
            ...hunt,
            around: true,
            followed: hunt.playerId ? followed.has(hunt.playerId) : false,
          })),
      ),
    /* A new player's first two weeks: real posts in their games, so the
       Feed has something in it before they follow anybody. */
    /* A suggestion never takes the Feed down: a failed read is no
       suggestions, and the rest of the Feed draws as it always did. */
    popularAuthorsFor(playerId, new Set(followed.keys()))
      .catch((caught) => {
        console.error("Could not read the popular players", caught);
        return { authors: new Map<string, FollowedPlayer>(), label: "" };
      })
      .then(async (popular) => ({
        popular,
        hunts:
          popular.authors.size > 0
            ? (await areaHuntsFor(popular.authors, playerId, held, origin)).map(
                (hunt) => ({ ...hunt, suggested: popular.label }),
              )
            : [],
      })),
    /* A Flare names the session that posted it; the follow list names accounts.
       This is the bridge, and it is one query rather than one per person. */
    sessionsForPlayers([...followed.keys()]),
    /*
     * And then everywhere else. Nothing about this depends on the player,
     * which is exactly the point: it is the item a brand-new account can
     * still be shown. Their own stores are excluded so a local never
     * appears twice under two headings.
     */
    listOpenStores(
      locals.map((local) => local.storeId),
      OPEN_ANYWHERE,
    ),
    tradedItems(locals.map((local) => local.storeId)),
    suggestionItem(playerId, wanted, new Set(followed.keys())),
    /* The shop's two cards only while it is on sale (pro-enabled.ts). */
    SHOP_ENABLED ? packItem(balance) : Promise.resolve([] as PackItem[]),
    SHOP_ENABLED ? shopItem(playerId, balance) : Promise.resolve([] as ShopItem[]),
    nearbyStoreItems(playerId, locals, device),
    /* The lead item, and the one that needs nothing from anybody else
       having posted this week. See wantedItems. */
    wantedItems(sessionId, playerId, held),
  ]);
  const { popular, hunts: popularHunts } = suggestedPosts;

  /* Your own room identity too. Without it a Flare you posted on a
     board mapped to nobody, and your own post at your own shop was the
     one post the Feed would not show you. */
  if (sessionId) playerBySession.set(sessionId, playerId);

  /*
   * The two questions the Feed cannot answer on its own, asked only
   * while they are unanswered. A player with a local and a want list
   * sees neither, which is what keeps them out of the way of the
   * product rather than in front of it.
   */
  const starters: StartItem[] = [];
  if (locals.length === 0) starters.push({ kind: "start", topic: "store" });
  if (wanted.size === 0) starters.push({ kind: "start", topic: "deck" });

  /*
   * Where every store on this screen is, so a recent Flare can say which
   * shop it was posted at. Locals and open-anywhere rooms both, because a
   * Flare from a room you have never saved is still a Flare.
   */
  const stores = new Map(
    [...locals, ...elsewhere].map((local) => [
      local.storeId,
      { name: local.name, city: local.city, joinCode: local.joinCode },
    ]),
  );

  /* Stores already carrying a board above, so a shop is never listed
     twice under two different headings. */
  const shown = new Set([...live, ...elsewhere].map((local) => local.storeId));

  /*
   * Stage three: the boards, and the three kinds that wait on the bridge
   * from sessions to accounts or on the open rooms.
   */
  const [boardLists, added, recent, upcoming, eventUpdates] = await Promise.all([
    Promise.all([
      ...live.map((local) =>
        boardWithHunts(local, true, held, authors, playerBySession, playerId),
      ),
      ...elsewhere.map((local) =>
        boardWithHunts(local, false, held, authors, playerBySession, playerId),
      ),
    ]),
    /* Pickups, from binder_pickups; the old read before it exists. */
    pickupItems(followed, wanted, playerId, cardFacts).then(
      (pickups) => pickups ?? addedItems(followed, playerBySession, wanted),
    ),
    recentItems(sessionId, held, stores, new Set(playerBySession.keys())),
    withGoing(upcomingItems(locals, shown, wanted.size), playerId),
    eventUpdateItems(locals),
  ]);
  /* Nights a store has posted about: their post is the night's card. */
  const postedNights = new Set(
    storePosts.flatMap((post) => (post.event ? [post.event.code] : [])),
  );
  const boards = boardLists.flat();

  /* Nobody answers their wants yet - a new player's usual case - so the
     players behind the suggested posts are offered to follow instead. */
  const suggested: SuggestionItem[] =
    matched.length > 0 || popular.authors.size === 0
      ? matched
      : [
          {
            kind: "suggest",
            players: [...popular.authors.values()].map((person) => ({
              playerId: person.playerId,
              displayName: person.displayName,
              avatarUrl: person.avatarUrl,
              frame: person.frame,
              ring: person.ring,
              aura: person.aura,
              answers: 0,
              note: popular.label.replace("Popular", "Active"),
            })),
          },
        ];

  const nearbyItems: NearbyMatchItem[] =
    nearby.length > 0
      ? [
          {
            kind: "nearbyMatch",
            matches: nearby.slice(0, 5),
            summary: wantedSummaryOf(nearby),
          },
        ]
      : [];

  /*
   * The order is an argument about what is worth a tap, and it runs from
   * things that go stale to things that do not.
   *
   * A notice from us leads, because it is the only item somebody chose to
   * write and it carries an expiry that takes it away again. Then
   * somebody needing a card you are holding, which expires on Friday
   * night. Then a board at one of your own stores, which expires with the
   * event. Then the two questions we cannot answer yet, above the rooms
   * that answer the first of them. Cards somebody just added are news for
   * a few days. A trade already happened and is only ever social proof.
   * And a suggestion is true until you act on it, so it waits at the
   * bottom where it is found rather than pushed.
   */
  const items: FeedItem[] = [
    /* A person nearby who wants your card, before anything about rooms:
       it is the one item that can turn into a trade this week. */
    ...nearbyItems,
    ...wantedFromYou,
    /* Flares near you, newest first: the heart of the Nearby tab. */
    ...byPostedAt<HuntItem>(aroundHunts),
    ...notices.map((notice): AnnouncementItem => ({
      kind: "announcement",
      id: notice.id,
      headline: notice.headline,
      body: notice.body,
      linkLabel: notice.linkLabel,
      linkHref: notice.linkHref,
    })),
    /*
     * EVERYTHING YOU FOLLOW, NEWEST FIRST, your own posts among them.
     *
     * One list by date: your Flares, the people you follow, the shops
     * you follow. The founder, on finding the followed posts filed under
     * a "People you follow" heading beneath a block of his own: "why
     * have the followed people be all the way down there? Makes zero
     * sense. Following tab needs to be sorted in chronological order,
     * with most recent." So the shop that posted an hour ago sits above
     * the Flare from yesterday and under the one from ten minutes ago,
     * whoever posted it. Neither client draws a heading on this tab.
     */
    /* Friends' pickups and store nights that just changed are in this
       stream too (2026-11-29): they are news, by when they happened. */
    ...byPostedAt<HuntItem | StorePostItem | EventUpdateItem | Timed<AddedItem>>([
      ...dedupeHunts([
        ...boards.filter((item): item is HuntItem => item.kind === "hunt"),
        ...areaHunts,
        ...storePosts,
        ...recent.map(asPost).filter((item): item is HuntItem => item.kind === "hunt"),
      ]),
      ...added.filter((item): item is Timed<AddedItem> => Boolean(item.postedAt)),
      ...eventUpdates,
    ]),
    /* Then, for a new player, the suggested posts: below everything they
       follow, so a real follow always leads. */
    ...byPostedAt<HuntItem>(popularHunts),
    ...boards.filter((item) => item.kind === "board" && item.yours),
    /* One card per night: a night a store has posted about is that
       post's card, with its Going, and not a second card here. */
    ...upcoming.filter(
      (item) =>
        item.nextEventAt !== null &&
        !(item.nextEventCode && postedNights.has(item.nextEventCode)),
    ),
    ...starters,
    ...boards.filter((item) => item.kind === "board" && !item.yours),
    /* Guest posts that could not become a post stay as the older row. */
    ...recent.map(asPost).filter((item) => item.kind !== "hunt"),
    ...added.filter((item) => !item.postedAt),
    ...traded,
    ...suggested,
    /* The walk-in-only stores, down here with the other places rather
       than at the top pretending to be tonight. */
    ...upcoming.filter((item) => item.nextEventAt === null),
    ...nearbyStores,
    ...pack,
    ...shop,
  ];

  /* Stage four: the one read that needs the finished list. */
  await decorateHunts(items, playerId, origin);

  /*
   * Every item leaves here knowing where it goes and why it is here.
   * One place, so a new kind cannot ship without an answer to both.
   */
  return dropBlockedItems(items, blocked).map((item) => {
    const section = sectionFor(item);
    /*
     * No "you have this" ring on your own post. The founder: "If I have
     * a card in my binder... it should not glow green for myself. I
     * know I have a printing of that card." The ring is for a card
     * somebody ELSE needs; on your own it says nothing.
     */
    const own =
      item.kind === "hunt" && item.yours
        ? { ...item, cards: item.cards.map((card) => ({ ...card, match: null })) }
        : item;
    return {
      ...own,
      section,
      reason: reasonFor(own),
      tab: tabFor(own, section),
    };
  });
}

/** Posts in a guest's sample: enough to show what the app is, no more. */
const GUEST_SAMPLE_POSTS = 12;

/**
 * The Feed for somebody with no account: a read-only sample of what is
 * being hunted and offered lately, so the first screen a guest (or an
 * App Review tester) sees shows the product instead of an empty column.
 *
 * Only AREA Flares, which were posted to the public on purpose: never a
 * binder, a want list or anything room-only. Nothing here reads a viewer
 * id, so nothing can leak what a particular account would see; the
 * blocks rule is trivially kept, because a guest has blocked nobody and
 * nobody has blocked a guest. `origin`, when the phone sent one, only
 * adds the "2 mi away" line and is never stored.
 *
 * Each post is a `hunt` item with `yours: false`, nothing liked and no
 * match ring (a guest has no binder to match). The app draws every
 * action on it as a door to sign-up.
 */
export async function guestSampleFeed(origin: Point | null): Promise<FeedEntry[]> {
  const admin = getSupabaseAdmin();

  const { data: flares, error } = await admin
    .from("flares")
    .select(
      "id, created_at, card_id, printing_id, posted_batch, deck_label, quantity, note, card_note, grader, grade, accepts_trade, accepts_cash, posted_postal_code, player_id, found_quantity, intent",
    )
    .eq("status", "open")
    .in("intent", ["want", "showcase"])
    .is("event_id", null)
    .not("player_id", "is", null)
    .gte("created_at", since(FLARE_DAYS))
    .order("created_at", { ascending: false })
    .limit(RECENT_READ);

  if (error) {
    console.error("Could not read the guest sample", error);
    return [];
  }
  if (!flares || flares.length === 0) return [];

  /* One post per posting act, newest first, the way a follower sees it. */
  const groups = new Map<string, typeof flares>();
  for (const flare of flares) {
    if (!flare.player_id) continue;
    const key = `${flare.player_id}::${flare.posted_batch ?? flare.id}`;
    if (!groups.has(key) && groups.size >= GUEST_SAMPLE_POSTS) continue;
    groups.set(key, [...(groups.get(key) ?? []), flare]);
  }

  const kept = [...groups.values()].flat();
  const authorIds = [...new Set(kept.flatMap((flare) => flare.player_id ?? []))];
  const [facts, faces, { data: names }] = await Promise.all([
    cardFacts(kept.map((flare) => flare.card_id)),
    facesFor(authorIds),
    admin.from("players").select("id, display_name").in("id", authorIds),
  ]);
  const nameById = new Map((names ?? []).map((row) => [row.id, row.display_name]));

  return [...groups.entries()].flatMap(([key, group]): FeedEntry[] => {
    const authorId = key.split("::")[0];
    const displayName = nameById.get(authorId);
    /* A poster with no name is not a person a guest can be shown. */
    if (!displayName) return [];
    const face = faces.get(authorId);
    const posted = pointForPostalCode(group[0]?.posted_postal_code);
    const milesAway =
      origin && posted ? Math.round(milesApart(origin, posted) * 10) / 10 : null;
    const cards: FeedCard[] = firstPerCard(group, (flare) => flare.card_id).map(
      (flare) => {
        const fact = facts.get(flare.card_id);
        return {
          cardId: flare.card_id,
          cardName: fact?.cardName ?? "Unknown card",
          cardNumber: fact?.cardNumber ?? "",
          imageUrl: fact?.imageUrl ?? null,
          match: null,
          flareId: flare.id,
          state: "open",
          youOffered: false,
          printingId: flare.printing_id,
          quantity: flare.quantity,
          remaining: Math.max(0, flare.quantity - (flare.found_quantity ?? 0)),
          huntRequestId: null,
          cardNote: flare.card_note ?? null,
          slab: slabOf(flare.grader, flare.grade),
        };
      },
    );
    const item: HuntItem = {
      kind: "hunt",
      postId: key.slice(authorId.length + 2),
      likes: 0,
      comments: 0,
      liked: false,
      code: null,
      storeName: null,
      eventName: null,
      playerId: authorId,
      displayName,
      avatarUrl: face?.avatarUrl ?? null,
      frame: face?.frame ?? null,
      ring: face?.ring ?? null,
      direction: group[0]?.intent === "showcase" ? "showcase" : "want",
      deckLabel: group[0]?.deck_label ?? null,
      postedAt: group[0]?.created_at ?? new Date().toISOString(),
      milesAway,
      storeId: null,
      acceptsTrade: group.some((flare) => flare.accepts_trade ?? true),
      acceptsCash: group.some((flare) => flare.accepts_cash ?? false),
      note: group.find((flare) => flare.note)?.note ?? null,
      offers: 0,
      hunt: null,
      remainingCopies: 0,
      completed: false,
      total: cards.length,
      youCanAnswer: 0,
      cards: cards.slice(0, CARD_RAIL_CAP),
      yours: false,
    };
    return [
      {
        ...item,
        section: "nearby",
        reason: "Posted recently on cardflare",
        tab: "nearby",
      },
    ];
  });
}
