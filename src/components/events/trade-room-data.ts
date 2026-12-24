import type { ZoomCard } from "@/components/cards/card-image-zoom";
import type { CosmeticArtFileRef } from "@/components/players/cosmetic-art";
import { variantTag } from "@/lib/cards/card-mentions";
import type { NightMatches } from "@/lib/events/night-matches";
import type { Participant } from "@/lib/events/participants";
import type { ListEntry } from "@/lib/lists/repository";
import { acceptsLabel } from "@/lib/lists/schema";
import { pledgeTally, type MatchKind, type Offer } from "@/lib/matching/schema";

/**
 * The live trade room's data (2026-12-24, the redesign): the people,
 * their cards and what crosses with you, worked out once on the server
 * from what the room page already read. Nothing here queries anything.
 * The app works the same things out in mobile/src/screens/room.tsx; the
 * pieces that draw them are trade-room-parts.tsx (client) and
 * room-topper.tsx (server).
 */

/** How many tiles the Cards view draws before "Show N more". */
export const GRID_PAGE = 60;

/** Players or Cards, remembered on this device (the app's key too). */
export const ROOM_VIEW_KEY = "cf_room_view";

/** The Manage panel's id; the offers line links to it. */
export const YOUR_FLARES_ID = "your-flares";

/** Asks the room's composer door to open (RoomComposerDoor listens). */
export const OPEN_COMPOSER_EVENT = "cardflare:open-room-composer";

export type RoomMode = "all" | "matches";
export type RoomView = "players" | "cards";

export interface RoomPerson {
  sessionId: string;
  playerId: string | null;
  name: string;
  avatarUrl: string | null;
  frame: string | null;
  ring: string | null;
  aura: string | null;
  ringArt: CosmeticArtFileRef | null;
  auraArt: CosmeticArtFileRef | null;
  open: boolean;
}

/** One of somebody else's cards, ready to draw and to open. */
export interface RoomTile {
  id: string;
  sessionId: string;
  intent: "want" | "showcase";
  cardName: string;
  cardNumber: string;
  quantity: number;
  /** The variant in the corner ("SP", "SEC"), or null. */
  badge: string | null;
  /** Crosses with you: you hold what they want, or they offer what you want. */
  match: boolean;
  /** One of their wants your binder or collection holds. */
  held: boolean;
  /** Every copy found or spoken for: drawn grey. */
  dim: boolean;
  /** The open card, with the existing offer inside. */
  zoom: ZoomCard;
}

export type RoomMatches = Pick<NightMatches, "mutual" | "theyWant" | "theyHave">;

/** The corner badge: the printing's variant, or SEC for a secret rare. */
export function printingBadge(label: string | null | undefined): string | null {
  return variantTag(label ?? null) ?? (/secret/i.test(label ?? "") ? "SEC" : null);
}

/** People you could trade with: mutual first, each player counted once. */
export function roomMatchCount(matches: RoomMatches): number {
  const mutual = new Set(matches.mutual.map((m) => m.player.playerId));
  return (
    matches.mutual.length +
    matches.theyWant.filter((m) => !mutual.has(m.player.playerId)).length +
    matches.theyHave.filter((m) => !mutual.has(m.player.playerId)).length
  );
}

/**
 * Everybody else, in the order that helps: people who match you, then
 * people open to trades, then whoever has the most up. People here with
 * nothing posted come last, and only on the All board.
 */
export function orderPeople({
  posted,
  present,
  people,
  perPlayer,
  flareCounts,
  youId,
  allGames,
}: {
  /** Sessions with a Flare on the board, in board order. */
  posted: string[];
  /** Sessions seen in the room just now. */
  present: string[];
  people: Map<string, RoomPerson>;
  perPlayer: Record<string, number>;
  flareCounts: Map<string, number>;
  youId: string;
  allGames: boolean;
}): string[] {
  const weight = (id: string) => {
    const person = people.get(id);
    const matches = person?.playerId ? (perPlayer[person.playerId] ?? 0) : 0;
    return matches * 1000 + (person?.open ? 100 : 0) + (flareCounts.get(id) ?? 0);
  };
  /* Stable: ties keep the order they came in. */
  const ranked = (ids: string[]) =>
    ids
      .map((id, index) => ({ id, index, weight: weight(id) }))
      .sort((a, b) => b.weight - a.weight || a.index - b.index)
      .map((entry) => entry.id);
  const postedSet = new Set(posted);
  return [
    ...ranked(posted.filter((id) => id !== youId)),
    ...(allGames
      ? ranked(present.filter((id) => id !== youId && !postedSet.has(id)))
      : []),
  ];
}

export function personFor(participant: Participant): RoomPerson {
  return {
    sessionId: participant.playerSessionId,
    playerId: participant.playerId,
    name: participant.displayName || "A player",
    avatarUrl: participant.avatarUrl,
    frame: participant.frame,
    ring: participant.ring,
    aura: participant.aura,
    ringArt: participant.ringArt,
    auraArt: participant.auraArt,
    open: participant.openToTrades,
  };
}

/**
 * The live room from what the page already holds: the people, their
 * cards as tiles, who to draw first, and your own Flares.
 */
export function buildLiveRoom({
  flares,
  allFlares,
  participants,
  youId,
  code,
  early,
  matches,
  boardMatches,
  offers,
  heldCounts,
  allGames,
}: {
  /** The board, already narrowed to the chosen game. */
  flares: ListEntry[];
  /** Every Flare in the room: your own are managed whatever the chip. */
  allFlares: ListEntry[];
  participants: Participant[];
  youId: string;
  code: string;
  early: boolean;
  matches: NightMatches;
  /** How well your binder answers each Flare, keyed by entry id. */
  boardMatches: Map<string, MatchKind>;
  offers: Map<string, Offer[]>;
  heldCounts: Map<string, number>;
  allGames: boolean;
}) {
  const people = new Map<string, RoomPerson>(
    participants.map((participant) => [
      participant.playerSessionId,
      personFor(participant),
    ]),
  );

  const posted: string[] = [];
  const flareCounts = new Map<string, number>();
  for (const entry of flares) {
    if (!flareCounts.has(entry.playerSessionId)) posted.push(entry.playerSessionId);
    flareCounts.set(
      entry.playerSessionId,
      (flareCounts.get(entry.playerSessionId) ?? 0) + 1,
    );
    /* A Flare from a seat the participant list does not carry still has
       a name on it. */
    if (!people.has(entry.playerSessionId)) {
      people.set(entry.playerSessionId, {
        sessionId: entry.playerSessionId,
        playerId: null,
        name: entry.displayName ?? "A player",
        avatarUrl: null,
        frame: null,
        ring: null,
        aura: null,
        ringArt: null,
        auraArt: null,
        open: false,
      });
    }
  }

  /* Your own, newest first: what you just posted leads. All of them,
     whichever game chip is picked, so an offer on one is never hidden
     behind a filter. */
  const own = allFlares
    .filter((entry) => entry.playerSessionId === youId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  /* A card is a match when you hold what they want, or they offer what
     you want (your Flares here, or the matcher's They have). */
  const yourWants = new Set(
    own.filter((entry) => entry.intent !== "showcase").map((entry) => entry.cardId),
  );
  for (const entry of matches.theyHave) {
    for (const { card } of entry.cards) yourWants.add(card.cardId);
  }

  const tiles: RoomTile[] = flares
    .filter((entry) => entry.playerSessionId !== youId)
    .map((entry) => {
      const showcase = entry.intent === "showcase";
      const entryOffers = offers.get(entry.id) ?? [];
      const { remaining } = pledgeTally(entryOffers, entry.quantity);
      const binderMatch = showcase ? null : (boardMatches.get(entry.id) ?? null);
      const ownOffer = entryOffers.find((offer) => offer.responderSessionId === youId);
      return {
        id: entry.id,
        sessionId: entry.playerSessionId,
        intent: showcase ? "showcase" : "want",
        cardName: entry.cardName,
        cardNumber: entry.cardNumber,
        quantity: entry.quantity,
        badge: printingBadge(entry.printingLabel),
        match: showcase ? yourWants.has(entry.cardId) : binderMatch !== null,
        held: binderMatch !== null,
        dim:
          entry.foundQuantity >= entry.quantity ||
          (entryOffers.length > 0 && remaining === 0),
        zoom: {
          imageUrl: entry.imageUrl,
          exactName: entry.cardName,
          cardNumber: entry.cardNumber,
          anyPrinting: !entry.printingId,
          caption: entry.printingLabel ?? "Any printing",
          note: entry.note,
          lookingFor: entry.quantity,
          direction: entry.intent,
          stillNeeds: entryOffers.length > 0 ? remaining : null,
          terms: acceptsLabel(entry),
          pledges: entryOffers.map((offer) => ({
            name: offer.displayName ?? "A player",
            quantity: offer.quantity,
          })),
          youHave: binderMatch
            ? { kind: binderMatch, count: heldCounts.get(entry.cardId) ?? 0 }
            : null,
          /* The existing offer, for somebody else's want only: a card on
             offer is answered at the table, not with a hand. */
          offer: showcase
            ? null
            : {
                code,
                flareId: entry.id,
                early,
                quantity: entry.quantity,
                own: ownOffer
                  ? { quantity: ownOffer.quantity, message: ownOffer.message }
                  : null,
              },
        },
      } satisfies RoomTile;
    });

  const present = participants
    .filter((participant) => participant.present)
    .map((participant) => participant.playerSessionId);

  const order = orderPeople({
    posted,
    present,
    people,
    perPlayer: matches.perPlayer,
    flareCounts,
    youId,
    allGames,
  });

  /* Everyone mentioned anywhere below, once: section heads and the
     owners under grid tiles. */
  const shown = new Set([...order, ...tiles.map((tile) => tile.sessionId)]);

  return {
    people: [...shown].flatMap((id) => {
      const person = people.get(id);
      return person ? [person] : [];
    }),
    order,
    tiles,
    own,
    presentCount: present.length,
    faces: present
      .filter((id) => id !== youId)
      .flatMap((id) => {
        const person = people.get(id);
        return person
          ? [{ id: person.sessionId, name: person.name, avatarUrl: person.avatarUrl }]
          : [];
      }),
    matchCount: roomMatchCount(matches),
  };
}
