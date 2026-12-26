/**
 * NEARBY MATCHES, the pure half: merging both directions per person,
 * the kind, what counts as New, the order, and the first line a row
 * opens the conversation with. Free of server-only imports so the
 * website's client islands and the unit tests use it directly; the
 * reads are in ./matches.ts.
 *
 * The order (agreed with the founder, 2026-12-26): New before Earlier;
 * within each, two-way trades (mutual), then people who have a card you
 * want (have), then people who want one of yours (want); then closest;
 * then the most recently matched.
 */

import { mentionLabel, type CardMention } from "@/lib/cards/card-mentions";
import type { CosmeticArtFile } from "@/lib/players/art-files";

import { matchDraft, type MatchKind } from "./shared";

/** A card on a match row. */
export interface NearbyMatchCard {
  cardId: string;
  printingId: string | null;
  cardName: string;
  cardNumber: string;
  /** The catalogue's printing label ("OP09 · SEC · Alt art"); feeds mentionLabel. */
  printingLabel: string | null;
  imageUrl: string | null;
}

/** The same shape as NearbyMatch["wanter"]. */
export interface MatchFace {
  playerId: string;
  displayName: string;
  avatarUrl: string | null;
  frame: string | null;
  ring: string | null;
  aura: string | null;
  ringArt: CosmeticArtFile | null;
  auraArt: CosmeticArtFile | null;
}

/** One person near you who matches you, either or both ways (the API's shape). */
export interface MatchPerson {
  player: MatchFace;
  miles: number;
  kind: MatchKind;
  isNew: boolean;
  has: NearbyMatchCard[];
  wants: NearbyMatchCard[];
  note: string | null;
  threadId: string | null;
}

export interface NearbyMatchesPage {
  people: MatchPerson[];
  newCount: number;
  total: number;
  faces: {
    playerId: string;
    displayName: string;
    avatarUrl: string | null;
    frame: string | null;
  }[];
}

/** A card with when its pairing became true. */
export interface DatedCard extends NearbyMatchCard {
  matchedAt: string;
}

/** One pairing, from either side, before it is merged into a person. */
export interface Pairing {
  player: MatchFace;
  miles: number;
  card: DatedCard;
  /** Their words on a want (the want side only). */
  note?: string | null;
}

/** A person as the server keeps them: the API's shape plus the times. */
export interface RankedPerson extends MatchPerson {
  has: DatedCard[];
  wants: DatedCard[];
  /** The newest of their pairings. */
  matchedAt: string;
}

/** Until the seen column exists, and for somebody who never opened it. */
export const NEW_WINDOW_MS = 24 * 60 * 60 * 1000;

/**
 * Where New starts: the last time the player opened Nearby matches, or
 * the last 24 hours when that is not known (the column not there yet,
 * or never opened).
 */
export function newSinceFrom(seenAt: string | null | undefined, now: Date): string {
  if (seenAt && !Number.isNaN(Date.parse(seenAt)))
    return new Date(seenAt).toISOString();
  return new Date(now.getTime() - NEW_WINDOW_MS).toISOString();
}

export function kindOf(has: readonly unknown[], wants: readonly unknown[]): MatchKind {
  if (has.length > 0 && wants.length > 0) return "mutual";
  return has.length > 0 ? "have" : "want";
}

export const KIND_ORDER: Record<MatchKind, number> = { mutual: 0, have: 1, want: 2 };

/** New, then mutual / have / want, then closest, then most recent. */
export function comparePeople(a: RankedPerson, b: RankedPerson): number {
  return (
    Number(b.isNew) - Number(a.isNew) ||
    KIND_ORDER[a.kind] - KIND_ORDER[b.kind] ||
    a.miles - b.miles ||
    b.matchedAt.localeCompare(a.matchedAt) ||
    a.player.playerId.localeCompare(b.player.playerId)
  );
}

const newestFirst = (a: DatedCard, b: DatedCard) =>
  b.matchedAt.localeCompare(a.matchedAt);

/**
 * Both directions merged, one row per person, ranked. `wants` are the
 * cards of yours they want (matching.ts), `has` the cards they show
 * that you want (have-near-you.ts). A card twice on one side is kept
 * once, at its newer pairing.
 */
export function mergeMatches(input: {
  wants: readonly Pairing[];
  has: readonly Pairing[];
  since: string;
  threads?: ReadonlyMap<string, string>;
}): RankedPerson[] {
  const people = new Map<
    string,
    {
      player: MatchFace;
      miles: number;
      has: Map<string, DatedCard>;
      wants: Map<string, DatedCard>;
      notes: { note: string; at: string }[];
    }
  >();
  const entry = (pairing: Pairing) => {
    const id = pairing.player.playerId;
    const known = people.get(id);
    if (known) {
      known.miles = Math.min(known.miles, pairing.miles);
      /* The want side carries the cosmetics; prefer whichever has them. */
      if (!known.player.ring && pairing.player.ring) known.player = pairing.player;
      return known;
    }
    const made = {
      player: pairing.player,
      miles: pairing.miles,
      has: new Map<string, DatedCard>(),
      wants: new Map<string, DatedCard>(),
      notes: [] as { note: string; at: string }[],
    };
    people.set(id, made);
    return made;
  };
  const keep = (cards: Map<string, DatedCard>, card: DatedCard) => {
    const known = cards.get(card.cardId);
    if (!known || card.matchedAt > known.matchedAt) cards.set(card.cardId, card);
  };

  for (const pairing of input.wants) {
    const person = entry(pairing);
    keep(person.wants, pairing.card);
    const note = pairing.note?.trim();
    if (note) person.notes.push({ note, at: pairing.card.matchedAt });
  }
  for (const pairing of input.has) keep(entry(pairing).has, pairing.card);

  const ranked: RankedPerson[] = [...people.values()].map((person) => {
    const has = [...person.has.values()].sort(newestFirst);
    const wants = [...person.wants.values()].sort(newestFirst);
    const matchedAt = [...has, ...wants].reduce(
      (latest, card) => (card.matchedAt > latest ? card.matchedAt : latest),
      "",
    );
    const note =
      [...person.notes].sort((a, b) => b.at.localeCompare(a.at))[0]?.note ?? null;
    return {
      player: person.player,
      miles: person.miles,
      kind: kindOf(has, wants),
      isNew: matchedAt > input.since,
      has,
      wants,
      note,
      threadId: input.threads?.get(person.player.playerId) ?? null,
      matchedAt,
    };
  });
  return ranked.sort(comparePeople);
}

/** Up to three faces for the Nearby row, in the list's order (new first). */
export function facesOf(
  people: readonly MatchPerson[],
  count = 3,
): NearbyMatchesPage["faces"] {
  return people.slice(0, count).map(({ player }) => ({
    playerId: player.playerId,
    displayName: player.displayName,
    avatarUrl: player.avatarUrl,
    frame: player.frame,
  }));
}

const plainCard = (card: DatedCard): NearbyMatchCard => ({
  cardId: card.cardId,
  printingId: card.printingId,
  cardName: card.cardName,
  cardNumber: card.cardNumber,
  printingLabel: card.printingLabel,
  imageUrl: card.imageUrl,
});

/** The API's page: the times left on the server; `summary` sends no people. */
export function matchesPage(
  people: readonly RankedPerson[],
  summary = false,
): NearbyMatchesPage {
  return {
    people: summary
      ? []
      : people.map((person) => ({
          player: person.player,
          miles: person.miles,
          kind: person.kind,
          isNew: person.isNew,
          has: person.has.map(plainCard),
          wants: person.wants.map(plainCard),
          note: person.note,
          threadId: person.threadId,
        })),
    newCount: people.filter((person) => person.isNew).length,
    total: people.length,
    faces: facesOf(people),
  };
}

/** Up to two cards on the row's right: one from each side for a mutual. */
export function rowCards(person: Pick<MatchPerson, "has" | "wants">): {
  cards: NearbyMatchCard[];
  more: number;
} {
  const all = [...person.has, ...person.wants];
  const cards =
    person.has.length > 0 && person.wants.length > 0
      ? [person.has[0], person.wants[0]]
      : all.slice(0, 2);
  return { cards, more: all.length - cards.length };
}

/** "Maya" from "Maya Chen": what the draft says hello to. */
function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] || name;
}

/**
 * The conversation's first line, the cards as @ mentions, and the
 * mentions that ride with it (card-mentions.ts). Nothing is sent until
 * the player sends it.
 */
export function draftForMatch(person: Pick<MatchPerson, "player" | "has" | "wants">): {
  text: string;
  mentions: CardMention[];
} {
  const mentions: CardMention[] = [];
  const label = (card: NearbyMatchCard | undefined) => {
    if (!card) return null;
    const text = mentionLabel(card.cardName, card.printingLabel);
    mentions.push({ label: text, cardId: card.cardId, printingId: card.printingId });
    return text;
  };
  const hasLabel = label(person.has[0]);
  const wantsLabel = label(person.wants[0]);
  return {
    text: matchDraft(firstName(person.player.displayName), hasLabel, wantsLabel),
    mentions,
  };
}
