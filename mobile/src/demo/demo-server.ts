import type { FeedCard } from "../api";
import { cleanMentions } from "../card-mentions";
import type { WantedSort } from "../nearby-shared";
import {
  DEMO_STORE,
  demoCheckIn,
  demoEventFeed,
  demoIsPickup,
  demoGoing,
  demoGoingBinder,
  demoIsGoing,
  demoIsStore,
  demoStoreProfile,
  demoIsGoingEvent,
  demoSetGoing,
  demoIsPickupBinder,
  demoPickupBinder,
  demoIsRoom,
  demoRoomMatches,
  demoSetHome,
  DEMO_WALKIN_EVENT,
  demoPeek,
  demoPickupComment,
  demoPickupLike,
  demoPickupPost,
  demoRoom,
  demoTakeDown,
  demoRoomFlare,
} from "./demo-events";
import {
  demoInbox,
  demoIsSupportThread,
  demoMyThread,
  demoResolve,
  demoStaffReply,
  demoStaffThread,
  demoSupportState,
  demoWriteIn,
} from "./demo-support";
import {
  demoIsChatStore,
  demoSendStoreMessage,
  demoStoreChat,
  demoStoreConversations,
} from "./demo-store-chat";
import {
  demoAnswerOffer,
  demoCreateOffer,
  demoCreateThreadOffer,
  demoOffer,
  demoOffersFor,
  demoTheirBinder,
  demoTheirBinderSummaries,
  demoOfferCards,
  demoReactToShare,
  type DemoWantedCard,
  DEMO_PRIVATE_BINDER_ID,
  demoPrivateBinder,
  demoPrivateBinderSummary,
  type DemoPicked,
} from "./demo-offers";
import { chatPick, faceOf, lineOf, type PickedCard } from "../chat-pick";
import { sharedCardsBody } from "../offer-message";
import { PEOPLE } from "./demo-people";
import {
  demoAddInviter,
  demoInvite,
  demoReferralPopupOwed,
  demoReferralPopupSeen,
  demoReferrals,
} from "./demo-referrals";
import { shippedRingArt } from "../wrap-rings";
import {
  DEMO_EMBERS,
  demoBalance,
  demoBundlePieces,
  demoBuyPack,
  demoBuyWithMoney,
  demoGiftsSeen,
  demoWelcomeSeen,
  demoOpenPack,
  demoOwns,
  demoPacks,
  demoOnSale,
  demoShelf,
  demoShopBuy,
  demoShopBuyBundle,
  demoShopFront,
  demoShopGift,
  demoShopWish,
} from "./demo-shop";
import {
  demoYourFlareCards,
  demoAnswerTrade,
  demoAnswerBinders,
  demoConfirmSwap,
  demoComment,
  demoFeed,
  demoFollow,
  demoHunt,
  demoLike,
  demoMarkRead,
  demoRememberPlayer,
  demoTradeHistory,
  type DemoContact,
  demoNotifications,
  demoHaveNearYou,
  demoMarkMatchesSeen,
  demoNearbyMatches,
  demoOpenThread,
  demoPeople,
  demoWanted,
  demoPost,
  demoProfile,
  demoProposeTrade,
  demoPublish,
  demoSend,
  demoThread,
  demoThreads,
  demoUnread,
} from "./demo-world";

/**
 * Demo mode's server, on the phone. `call` in api.ts asks here first
 * (see demo-mode.ts for why it exists and where it is allowed to run).
 *
 * Three answers:
 *
 * - a SCRIPTED read - the Feed, a post, a hunt, a made-up person, your
 *   messages, your notices - comes from demo-world.ts;
 * - a WRITE of any kind is answered here and never leaves the phone:
 *   the ones a screen shows (a like, a comment, a message, a trade, a
 *   new post) change the world in memory, everything else says ok;
 * - any other READ returns null, and `call` goes to the real server
 *   for it. Reading changes nothing, and it is how your own profile,
 *   your binders and the card catalogue stay real, as the founder
 *   asked: "can use my own profile for some of the things such as
 *   showing off trade binders".
 */

/* `refuse`: answered as the server's refusal would be (an ApiError). */
export type DemoAnswer = {
  value: unknown;
  refuse?: { status: number; code: string };
} | null;

/* What the real server has told us, for the writes that need it. */
let me: { playerId: string; displayName: string; avatarUrl: string | null; handle: string } = {
  playerId: "demo-you",
  displayName: "You",
  avatarUrl: null,
  handle: "you",
};
const cardsSeen = new Map<string, Omit<FeedCard, "match">>();

/**
 * The composer's cards, named, just before a demo post: a card added in
 * a way the demo layer never read (a cart restored from the phone, a
 * card handed in from elsewhere) was posted as "Card" with no art - the
 * founder, posting in demo mode: it "just says card and card".
 */
export function demoRememberCards(
  cards: {
    cardId: string;
    printingId: string | null;
    name: string;
    cardNumber: string;
    imageUrl: string | null;
    printingLabel?: string | null;
  }[],
): void {
  for (const card of cards) {
    const entry = {
      cardId: card.cardId,
      cardName: card.name,
      cardNumber: card.cardNumber,
      imageUrl: card.imageUrl,
      printingId: card.printingId,
      printingLabel: card.printingLabel ?? null,
    };
    if (card.printingId) cardsSeen.set(`${card.cardId}:${card.printingId}`, entry);
    cardsSeen.set(card.cardId, entry);
  }
}
const huntsSeen = new Map<string, string>();
/*
 * Cards deleted from the Flare tab's list in demo mode. The delete never
 * leaves the phone, but the list is a real read, so without this the
 * card came straight back - the founder: "upon swiping to delete, the
 * card delete for a second, then comes right back." Remembered for the
 * session and left out of every /me read after (demoSaw).
 */
const droppedWants = new Set<string>();
const droppedOfferings = new Set<string>();

/*
 * What you put on in demo mode: worn for the session, never sent. The
 * profile and the wardrobe are real reads, so without this a look saved
 * with Done showed for a moment and then the real one came back - the
 * founder, in demo mode without knowing it: "it seems like no cosmetics
 * saved when i applied them". Laid over every read of your own profile
 * and wardrobe (demoSaw), with a dropped-in ring's file carried along.
 */
const wornHere = new Map<string, string | null>();
/*
 * Your showcase as the Dress view left it in demo mode: each card's own
 * picks, cards taken off, and the order cards were moved into. Never
 * sent, laid over every read of your own profile, as wornHere is.
 */
const dressHere = new Map<string, Record<string, string | null>>();
const showcaseGone = new Set<string>();
let showcaseOrder: string[] | null = null;
/* The real shelf's order as last read, which a first move starts from. */
let lastShowcase: string[] = [];
/* The real shelf as last read (card and art) and its cap, so an add of
   what is already up, or past the cap, is refused as the server would. */
let realShelf: { id: string; key: string }[] = [];
let shelfLimit = 9;
/* Cards put up in demo mode, laid after the real ones. */
const showcaseAdded: {
  id: string;
  cardId: string;
  printingId: string | null;
  name: string;
  number: string;
  imageUrl: string | null;
  position: number;
  frame: null;
  holo: null;
  note: null;
  dress: Record<string, string | null>;
}[] = [];
const artBySlug = new Map<string, unknown>();
/* What the real server last said you wear, under wornHere: the shop's
   "Wearing" ticks and its locker read the two together. */
const realEquips: Record<string, string | null> = {};
/* The real wardrobe's cosmetics, by slug, for the shop's Locker. */
const wardrobeSeen = new Map<string, { slug: string; kind: string; name: string; description: string }>();

/** Everything the real account owns or wears that demo's catalogue lacks. */
function lockerExtras() {
  const extras = new Map(wardrobeSeen);
  for (const [kind, slug] of Object.entries(realEquips)) {
    if (!slug || extras.has(slug)) continue;
    const name = slug
      .split("-")
      .slice(1)
      .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
      .join(" ");
    extras.set(slug, { slug, kind, name, description: "" });
  }
  return [...extras.values()];
}

/** What you wear right now in demo mode: the real look, then this session's. */
function wornNow(): Record<string, string | null> {
  return { ...realEquips, ...Object.fromEntries(wornHere) };
}

const isDemoId = (id: string) => id.startsWith("demo-");

/** The crowd behind your follower count: made-up, pictured, many. */
const CROWD_NAMES = [
  "Riley", "Noah P", "Isla", "Mateo", "Chloe R", "Kenji", "Amara", "Lucas",
  "Sofia M", "Ethan", "Yuki", "Diego", "Nora", "Felix", "Imani", "Oscar",
  "Lena", "Rafael", "Mila", "Jonah", "Aria", "Kai", "Esme", "Tariq",
  "Ruby", "Hugo", "Zara", "Milo", "Ines", "Caleb", "Leah", "Ravi",
  "Elena", "Owen", "Sana", "Finn", "Maeve", "Dante", "Juno", "Arlo",
  "Tess", "Bodhi", "Lila", "Omar", "Wren", "Jasper", "Nina", "Ezra",
];
const STYLES = ["notionists", "lorelei", "open-peeps", "avataaars"];
const BACKGROUNDS = ["b6e3f4", "ffd5dc", "c0aede", "d1d4f9", "ffdfbf", "c1f4c5"];
const RINGS = [null, "ring-sakura", null, "ring-ember", "ring-galaxy", null, "ring-water"];

const crowd = CROWD_NAMES.map((displayName, index) => ({
  playerId: `demo-crowd-${index}`,
  displayName,
  avatarUrl: `https://api.dicebear.com/9.x/${STYLES[index % STYLES.length]}/png?seed=${encodeURIComponent(
    displayName,
  )}&size=256&backgroundColor=${BACKGROUNDS[index % BACKGROUNDS.length]}`,
  frame: null,
  ring: RINGS[index % RINGS.length],
  aura: null,
  partners: index % 3 === 0,
}));

/** How much of the crowd you follow back. */
const FOLLOWING_CROWD = 19;

const named = Object.values(PEOPLE).map((p) => ({
  playerId: p.playerId,
  displayName: p.displayName,
  avatarUrl: p.avatarUrl,
  frame: p.frame,
  ring: p.ring,
  aura: p.aura,
  partners: true,
}));

/** Remember what a real read said, where a later write needs it. */
export function demoSaw(method: string, path: string, value: unknown): unknown {
  const route = path.split("?")[0];
  if (method !== "GET" || !value || typeof value !== "object") return value;
  const body = value as Record<string, unknown>;

  /* Real players met while browsing, so an offer to one of them opens a
     conversation with their name and face (demo-world.ts). */
  rememberWhoISaw(route, body);

  /* Trades confirmed in demo mode lead the Trades tab (demo-world.ts). */
  if (route === "/api/v1/trades/history" && body.history && typeof body.history === "object") {
    const history = body.history as {
      locked: boolean;
      totals: { trades: number; got: number; gave: number; embers: number };
      trades: unknown[];
    };
    const extra = demoTradeHistory();
    if (extra.length > 0) {
      return {
        ...body,
        history: {
          ...history,
          locked: false,
          totals: {
            trades: history.totals.trades + extra.length,
            got: history.totals.got + extra.filter((row) => row.got).length,
            gave: history.totals.gave + extra.filter((row) => !row.got).length,
            embers: history.totals.embers + extra.reduce((sum, row) => sum + row.embers, 0),
          },
          trades: [...extra, ...history.trades],
        },
      };
    }
  }

  /* A private binder of yours, so the "+" and an offer's "You give" have
     your private collection to pick from (demo-offers.ts). */
  if (route === "/api/v1/binders" && Array.isArray(body.binders)) {
    const list = body.binders as { id: string }[];
    if (!list.some((binder) => binder.id === DEMO_PRIVATE_BINDER_ID)) {
      return { ...body, binders: [...list, demoPrivateBinderSummary()] };
    }
  }

  /* A card's own page: every art's printings, so a printing picked
     there for the showcase goes up with that art (showcase-add below). */
  const pageMatch = /^\/api\/v1\/cards\/([^/]+)\/page$/.exec(route);
  if (pageMatch && body.page && typeof body.page === "object") {
    const card = (body.page as {
      card?: {
        cardId: string;
        name: string;
        number: string;
        arts?: { imageUrl: string; label: string; printingIds?: string[] }[];
      };
    }).card;
    for (const art of card?.arts ?? []) {
      for (const printingId of art.printingIds ?? []) {
        cardsSeen.set(`${card?.cardId}:${printingId}`, {
          cardId: card?.cardId ?? "",
          cardName: card?.name ?? "",
          cardNumber: card?.number ?? "",
          imageUrl: art.imageUrl,
          printingId,
          printingLabel: art.label || null,
        });
      }
    }
  }

  /* A card's page in demo mode: a few made-up players who have it and
     are after it, so "Maya and 2 others near you have it" shows on the
     composer (2026-12-01). Real lists are kept when they say anything. */
  if (/^\/api\/v1\/cards\/[^/]+\/page$/.test(route)) {
    const page = body.page as
      | { located?: boolean; holders?: unknown[]; hunters?: unknown[] }
      | undefined;
    if (page) {
      const face = (key: keyof typeof PEOPLE) => ({
        playerId: PEOPLE[key].playerId,
        displayName: PEOPLE[key].displayName,
        avatarUrl: PEOPLE[key].avatarUrl,
        frame: null,
        ring: null,
        aura: null,
      });
      page.located = true;
      if (!page.holders?.length) {
        page.holders = (["maya", "kaito", "hana"] as const).map((key, index) => ({
          player: face(key),
          milesLabel: `${index + 1} mi`,
        }));
      }
      if (!page.hunters?.length) {
        page.hunters = (["jordan", "priya"] as const).map((key) => ({
          player: face(key),
          milesLabel: "2 mi",
          postId: null,
          huntId: null,
          printingLabel: null,
          quantity: 1,
        }));
      }
    }
    return body;
  }

  if (route === "/api/v1/me") {
    /* Your demo Flares on your own list too, newest first, until the
       app closes (demoYourFlareCards). */
    if (Array.isArray(body.wants)) {
      const mine = demoYourFlareCards().map(({ flareId, postedAt, direction, deckLabel, card }) => ({
        id: flareId,
        cardId: card.cardId,
        direction: direction === "showcase" ? "offering" : "want",
        cardName: card.cardName,
        cardNumber: card.cardNumber,
        printingId: card.printingId ?? null,
        printingLabel: card.printingLabel ?? null,
        quantity: card.quantity ?? 1,
        note: null,
        deckLabel,
        imageUrl: card.imageUrl,
        postedAt,
        postedBoards: [],
      }));
      body.wants = [...mine, ...(body.wants as unknown[])];
    }
    if (Array.isArray(body.wants)) {
      body.wants = (body.wants as { id: string; cardId: string; direction?: string }[]).filter(
        (want) =>
          !droppedWants.has(want.id) &&
          !(want.direction === "offering" && droppedOfferings.has(want.cardId)),
      );
    }
    const player = body.player as
      | {
          id: string;
          displayName: string;
          handle?: string;
          avatarUrl?: string | null;
          founderNote?: boolean;
          referralPopup?: boolean;
        }
      | undefined;
    /* The founder's note (welcome-notes.tsx): once a demo session, on
       the Feed after the intro, so the founder can see it. */
    if (player) player.founderNote = !founderNoteSeen;
    /* The Feed's invite card (referrals.tsx): once a demo session, after
       the founder's note (demo-referrals.ts). */
    if (player) player.referralPopup = demoReferralPopupOwed();
    if (player) {
      me = {
        playerId: player.id,
        displayName: player.displayName,
        avatarUrl: player.avatarUrl ?? null,
        handle: player.handle ?? me.handle,
      };
    }
  }

  if (route === "/api/v1/cards" && Array.isArray(body.cards)) {
    for (const hit of body.cards as {
      id: string;
      name: string;
      cardNumber: string;
      basePrintingId: string | null;
      printings: { id: string; label: string | null; imageUrl: string | null }[];
    }[]) {
      for (const printing of hit.printings) {
        const card = {
          cardId: hit.id,
          cardName: hit.name,
          cardNumber: hit.cardNumber,
          imageUrl: printing.imageUrl ?? hit.printings[0]?.imageUrl ?? null,
          printingId: printing.id,
          printingLabel: printing.label,
        };
        cardsSeen.set(`${hit.id}:${printing.id}`, card);
        if (!cardsSeen.has(hit.id) || printing.id === hit.basePrintingId) {
          cardsSeen.set(hit.id, card);
        }
      }
    }
  }

  /* The wardrobe: what you own is real, what you wear is this session's. */
  if (route === "/api/v1/customize" && Array.isArray(body.sections)) {
    const sections = body.sections as {
      kind: string;
      items: {
        slug: string;
        name?: string;
        description?: string;
        equipped: boolean;
        owned?: boolean;
        art?: unknown;
      }[];
    }[];
    Object.assign(realEquips, body.equips ?? {});
    for (const section of sections) {
      for (const item of section.items) {
        /* The wrap rings are drawings even before the live catalogue
           says so (supabase/migrations/20261203120000_wrap_rings.sql),
           so demo shows them as they will ship. */
        if (!item.art && shippedRingArt(item.slug)) item.art = shippedRingArt(item.slug);
        if (item.art) artBySlug.set(item.slug, item.art);
        if (item.owned || item.equipped) {
          wardrobeSeen.set(item.slug, {
            slug: item.slug,
            kind: section.kind,
            name: item.name ?? item.slug,
            description: item.description ?? "",
          });
        }
        /* Demo owns everything but the Fire & Ice drop (demo-shop.ts),
           so the wardrobe and the shop's locker agree. */
        item.owned = demoOwns(item.slug);
        /* On demo's shelf or not, as the shop floor has it: the Dress
           view draws the six locked, with their price, and buys them. */
        (item as { shop?: unknown }).shop = demoShelf(item.slug);
        if (wornHere.has(section.kind)) item.equipped = item.slug === wornHere.get(section.kind);
      }
    }
    /* Any of the six the live catalogue does not list yet, so the
       Dress view always has them to show. */
    for (const sale of demoOnSale()) {
      const section = sections.find((entry) => entry.kind === sale.kind);
      if (!section || section.items.some((item) => item.slug === sale.slug)) continue;
      const fresh = {
        ...sale,
        status: "live",
        owned: demoOwns(sale.slug),
        equipped: wornHere.get(sale.kind) === sale.slug,
        art: shippedRingArt(sale.slug),
        shop: demoShelf(sale.slug),
      };
      section.items.unshift(fresh);
    }
    /* What is on the shelf leads every row, as the server sorts it. */
    for (const section of sections) {
      section.items.sort(
        (a, b) =>
          Number(Boolean((b as { shop?: unknown }).shop)) -
          Number(Boolean((a as { shop?: unknown }).shop)),
      );
    }
    body.balance = demoBalance();
    body.equips = { ...(body.equips as object), ...Object.fromEntries(wornHere) };
  }

  /* Your own profile stays real, but its counts agree with the
     followers and following demo mode lists when they are opened, and
     it wears what you put on here. */
  if (route === "/api/v1/profile" && body.profile && typeof body.profile === "object") {
    /* Your demo Flares on your profile's Flares tab, until the app closes. */
    const withFlares = body.profile as { flares?: unknown[] };
    if (Array.isArray(withFlares.flares)) {
      const mine = demoYourFlareCards().map(({ flareId, direction, deckLabel, card }) => ({
        id: flareId,
        cardId: card.cardId,
        cardName: card.cardName,
        cardNumber: card.cardNumber,
        printingLabel: card.printingLabel ?? null,
        imageUrl: card.imageUrl,
        quantity: card.quantity ?? 1,
        direction: direction === "showcase" ? "offering" : "want",
        deckLabel,
      }));
      withFlares.flares = [...mine, ...withFlares.flares];
    }
    const profile = body.profile as {
      stats?: Record<string, number>;
      equips?: Record<string, string | null> | null;
      wear?: Record<string, unknown> | null;
      embersBalance?: number;
      embersEarned?: number;
    };
    Object.assign(realEquips, profile.equips ?? {});
    /* The shop's balance, so a demo purchase shows everywhere. */
    profile.embersBalance = demoBalance();
    /* And the badge: demo's one number, not the real account's (the
       shop said 25,000 while the profile said 55). Lifetime earned, so
       a demo purchase lowers the balance and leaves this alone. */
    profile.embersEarned = DEMO_EMBERS;
    if (wornHere.size > 0) {
      profile.equips = { ...profile.equips, ...Object.fromEntries(wornHere) };
      const wear: Record<string, unknown> = {
        ring: null,
        aura: null,
        ringArt: null,
        auraArt: null,
        ...profile.wear,
      };
      for (const kind of ["ring", "aura"] as const) {
        if (!wornHere.has(kind)) continue;
        const slug = wornHere.get(kind) ?? null;
        wear[kind] = slug;
        wear[`${kind}Art`] = slug
          ? (artBySlug.get(slug) ?? (kind === "ring" ? shippedRingArt(slug) : null))
          : null;
      }
      profile.wear = wear;
    }
    const shelf = (profile as { showcase?: { id: string; dress?: object }[] }).showcase;
    const limit = (profile as { showcaseLimit?: unknown }).showcaseLimit;
    if (typeof limit === "number") shelfLimit = limit;
    if (Array.isArray(shelf)) {
      realShelf = (shelf as { id: string; cardId?: string; printingId?: string | null }[])
        .filter((card) => !showcaseAdded.some((added) => added.id === card.id))
        .map((card) => ({ id: card.id, key: `${card.cardId}:${card.printingId ?? null}` }));
      let cards = [...shelf, ...showcaseAdded].filter(
        (card) => !showcaseGone.has(card.id),
      );
      lastShowcase = cards.map((card) => card.id);
      for (const card of cards) {
        const own = dressHere.get(card.id);
        if (own) card.dress = { ...(card.dress ?? {}), ...own };
      }
      if (showcaseOrder) {
        const at = (id: string) => {
          const index = showcaseOrder?.indexOf(id) ?? -1;
          return index === -1 ? Number.MAX_SAFE_INTEGER : index;
        };
        cards = [...cards].sort((a, b) => at(a.id) - at(b.id));
      }
      (profile as { showcase?: unknown }).showcase = cards;
    }
    if (profile.stats) {
      profile.stats = {
        ...profile.stats,
        followers: named.length + crowd.length,
        following: named.length + FOLLOWING_CROWD,
      };
    }
  }

  /* Packs: the real sets, with demo's own sealed packs to tear open. */
  if (route === "/api/v1/packs") {
    return demoPacks(body as Parameters<typeof demoPacks>[0]);
  }

  if (route === "/api/v1/hunts" && Array.isArray(body.hunts)) {
    for (const hunt of body.hunts as { id?: string; name: string }[]) {
      if (hunt.id) huntsSeen.set(hunt.id, hunt.name);
    }
  }

  return value;
}

/* The founder's note, closed this demo session (demoSaw's /me). */
let founderNoteSeen = false;

const ok = (extra: Record<string, unknown> = {}): DemoAnswer => ({
  value: { ok: true, ...extra },
});

export function demoAnswer(method: string, path: string, body: unknown): DemoAnswer {
  const route = path.split("?")[0];
  const parts = route.split("/").filter(Boolean).map(decodeURIComponent);
  const input = (body ?? {}) as Record<string, unknown>;

  /* --- Reads ------------------------------------------------------ */
  if (method === "GET") {
    if (route === "/api/v1/feed") {
      /* The store night's kinds lead Following (demo-events.ts), under
         your own posts, which a new one still lands on top of. */
      const feed = demoFeed();
      const own = feed.items.findIndex(
        (item) => !(item.kind === "hunt" && "yours" in item && item.yours),
      );
      const at = own === -1 ? feed.items.length : own;
      return {
        value: {
          ...feed,
          items: [...feed.items.slice(0, at), ...demoEventFeed(), ...feed.items.slice(at)],
        },
      };
    }
    /* The store the phone is standing in, its room and the banner's look
       inside it (demo-events.ts). */
    /* Messaging Dragon's Lair (demo-store-chat.ts). */
    if (route === "/api/v1/store-messages") {
      return { value: { conversations: demoStoreConversations() } };
    }
    if (parts.length === 5 && parts[2] === "stores" && parts[4] === "messages" && demoIsChatStore(parts[3])) {
      return { value: demoStoreChat() };
    }
    /* CardFlare Support (demo-support.ts): yours, and the two inboxes. */
    if (route === "/api/v1/support") return { value: demoSupportState() };
    if (route === "/api/v1/support/inbox") {
      const queue = /[?&]queue=suggestions/.test(path) ? "suggestions" : "support";
      const status = /[?&]status=resolved/.test(path) ? "resolved" : "open";
      return { value: { rows: demoInbox(queue, status) } };
    }
    if (parts.length === 5 && parts[2] === "support" && parts[3] === "t") {
      const thread = demoStaffThread(parts[4]);
      return thread ? { value: { thread } } : null;
    }
    if (parts.length === 4 && parts[2] === "support" && (parts[3] === "support" || parts[3] === "suggestions")) {
      return { value: { thread: demoMyThread(parts[3]) } };
    }
    /* Search's People and Stores (2026-12-01): the made-up people and
       Dragon's Lair answer, so "Kaito" or "Dragon" works in a demo. */
    if (route === "/api/players/search" || route === "/api/v1/stores/search") {
      const q = decodeURIComponent(/[?&]q=([^&]*)/.exec(path)?.[1] ?? "")
        .toLowerCase()
        .replace(/^@/, "")
        .trim();
      if (route === "/api/players/search") {
        const players = Object.values(PEOPLE)
          .filter(
            (person) =>
              q.length > 0 &&
              (person.displayName.toLowerCase().includes(q) || person.handle.includes(q)),
          )
          .map((person) => ({
            playerId: person.playerId,
            displayName: person.displayName,
            handle: person.handle,
            avatarUrl: person.avatarUrl,
            frame: null,
            ring: null,
            aura: null,
          }));
        return { value: { players } };
      }
      const lair = `${DEMO_STORE.storeName} dragonslair austin tx`.toLowerCase();
      const stores =
        q.length > 0 && lair.includes(q)
          ? [
              {
                storeId: DEMO_STORE.storeId,
                name: DEMO_STORE.storeName,
                handle: "dragonslair",
                city: "Austin",
                region: "TX",
                verified: true,
              },
            ]
          : [];
      return { value: { stores } };
    }
    if (route === `/api/v1/binders/${DEMO_PRIVATE_BINDER_ID}`) {
      return { value: { binder: demoPrivateBinder() } };
    }
    /* A demo trade offer (demo-offers.ts). */
    if (parts.length === 4 && parts[2] === "offers") {
      const offer = demoOffer(parts[3]);
      return offer ? { value: { offer } } : null;
    }
    if (route === "/api/v1/stores/here") return { value: { store: DEMO_STORE } };
    /* Dragon's Lair's page (demo-events.ts). */
    if (parts.length === 4 && parts[2] === "stores" && demoIsStore(parts[3])) {
      return { value: { store: demoStoreProfile() } };
    }
    if (route === "/api/v1/stores/peek") {
      const peek = demoPeek();
      /* A store's page: wants only, no clocks (as the server answers). */
      if (/[?&]wants=1/.test(path)) {
        const cards = peek.cards.filter((card) => card.intent === "want");
        return { value: { ...peek, cards, flareCount: cards.length, timers: [] } };
      }
      return { value: peek };
    }
    /* Who's going to the OP-12 Prerelease (demo-events.ts). */
    if (parts.length === 5 && parts[2] === "rooms" && parts[4] === "going" && demoIsGoing(parts[3])) {
      return { value: demoGoing(parts[3]) };
    }
    /* The walk-in room's matches (2026-12-24). */
    if (route === `/api/v1/nights/${DEMO_WALKIN_EVENT}/matches`) {
      return { value: demoRoomMatches() };
    }
    if (parts.length === 4 && parts[2] === "rooms" && demoIsRoom(parts[3])) {
      return { value: demoRoom(parts[3]) };
    }
    if (parts.length === 4 && parts[2] === "posts" && demoIsPickup(parts[3])) {
      return { value: { post: demoPickupPost() } };
    }
    /* /api/v1/posts/:id/comments: the comments sheet's own read, for any
       made-up post, so the thread opens in demo mode as it does for real. */
    if (
      parts.length === 5 &&
      parts[2] === "posts" &&
      parts[4] === "comments" &&
      (demoIsPickup(parts[3]) || isDemoId(parts[3]))
    ) {
      const thread = demoIsPickup(parts[3])
        ? demoPickupPost().thread
        : (demoPost(parts[3])?.thread ?? []);
      return {
        value: {
          comments: thread.map((line) => ({
            ...line,
            mine: line.playerId === me.playerId,
            deletable: line.playerId === me.playerId,
          })),
        },
      };
    }
    /* Nearby matches (demo-world.ts). */
    if (route === "/api/v1/nearby/matches") {
      return { value: demoNearbyMatches(/[?&]summary=1/.test(path)) };
    }
    /* Have cards you want, the digest's tap (demo-world.ts). */
    if (route === "/api/v1/nearby/have") return { value: demoHaveNearYou() };
    if (route === "/api/v1/nearby/wanted") {
      const sort = /[?&]sort=(most|closest|newest)/.exec(path)?.[1] ?? "most";
      return { value: demoWanted(sort as WantedSort) };
    }
    /* Traders near you, the UI experiment's list (src/ui-experiment.ts):
       made-up people with made-up counts, in demo mode only. */
    if (route === "/api/v1/nearby/traders") {
      const matchingOnly = /[?&]matching=1/.test(path);
      const rows = [
        { who: PEOPLE.maya, trade: 148, match: 3 },
        { who: PEOPLE.kaito, trade: 86, match: 2 },
        { who: PEOPLE.jordan, trade: 212, match: 1 },
        { who: PEOPLE.theo, trade: 64, match: 0 },
        { who: PEOPLE.ava, trade: 39, match: 0 },
        { who: PEOPLE.priya, trade: 27, match: 0 },
      ].filter((row) => !matchingOnly || row.match > 0);
      return {
        value: {
          state: "ok",
          radius: 25,
          hunting: 14,
          traders: rows.map(({ who, trade, match }) => ({
            playerId: who.playerId,
            displayName: who.displayName,
            handle: who.handle,
            avatarUrl: who.avatarUrl,
            frame: who.frame,
            miles: Math.max(1, Math.round(who.miles)),
            milesLabel: who.miles < 2 ? "Under 2 mi away" : `About ${Math.round(who.miles)} mi away`,
            tradeCount: trade,
            matchCount: match,
          })),
        },
      };
    }
    /* Settings -> Referrals and an invite link (demo-referrals.ts). */
    if (route === "/api/v1/referrals") return { value: demoReferrals(me.handle) };
    if (parts.length === 4 && parts[2] === "invite") {
      return { value: demoInvite(parts[3]) };
    }
    if (route === "/api/v1/notifications") return { value: demoNotifications() };
    if (route === "/api/v1/notifications/unread") return { value: demoUnread() };
    if (route === "/api/v1/local/threads") return { value: demoThreads() };
    /* The Messages dot's count, from the same demo conversations the
       list draws. Before the thread-by-id route below, which would
       read "unread" as an id and let the request out to the real
       server, where the answer is the real account's count. */
    if (route === "/api/v1/local/threads/unread") {
      return {
        value: {
          unread: demoThreads().threads.reduce(
            (sum, thread) => sum + Math.max(0, thread.unread),
            0,
          ),
        },
      };
    }
    if (route === "/api/v1/followers") return { value: { followers: [...named, ...crowd] } };
    if (route === "/api/v1/following") {
      return { value: { following: [...named, ...crowd.slice(0, FOLLOWING_CROWD)] } };
    }

    /* /api/v1/local/threads/:id */
    if (parts.length === 5 && route.startsWith("/api/v1/local/threads/")) {
      const read = demoThread(parts[4]);
      /* With demo mode's trade offers in it (demo-offers.ts). */
      const thread = read ? { ...read, offers: demoOffersFor(parts[4]) } : null;
      if (thread) return { value: thread };
    }
    /* /api/v1/posts/:id */
    if (parts.length === 4 && parts[2] === "posts" && isDemoId(parts[3])) {
      const post = demoPost(parts[3]);
      return post ? { value: { post } } : null;
    }
    /* /api/v1/hunts/:id */
    if (parts.length === 4 && parts[2] === "hunts" && isDemoId(parts[3])) {
      const hunt = demoHunt(parts[3]);
      return hunt ? { value: { hunt } } : null;
    }
    /* /api/players/:id and its people and binders */
    if (parts[0] === "api" && parts[1] === "players" && parts[2] && isDemoId(parts[2])) {
      if (parts.length === 3) {
        const profile = demoProfile(parts[2]);
        if (profile) return { value: profile };
      }
      /* Kaito's PC binder, the pickup's tile's door (demo-events.ts). */
      if (parts[3] === "binders" && parts[4] && demoIsPickupBinder(parts[2], parts[4])) {
        return { value: { binder: demoPickupBinder() } };
      }
      if (parts[3] === "binders" && parts[4]) {
        const going = demoGoingBinder(parts[2], parts[4]);
        if (going) return { value: { binder: going } };
      }
      if (parts[3] === "people") return { value: demoPeople(parts[2]) };
      /* Their trade binder, for an offer's "You get" (demo-offers.ts). */
      if (parts[3] === "binders" && parts[4]) {
        const theirs = demoTheirBinder(parts[2]);
        if (theirs && theirs.id === parts[4]) return { value: { binder: theirs } };
      }
      if (parts[3] === "binders") {
        return { value: { binders: demoTheirBinderSummaries(parts[2]) } };
      }
    }
    /* The shop floor is made up on the phone (demo-shop.ts). */
    if (route === "/api/v1/shop") return { value: { ok: true, shop: demoShopFront(wornNow(), lockerExtras()) } };
    /* Everything else is real: your profile, your binders, the catalogue. */
    return null;
  }

  /* --- Referrals: an inviter added, the Feed's card closed --------- */
  if (route === "/api/v1/referrals") {
    if (input.action === "popup-seen") {
      demoReferralPopupSeen();
      return ok();
    }
    if (input.action === "add-inviter") {
      return { value: demoAddInviter(typeof input.handle === "string" ? input.handle : "") };
    }
    return ok();
  }

  /* --- A new player's two notes, closed (welcome-notes.tsx) -------- */
  if (route === "/api/v1/welcome") {
    if (input.seen === "shop") demoWelcomeSeen();
    if (input.seen === "founder-note") founderNoteSeen = true;
    return ok();
  }

  /* --- The shop: every action, answered here ---------------------- */
  if (route === "/api/v1/shop") {
    const slug = typeof input.slug === "string" ? input.slug : "";
    switch (input.action) {
      case "buy":
        return ok({ outcome: demoShopBuy(slug) });
      case "buy-bundle":
        return ok({ outcome: demoShopBuyBundle(String(input.bundle ?? "")) });
      case "wish":
        return ok({ wished: demoShopWish(slug, Boolean(input.wished)) });
      case "gift":
        return ok({ outcome: demoShopGift(slug) });
      case "wear":
        /* The same overlay Customize writes: the profile wears it too. */
        if (typeof input.kind === "string") {
          wornHere.set(input.kind, typeof input.slug === "string" ? input.slug : null);
        }
        return ok();
      case "wear-bundle": {
        const pieces = demoBundlePieces(String(input.bundle ?? ""));
        for (const [kind, piece] of pieces) wornHere.set(kind, piece);
        return { value: { ok: pieces.length > 0 } };
      }
      case "gifts-seen":
        demoGiftsSeen();
        return ok();
      default:
        return ok();
    }
  }
  if (route === "/api/v1/shop/apple") {
    /* Demo's "purchase": cosmetic-iap.ts never opens StoreKit in demo
       and sends "demo:<product id>" here instead, handed over on the
       spot. */
    const slugs = demoBuyWithMoney({
      slug: typeof input.slug === "string" ? input.slug : undefined,
      bundle: typeof input.bundle === "string" ? input.bundle : undefined,
    });
    if (!slugs) return { value: { ok: false, reason: "not-for-sale" } };
    return ok({ slugs });
  }
  if (route === "/api/v1/packs") {
    if (input.action === "buy") {
      const bought = demoBuyPack(String(input.series ?? ""));
      if (!bought) return ok({ packs: demoPacks(null).packs });
      return ok(bought);
    }
    if (input.action === "open") {
      const opened = demoOpenPack(String(input.packId ?? ""));
      if (opened) return { value: opened };
    }
    return ok({ packs: demoPacks(null).packs });
  }

  /* --- Writes: never sent ----------------------------------------- */
  /* The Dress view (showcase-grid.tsx): worn here, read back over the
     real profile by demoSaw. */
  if (route === "/api/v1/profile" && input.action === "showcase-dress-kind") {
    const id = String(input.entryId ?? "");
    dressHere.set(id, {
      ...(dressHere.get(id) ?? {}),
      [String(input.kind)]: typeof input.slug === "string" ? input.slug : null,
    });
    return ok();
  }
  if (route === "/api/v1/profile" && input.action === "showcase-dress-whole") {
    /* Written into every card's own dress, as the server does; the
       profile's equips are left alone. */
    const look: Record<string, string | null> = {};
    for (const kind of ["border", "pattern", "animation"]) {
      look[kind] = typeof input[kind] === "string" ? (input[kind] as string) : null;
    }
    for (const id of lastShowcase) dressHere.set(id, { ...look });
    return ok();
  }
  if (route === "/api/v1/profile" && input.action === "showcase-move") {
    const id = String(input.entryId ?? "");
    const order = showcaseOrder ?? lastShowcase;
    const from = order.indexOf(id);
    const to = from + (input.step === -1 ? -1 : 1);
    if (from >= 0 && to >= 0 && to < order.length) {
      const next = [...order];
      [next[from], next[to]] = [next[to], next[from]];
      showcaseOrder = next;
    }
    return ok();
  }
  if (route === "/api/v1/profile" && input.action === "showcase-add") {
    const cardId = String(input.cardId ?? "");
    const printingId = typeof input.printingId === "string" ? input.printingId : null;
    const seen = cardsSeen.get(`${cardId}:${printingId}`) ?? cardsSeen.get(cardId);
    const up = [
      ...realShelf,
      ...showcaseAdded.map((card) => ({
        id: card.id,
        key: `${card.cardId}:${card.printingId}`,
      })),
    ].filter((card) => !showcaseGone.has(card.id));
    if (up.some((card) => card.key === `${cardId}:${printingId}`)) {
      return { value: null, refuse: { status: 400, code: "duplicate" } };
    }
    if (up.length >= shelfLimit) {
      return { value: null, refuse: { status: 400, code: "full" } };
    }
    const id = `demo-shelf-${showcaseAdded.length + 1}`;
    showcaseAdded.push({
      id,
      cardId,
      printingId,
      name: seen?.cardName ?? "A card",
      number: seen?.cardNumber ?? "",
      imageUrl: seen?.imageUrl ?? null,
      position: 100 + showcaseAdded.length,
      frame: null,
      holo: null,
      note: null,
      dress: {},
    });
    return ok({ id });
  }
  if (route === "/api/v1/profile" && input.action === "showcase-remove") {
    showcaseGone.add(String(input.entryId ?? ""));
    return ok();
  }
  if (route === "/api/v1/customize" && typeof input.kind === "string") {
    wornHere.set(input.kind, typeof input.slug === "string" ? input.slug : null);
    return ok();
  }
  if (method === "DELETE" && parts[2] === "wants" && parts[3]) {
    droppedWants.add(parts[3]);
    return ok();
  }
  if (
    route === "/api/v1/offerings" &&
    input.action === "remove" &&
    typeof input.cardId === "string"
  ) {
    droppedOfferings.add(input.cardId);
    return ok();
  }

  if (route === "/api/v1/notifications") {
    demoMarkRead(Array.isArray(input.ids) ? (input.ids as string[]) : []);
    return ok();
  }

  if (route === "/api/v1/stores/check-in") return { value: demoCheckIn() };
  /* Nearby matches opened: everything is Earlier now (demo-world.ts). */
  if (route === "/api/v1/nearby/matches/seen") return { value: demoMarkMatchesSeen() };
  /* A message to Dragon's Lair (demo-store-chat.ts). */
  if (parts.length === 5 && parts[2] === "stores" && parts[4] === "messages" && demoIsChatStore(parts[3])) {
    return { value: demoSendStoreMessage(typeof input.body === "string" ? input.body : "") };
  }
  /* Your home store, in memory (2026-12-24). */
  if (route === "/api/v1/home-store") {
    demoSetHome(method !== "DELETE");
    return { value: { ok: true, home: method !== "DELETE" } };
  }
  /* Going to the OP-12 Prerelease, on and off (demo-events.ts). */
  if (parts[2] === "nights" && parts[3] && demoIsGoingEvent(parts[3]) && parts[4] === "going") {
    return { value: demoSetGoing(parts[3], method !== "DELETE") };
  }
  /* Two-way trade offers (demo-offers.ts). */
  if (route === "/api/v1/offers" && typeof input.threadId === "string") {
    /* The review's two piles carry each card's face (chat-pick.ts). */
    const faced = (cards: readonly PickedCard[]): DemoPicked[] =>
      cards.map((card) => ({
        line: lineOf(card),
        cardId: card.cardId,
        name: card.name,
        number: card.number,
        imageUrl: card.imageUrl,
      }));
    const picks = chatPick();
    return {
      value: demoCreateThreadOffer({
        threadId: input.threadId,
        give: faced(picks.give),
        get: faced(picks.get),
        note: (input.note as string | null) ?? null,
      }),
    };
  }
  if (route === "/api/v1/offers") {
    return {
      value: demoCreateOffer({
        binderId: String(input.binderId ?? ""),
        items: (input.items as { entryId: string; quantity: number }[]) ?? [],
        note: (input.note as string | null) ?? null,
        give: facedLines(input.give),
      }),
    };
  }
  if (parts.length === 5 && parts[2] === "offers" && parts[4] === "withdraw") {
    const offer = demoAnswerOffer(parts[3], { action: "withdraw" });
    return { value: offer ? { offer } : {} };
  }
  if (parts.length === 4 && parts[2] === "offers") {
    const offer = demoAnswerOffer(parts[3], input as { action: string });
    return { value: offer ? { offer } : {} };
  }
  /* CardFlare Support writes (demo-support.ts). */
  if (route === "/api/v1/support") {
    const reason = String(input.reason ?? "other");
    const queue = reason === "suggestion" ? "suggestions" : "support";
    demoWriteIn(queue, String(input.body ?? ""), reason);
    return ok({ threadId: `demo-support-you-${queue}`, queue });
  }
  if (parts[2] === "support" && parts[3] === "t" && parts[4] && demoIsSupportThread(parts[4])) {
    if (input.action === "reply") demoStaffReply(parts[4], String(input.body ?? ""));
    if (input.action === "resolve") demoResolve(parts[4], input.resolved === true);
    return ok();
  }
  if (parts.length === 4 && parts[2] === "support" && (parts[3] === "support" || parts[3] === "suggestions")) {
    demoWriteIn(parts[3], String(input.body ?? ""), null);
    return ok();
  }
  if (parts[2] === "rooms" && parts[3] && demoIsRoom(parts[3])) {
    if (parts.length === 4) return ok({ joined: true, resumed: true });
    /* An offer on somebody's Flare on the board: to their conversation. */
    if (parts[4] === "offers" && method === "POST" && typeof input.flareId === "string") {
      const found = demoRoomFlare(input.flareId);
      if (found) {
        const person = PEOPLE[found.who as keyof typeof PEOPLE];
        demoOfferCards({
          to: {
            playerId: person.playerId,
            displayName: person.displayName,
            avatarUrl: person.avatarUrl,
          },
          cards: [
            {
              cardId: found.flare.cardId,
              name: found.flare.cardName,
              number: found.flare.cardNumber,
              imageUrl: found.flare.imageUrl,
              quantity: Math.max(1, Number(input.quantity ?? 1) || 1),
            },
          ],
          note: typeof input.message === "string" && input.message.trim() ? input.message : null,
        });
      }
      return ok();
    }
    if (parts[4] === "flares" && method === "DELETE" && typeof input.flareId === "string") {
      demoTakeDown(parts[3], input.flareId);
      return ok({ flareIds: [input.flareId] });
    }
    return ok();
  }
  /* "I have these" on a Flare, anybody's: the offer goes to the poster's
     conversation as the server writes it, and they answer (demo-offers.ts). */
  if (parts[2] === "posts" && parts[3] && input.action === "offer-items") {
    const items = Array.isArray(input.items)
      ? (input.items as { flareId: string; quantity: number }[])
      : [];
    const post = postOf(parts[3]);
    const cards: DemoWantedCard[] = items.flatMap((item) => {
      const card = post?.cards.find((entry) => entry.flareId === item.flareId);
      return card
        ? [
            {
              cardId: card.cardId,
              name: card.cardName,
              number: card.cardNumber,
              imageUrl: card.imageUrl,
              quantity: Math.max(1, item.quantity || 1),
            },
          ]
        : [];
    });
    if (post?.author && cards.length > 0) {
      /* Cards of yours from the "+" ride on the same, one offer. */
      demoOfferCards({
        to: post.author,
        cards,
        note: String(input.message ?? "") || null,
        give: facedLines(input.give),
      });
    }
    return ok({ offered: items.length, refused: [] });
  }
  if (parts[2] === "posts" && parts[3] && demoIsPickup(parts[3])) {
    if (input.action === "like" || input.action === "unlike") {
      demoPickupLike(input.action === "like");
      return ok();
    }
    if (input.action === "comment") {
      const body = String(input.body ?? "");
      return ok({ comment: demoPickupComment(body, me, cleanMentions(body, input.mentions)) });
    }
    return ok();
  }

  if (parts[2] === "posts" && parts[3]) {
    const id = parts[3];
    switch (input.action) {
      case "like":
      case "unlike":
        demoLike(id, input.action === "like");
        return ok();
      case "comment":
        return ok({
          comment: demoComment(
            id,
            String(input.body ?? ""),
            me,
            cleanMentions(String(input.body ?? ""), input.mentions),
          ),
        });
      case "offer-items": {
        const items = Array.isArray(input.items) ? input.items : [];
        return ok({ offered: items.length, refused: [] });
      }
      case "take-down":
        return ok({ flareIds: [] });
      case "restore":
        return ok({ restored: 0 });
      default:
        return ok();
    }
  }

  if (route === "/api/v1/local/threads") {
    return ok({ threadId: demoOpenThread(input.playerId as string | undefined) });
  }
  if (route.startsWith("/api/v1/local/threads/")) {
    const id = parts[4];
    if (parts[5] === "trade") {
      if (parts[6] === "binders") {
        const answer = input.answer as { action?: string } | undefined;
        demoAnswerBinders(id, String(answer?.action ?? "ok"));
        return ok();
      }
      if (method === "PATCH") {
        demoAnswerTrade(id, input.answer === "no" ? "no" : "yes");
        return ok();
      }
      const trade = demoProposeTrade(
        id,
        Number(input.quantity ?? 1) || 1,
        Boolean(input.got),
      );
      /* One tap and it is done (2026-12-03), as the server does it: the
         binders move (trade-binders.ts) and your receipt posts at once. */
      const swap = typeof input.offerId === "string" ? demoOffer(input.offerId) : null;
      if (swap) {
        const named = (
          cards: {
            name: string;
            quantity: number;
            cardId: string;
            number: string;
            imageUrl: string | null;
          }[],
        ) =>
          cards.map((card) => ({
            name: card.name,
            quantity: card.quantity,
            cardId: card.cardId,
            number: card.number,
            imageUrl: card.imageUrl,
          }));
        demoConfirmSwap(id, named(swap.youGive), named(swap.youGet), true);
      } else {
        const card = [{ name: trade.cardName, quantity: trade.quantity }];
        demoConfirmSwap(id, trade.got ? [] : card, trade.got ? card : [], true);
      }
      return ok({ trade: { ...trade, status: "confirmed", awaitingYou: false } });
    }
    /* "Send to chat" from the "+" (chat-pick.ts holds the faces). */
    if (parts[5] === "cards") {
      const tray = chatPick().tray;
      demoSend(
        id,
        sharedCardsBody(
          tray.map((card) => card.name),
          (input.note as string | null) ?? null,
        ),
        tray.map((card) => ({
          cardId: card.cardId,
          name: card.name,
          number: card.number,
          imageUrl: card.imageUrl,
        })),
      );
      demoReactToShare(
        id,
        tray.map((card) => card.name),
      );
      return ok({ threadId: id });
    }
    const said = String(input.body ?? "");
    demoSend(id, said, [], null, cleanMentions(said, input.mentions));
    return ok();
  }

  if (parts[0] === "api" && parts[1] === "players" && parts[2] && parts.length === 3) {
    return { value: { follow: demoFollow(parts[2], input.action !== "unfollow") } };
  }

  if (route === "/api/v1/flares/publish") {
    const items = Array.isArray(input.items)
      ? (input.items as { cardId: string; printingId?: string | null; quantity: number }[])
      : [];
    const cards: FeedCard[] = items.map((item, index) => {
      const seen =
        (item.printingId ? cardsSeen.get(`${item.cardId}:${item.printingId}`) : null) ??
        cardsSeen.get(item.cardId);
      return {
        cardId: item.cardId,
        cardName: seen?.cardName ?? "Card",
        cardNumber: seen?.cardNumber ?? "",
        imageUrl: seen?.imageUrl ?? null,
        printingId: item.printingId ?? seen?.printingId ?? null,
        printingLabel: seen?.printingLabel ?? null,
        match: null,
        flareId: `demo-f-mine-${Date.now()}-${index}`,
        state: "open",
        youOffered: false,
        quantity: item.quantity,
        remaining: item.quantity,
        huntRequestId: null,
      };
    });
    const asked = input.hunt as { id?: string; name?: string } | null | undefined;
    const huntName = asked?.name ?? (asked?.id ? huntsSeen.get(asked.id) : undefined);
    const hunt =
      input.intent !== "showcase" && huntName
        ? { id: asked?.id ?? `demo-hunt-mine-${Date.now()}`, name: huntName }
        : null;
    const postId = demoPublish(
      me,
      cards,
      input.intent === "showcase" ? "showcase" : "want",
      hunt,
      typeof input.caption === "string" ? input.caption : null,
      {
        acceptsTrade: input.acceptsTrade !== false,
        acceptsCash: input.acceptsCash === true,
      },
    );
    return ok({
      postId,
      total: cards.length,
      posted: cards.length,
      alreadyUp: 0,
      failed: 0,
      postedCardIds: cards.map((c) => c.cardId),
      huntId: hunt?.id ?? null,
      atCap: false,
    });
  }

  /* An offer on somebody's hunt: to their conversation, as one message. */
  if (parts[2] === "hunts" && parts[3] && input.action === "offer") {
    const lines = Array.isArray(input.lines)
      ? (input.lines as { requestId: string; quantity: number }[])
      : [];
    const hunt = huntOf(parts[3]);
    const cards: DemoWantedCard[] = lines.flatMap((line) => {
      const card = hunt?.cards.find((entry) => entry.requestId === line.requestId);
      return card
        ? [
            {
              cardId: card.cardId,
              name: card.cardName,
              number: card.cardNumber,
              imageUrl: card.imageUrl,
              quantity: Math.max(1, line.quantity || 1),
            },
          ]
        : [];
    });
    if (hunt && cards.length > 0) {
      const sent = demoOfferCards({
        to: { playerId: hunt.playerId, displayName: hunt.ownerName, avatarUrl: hunt.avatarUrl },
        cards,
        note: String(input.message ?? "") || null,
        give: facedLines(input.give),
      });
      return ok({ offered: 0, messaged: cards.length, threadId: sent.threadId, refused: [] });
    }
    return ok({ offered: 0, messaged: 0, threadId: null, refused: [] });
  }

  /* Any other write: done, as far as the screen can tell. */
  return ok();
}

/* ------------------------------------------------------------------ */
/* Who was seen: real players, posts and hunts met in demo mode         */
/* ------------------------------------------------------------------ */

interface SeenPost {
  author: DemoContact | null;
  cards: { flareId: string; cardId: string; cardName: string; cardNumber: string; imageUrl: string | null }[];
}

interface SeenHunt {
  playerId: string;
  ownerName: string;
  avatarUrl: string | null;
  cards: { requestId: string; cardId: string; cardName: string; cardNumber: string; imageUrl: string | null }[];
}

const seenPosts = new Map<string, SeenPost>();
const seenHunts = new Map<string, SeenHunt>();

/** Notes the players, posts and hunts a real read showed. */
function rememberWhoISaw(route: string, body: Record<string, unknown>): void {
  const page = /^\/api\/v1\/cards\/[^/]+\/page$/.test(route)
    ? (body.page as {
        holders?: { player: DemoContact }[];
        hunters?: { player: DemoContact }[];
      } | undefined)
    : undefined;
  for (const row of [...(page?.holders ?? []), ...(page?.hunters ?? [])]) {
    demoRememberPlayer(row.player);
  }
  const postMatch = /^\/api\/v1\/posts\/([^/]+)$/.exec(route);
  if (postMatch && body.post && typeof body.post === "object") {
    const post = body.post as {
      author?: { playerId: string | null; displayName: string; avatarUrl: string | null };
      cards?: SeenPost["cards"];
    };
    const author = post.author?.playerId
      ? {
          playerId: post.author.playerId,
          displayName: post.author.displayName,
          avatarUrl: post.author.avatarUrl,
        }
      : null;
    demoRememberPlayer(author);
    seenPosts.set(postMatch[1], { author, cards: post.cards ?? [] });
  }
  const huntMatch = /^\/api\/v1\/hunts\/([^/]+)$/.exec(route);
  if (huntMatch && body.hunt && typeof body.hunt === "object") {
    const hunt = body.hunt as {
      playerId: string;
      ownerName: string;
      owner?: { avatarUrl: string | null };
      cards?: SeenHunt["cards"];
    };
    seenHunts.set(huntMatch[1], {
      playerId: hunt.playerId,
      ownerName: hunt.ownerName,
      avatarUrl: hunt.owner?.avatarUrl ?? null,
      cards: hunt.cards ?? [],
    });
    demoRememberPlayer({
      playerId: hunt.playerId,
      displayName: hunt.ownerName,
      avatarUrl: hunt.owner?.avatarUrl ?? null,
    });
  }
}

/** A post's author and cards: a demo post, the pickup, or one seen. */
function postOf(postId: string): SeenPost | null {
  const detail = demoIsPickup(postId) ? demoPickupPost() : demoPost(postId);
  if (detail) {
    return {
      author: detail.author.playerId
        ? {
            playerId: detail.author.playerId,
            displayName: detail.author.displayName,
            avatarUrl: detail.author.avatarUrl,
          }
        : null,
      cards: detail.cards.map((card) => ({
        flareId: card.flareId,
        cardId: card.cardId,
        cardName: card.cardName,
        cardNumber: card.cardNumber,
        imageUrl: card.imageUrl,
      })),
    };
  }
  return seenPosts.get(postId) ?? null;
}

/** A hunt's owner and cards: a demo hunt or one seen. */
function huntOf(huntId: string): SeenHunt | null {
  const demo = demoHunt(huntId);
  if (demo) {
    return {
      playerId: demo.playerId,
      ownerName: demo.ownerName,
      avatarUrl: demo.owner?.avatarUrl ?? null,
      cards: (demo.cards ?? []).map((card) => ({
        requestId: card.requestId ?? "",
        cardId: card.cardId,
        cardName: card.cardName,
        cardNumber: card.cardNumber,
        imageUrl: card.imageUrl,
      })),
    };
  }
  return seenHunts.get(huntId) ?? null;
}

/** Lines sent from an offer sheet's "+", with the faces the sheet noted. */
function facedLines(raw: unknown): DemoPicked[] {
  const lines = Array.isArray(raw) ? (raw as { entryId?: string; quantity: number }[]) : [];
  return lines.flatMap((line) => {
    const face = line.entryId ? faceOf(line.entryId) : null;
    if (!face || !line.entryId) return [];
    return [
      {
        line: { entryId: line.entryId, quantity: line.quantity },
        cardId: face.cardId,
        name: face.name,
        number: face.number,
        imageUrl: face.imageUrl,
      },
    ];
  });
}
