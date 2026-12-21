import "server-only";

import { readNightBinder } from "@/lib/events/night-binders";
import { binderOwner, readBinder } from "@/lib/binder/binder";
import { sendCardsMessage } from "@/lib/local/threads";
import { isObjectionable } from "@/lib/moderation/objectionable";
import { avatarSrc } from "@/lib/players/profile-image";
import { blockedBetween } from "@/lib/players/safety";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase/admin";
import { everyRowIn } from "@/lib/supabase/every-row";
import { listBinders } from "@/lib/binder/binder";
import { conversationIdFor, pairThreadId } from "@/lib/local/pairs";
import { haveItBody } from "@/lib/local/offer-message";
import {
  catalogueKey,
  checkGive,
  cleanGet,
  isCatalogueLine,
  lineKey,
  type OfferLine,
} from "@/lib/trades/offer-lines";
import {
  offerLine,
  OFFER_MAX_CARDS,
  sidedOfferLine,
} from "@/lib/trades/trade-offer-copy";

/**
 * Two-way trade offers (2026-12-02). The founder: "attach one of my
 * binders to that offer so they can select things, then choose things
 * they want and send an offer back", and any binder may be attached, a
 * PC binder included.
 *
 * The proposer picks cards from a binder of the receiver's they can see
 * (up for trade, or brought to a night they are going to), attaches any
 * binders of their own, and sends. The receiver picks back from those
 * binders. Whoever's turn it is may change either list, accept, or
 * decline. Every step is also a line in the pair's conversation, so the
 * chat tells the story and the push that a message rings goes out.
 *
 * An attached binder is read through the offer alone, by the other side
 * of it, while it is open. Nothing here changes a binder's privacy.
 *
 * The table may not exist yet (migration 20261202090000): every read
 * treats 42P01 as "no offers", so chats keep working before the SQL.
 */

export type OfferStatus = "open" | "countered" | "agreed" | "declined";

export type { OfferLine } from "@/lib/trades/offer-lines";

interface OfferRow {
  id: string;
  created_at: string;
  updated_at: string;
  thread_id: string;
  proposer_id: string;
  receiver_id: string;
  turn_player_id: string;
  status: OfferStatus;
  proposer_gets: OfferLine[];
  receiver_gets: OfferLine[];
  proposer_binder_ids: string[];
  receiver_binder_ids: string[];
  note: string | null;
  round: number;
  /** The trade confirming it wrote. Absent before that column exists. */
  trade_id?: string | null;
}

/** One card in an offer or a binder an offer can draw from. */
export interface OfferCard {
  /**
   * The binder entry; on a catalogue card asked for, its key
   * (`catalogue:<card>:<printing|any>`), which is never a binder entry.
   */
  entryId: string;
  /** The binder it sits in; "" on a catalogue card. */
  binderId: string;
  /** The art: the entry's printing, or the one asked for; null for any. */
  printingId: string | null;
  /** True on a card asked for from the catalogue, not from a binder. */
  catalogue: boolean;
  cardId: string;
  name: string;
  number: string;
  imageUrl: string | null;
  /** In the binder. */
  available: number;
  /** In this offer; 0 when only on offer. */
  quantity: number;
}

export interface OfferBinder {
  id: string;
  name: string;
  cover: string;
  cards: OfferCard[];
}

/** The offer as one side sees it. */
export interface OfferView {
  id: string;
  threadId: string;
  status: OfferStatus;
  yourTurn: boolean;
  round: number;
  note: string | null;
  updatedAt: string;
  /** An agreed offer already confirmed as a trade. */
  traded?: boolean;
  /** Who took it back, when it ended that way. Its status is "declined". */
  withdrawnBy?: "you" | "them";
  them: { playerId: string; displayName: string; avatarUrl: string | null };
  /** What you get, from their binders. */
  youGet: OfferCard[];
  /** What you give, from your binders. */
  youGive: OfferCard[];
  /** The binders you may take from (theirs) and give from (yours). */
  theirBinders: OfferBinder[];
  yourBinders: OfferBinder[];
}

/**
 * Who withdrew a finished offer, or null when it was declined.
 *
 * Withdrawing writes the status declining does, so a build from before
 * it existed still reads the offer as over. What tells them apart is
 * whose turn it was left on. The turn starts with the receiver at round
 * one and changes hands every round, so the round alone says whose move
 * it was; a decline leaves it there, and withdrawing hands it to whoever
 * took the offer back.
 */
export function withdrawnBy(row: {
  status: OfferStatus;
  round: number;
  turn_player_id: string;
  proposer_id: string;
  receiver_id: string;
}): string | null {
  if (row.status !== "declined") return null;
  const moving = row.round % 2 === 1 ? row.receiver_id : row.proposer_id;
  return row.turn_player_id === moving ? null : row.turn_player_id;
}

const missing = (error: { code?: string } | null) => error?.code === "42P01";

async function loadRow(offerId: string): Promise<OfferRow | null> {
  const { data, error } = await getSupabaseAdmin()
    .from("trade_offers")
    .select("*")
    .eq("id", offerId)
    .maybeSingle();
  if (error) {
    if (!missing(error)) console.error("Could not read the offer", error);
    return null;
  }
  return (data as OfferRow | null) ?? null;
}

/**
 * Every card in these binders, with art, as an offer draws them. Read in
 * full: a dozen binders of 200 cards each is past the 1000 rows one
 * request returns, and a card cut off reads as one that left the binder.
 */
async function bindersWithCards(binderIds: string[]): Promise<OfferBinder[]> {
  if (binderIds.length === 0) return [];
  const admin = getSupabaseAdmin();
  const [{ data: binders }, { data: entries }] = await Promise.all([
    admin.from("binders").select("id, name, cover").in("id", binderIds),
    everyRowIn(binderIds, (slice) =>
      admin
        .from("binder_cards")
        .select("id, binder_id, card_id, printing_id, quantity, position, created_at")
        .in("binder_id", slice),
    ),
  ]);
  const cardIds = [...new Set(entries.map((row) => row.card_id))];
  const printingIds = [
    ...new Set(entries.flatMap((row) => (row.printing_id ? [row.printing_id] : []))),
  ];
  const [{ data: cards }, { data: printed }, { data: anyArt }] = await Promise.all([
    everyRowIn(cardIds, (slice) =>
      admin
        .from("cards")
        .select("id, exact_name, canonical_card_number")
        .in("id", slice),
    ),
    everyRowIn(printingIds, (slice) =>
      admin.from("card_printings").select("id, image_url").in("id", slice),
    ),
    everyRowIn(cardIds, (slice) =>
      admin
        .from("card_printings")
        .select("card_id, image_url")
        .in("card_id", slice)
        .not("image_url", "is", null),
    ),
  ]);
  const cardOf = new Map(cards.map((card) => [card.id, card]));
  const artOfPrinting = new Map(printed.map((row) => [row.id, row.image_url]));
  const artOfCard = new Map<string, string>();
  for (const row of anyArt) {
    if (row.image_url && !artOfCard.has(row.card_id))
      artOfCard.set(row.card_id, row.image_url);
  }
  return binderIds.flatMap((binderId) => {
    const binder = (binders ?? []).find((row) => row.id === binderId);
    if (!binder) return [];
    const inBinder = entries
      .filter((row) => row.binder_id === binderId)
      .sort(
        (a, b) =>
          (a.position ?? Number.MAX_SAFE_INTEGER) -
            (b.position ?? Number.MAX_SAFE_INTEGER) ||
          a.created_at.localeCompare(b.created_at),
      );
    return [
      {
        id: binder.id,
        name: binder.name,
        cover: binder.cover,
        cards: inBinder.flatMap((row): OfferCard[] => {
          const card = cardOf.get(row.card_id);
          if (!card) return [];
          return [
            {
              entryId: row.id,
              binderId,
              printingId: row.printing_id ?? null,
              catalogue: false,
              cardId: row.card_id,
              name: card.exact_name,
              number: card.canonical_card_number,
              imageUrl:
                avatarSrc(
                  (row.printing_id ? artOfPrinting.get(row.printing_id) : null) ??
                    artOfCard.get(row.card_id) ??
                    null,
                ) ?? null,
              available: row.quantity,
              quantity: 0,
            },
          ];
        }),
      },
    ];
  });
}

/** A list kept to entries in these binders, once each, at most what is there. */
function clean(lines: OfferLine[], binders: OfferBinder[]): OfferLine[] {
  const byEntry = new Map(
    binders.flatMap((binder) => binder.cards.map((card) => [card.entryId, card])),
  );
  const seen = new Set<string>();
  return lines
    .flatMap((line) => {
      if (!line.entryId) return [];
      const card = byEntry.get(line.entryId);
      if (!card || seen.has(line.entryId)) return [];
      seen.add(line.entryId);
      return [
        {
          entryId: line.entryId,
          quantity: Math.min(
            card.available,
            Math.max(1, Math.round(line.quantity || 1)),
          ),
        },
      ];
    })
    .slice(0, OFFER_MAX_CARDS);
}

function picked(
  lines: OfferLine[],
  binders: OfferBinder[],
  catalogue: ReadonlyMap<string, OfferCard> = new Map(),
): OfferCard[] {
  const byEntry = new Map(
    binders.flatMap((binder) => binder.cards.map((card) => [card.entryId, card])),
  );
  return lines.flatMap((line) => {
    const card =
      (line.entryId ? byEntry.get(line.entryId) : undefined) ??
      catalogue.get(lineKey(line));
    return card ? [{ ...card, quantity: line.quantity }] : [];
  });
}

/**
 * The catalogue cards these lines ask for, drawn the way a binder card
 * is: name, number, the art asked for (or the card's first), keyed by
 * `catalogueKey`.
 */
async function catalogueCards(lines: OfferLine[]): Promise<Map<string, OfferCard>> {
  const asked = lines.filter(isCatalogueLine);
  const out = new Map<string, OfferCard>();
  if (asked.length === 0) return out;
  const admin = getSupabaseAdmin();
  const cardIds = [...new Set(asked.map((line) => line.cardId as string))];
  const printingIds = [
    ...new Set(asked.flatMap((line) => (line.printingId ? [line.printingId] : []))),
  ];
  const [{ data: cards }, { data: printed }, { data: anyArt }] = await Promise.all([
    admin
      .from("cards")
      .select("id, exact_name, canonical_card_number")
      .in("id", cardIds),
    printingIds.length
      ? admin.from("card_printings").select("id, image_url").in("id", printingIds)
      : Promise.resolve({ data: [] as { id: string; image_url: string | null }[] }),
    admin
      .from("card_printings")
      .select("card_id, image_url")
      .in("card_id", cardIds)
      .not("image_url", "is", null),
  ]);
  const cardOf = new Map((cards ?? []).map((card) => [card.id, card]));
  const artOfPrinting = new Map((printed ?? []).map((row) => [row.id, row.image_url]));
  const artOfCard = new Map<string, string>();
  for (const row of anyArt ?? []) {
    if (row.image_url && !artOfCard.has(row.card_id))
      artOfCard.set(row.card_id, row.image_url);
  }
  for (const line of asked) {
    const card = cardOf.get(line.cardId as string);
    if (!card) continue;
    const printingId = line.printingId ?? null;
    out.set(catalogueKey(card.id, printingId), {
      entryId: catalogueKey(card.id, printingId),
      binderId: "",
      printingId,
      catalogue: true,
      cardId: card.id,
      name: card.exact_name,
      number: card.canonical_card_number,
      imageUrl:
        avatarSrc(
          (printingId ? artOfPrinting.get(printingId) : null) ??
            artOfCard.get(card.id) ??
            null,
        ) ?? null,
      available: 99,
      quantity: 0,
    });
  }
  return out;
}

/**
 * Every card these lines name, read through the lines themselves rather
 * than through the binders an offer shows (2026-12-03). The founder: a
 * card from your private collection may be offered, and the other side
 * sees THE CARD, never the binder. So a binder entry is drawn from its
 * own row, and names its binder only when that binder is one the viewer
 * may see (`shown`); otherwise the card carries no binder at all.
 */
export async function cardsOfLines(
  lines: OfferLine[],
  shown: ReadonlySet<string> | "all",
): Promise<Map<string, OfferCard>> {
  const entryIds = [
    ...new Set(lines.flatMap((line) => (line.entryId ? [line.entryId] : []))),
  ];
  const { data: entries } = entryIds.length
    ? await getSupabaseAdmin()
        .from("binder_cards")
        .select("id, binder_id")
        .in("id", entryIds)
    : { data: [] as { id: string; binder_id: string }[] };
  const binderIds = [...new Set((entries ?? []).map((entry) => entry.binder_id))];
  const [binders, asked] = await Promise.all([
    bindersWithCards(binderIds),
    catalogueCards(lines),
  ]);
  const out = new Map(asked);
  for (const binder of binders) {
    for (const card of binder.cards) {
      if (!entryIds.includes(card.entryId)) continue;
      const named = shown === "all" || shown.has(card.binderId);
      out.set(card.entryId, named ? card : { ...card, binderId: "" });
    }
  }
  return out;
}

/**
 * Of these binders, the ones up for trade: the only ones an offer opens
 * to the other side. A private binder a card was offered from stays
 * private; the card goes, the binder is never attached.
 */
async function forTradeOnly(binderIds: string[]): Promise<string[]> {
  if (binderIds.length === 0) return [];
  const { data } = await getSupabaseAdmin()
    .from("binders")
    .select("id, for_trade")
    .in("id", binderIds);
  return binderIds.filter((id) =>
    (data ?? []).some((row) => row.id === id && row.for_trade),
  );
}

/** Each catalogue card that exists, with the arts that belong to it. */
async function knownCards(lines: OfferLine[]): Promise<Map<string, Set<string>>> {
  const cardIds = [
    ...new Set(lines.filter(isCatalogueLine).map((line) => line.cardId as string)),
  ];
  const known = new Map<string, Set<string>>();
  if (cardIds.length === 0) return known;
  const admin = getSupabaseAdmin();
  const [{ data: cards }, { data: printings }] = await Promise.all([
    admin.from("cards").select("id").in("id", cardIds),
    admin.from("card_printings").select("id, card_id").in("card_id", cardIds),
  ]);
  for (const card of cards ?? []) known.set(card.id, new Set());
  for (const row of printings ?? []) known.get(row.card_id)?.add(row.id);
  return known;
}

/**
 * The binder entries among these ids that sit in a binder this player
 * owns, any binder (a PC included): entry id to copies, and to binder.
 */
async function ownedEntries(
  playerId: string,
  entryIds: string[],
): Promise<Map<string, { quantity: number; binderId: string }>> {
  const owned = new Map<string, { quantity: number; binderId: string }>();
  if (entryIds.length === 0) return owned;
  const admin = getSupabaseAdmin();
  const { data: entries } = await admin
    .from("binder_cards")
    .select("id, binder_id, quantity")
    .in("id", entryIds);
  const binderIds = [...new Set((entries ?? []).map((entry) => entry.binder_id))];
  if (binderIds.length === 0) return owned;
  const { data: binders } = await admin
    .from("binders")
    .select("id")
    .eq("player_id", playerId)
    .in("id", binderIds);
  const mine = new Set((binders ?? []).map((binder) => binder.id));
  for (const entry of entries ?? []) {
    if (mine.has(entry.binder_id))
      owned.set(entry.id, { quantity: entry.quantity, binderId: entry.binder_id });
  }
  return owned;
}

const quantities = (owned: Map<string, { quantity: number }>) =>
  new Map([...owned].map(([id, entry]) => [id, entry.quantity]));

/** The binders a player owns, of these ids. */
async function ownedBy(playerId: string, binderIds: string[]): Promise<string[]> {
  if (binderIds.length === 0) return [];
  const { data } = await getSupabaseAdmin()
    .from("binders")
    .select("id")
    .eq("player_id", playerId)
    .in("id", binderIds);
  return binderIds.filter((id) => (data ?? []).some((row) => row.id === id));
}

async function nameOf(playerId: string): Promise<string> {
  const { data } = await getSupabaseAdmin()
    .from("players")
    .select("display_name")
    .eq("id", playerId)
    .maybeSingle();
  return data?.display_name ?? "Someone";
}

export type OfferFailure =
  | "unavailable"
  | "not-found"
  | "yours"
  | "blocked"
  | "empty"
  | "not-your-turn"
  | "closed"
  /** A card on "You give" that is not in the giver's own binders. */
  | "not-yours"
  /** The note has a word the filter does not let through. */
  | "refused";

/**
 * Start an offer from a binder of somebody else's: the cards picked in
 * it, and the viewer's own binders to trade from.
 */
export async function createOffer(input: {
  viewerId: string;
  binderId: string;
  items: OfferLine[];
  attachBinderIds: string[];
  note: string | null;
  nightId: string | null;
  /**
   * Cards of yours put in from the sheet's "+" (2026-12-03): "You give",
   * your own binders only, checked as every offer's is (`checkGive`).
   */
  give?: OfferLine[];
}): Promise<
  | { ok: true; offerId: string; threadId: string; ownerName: string }
  | { ok: false; reason: OfferFailure }
> {
  if (!isSupabaseConfigured()) return { ok: false, reason: "unavailable" };
  const { viewerId, binderId } = input;

  const ownerId = await binderOwner(binderId);
  if (!ownerId) return { ok: false, reason: "not-found" };
  if (ownerId === viewerId) return { ok: false, reason: "yours" };
  if (await blockedBetween(viewerId, ownerId)) return { ok: false, reason: "blocked" };

  /* Their binder must be one the viewer may see: up for trade, or
     brought to a night the viewer is going to. */
  const open = await readBinder(ownerId, viewerId, binderId);
  const brought =
    !open?.forTrade && input.nightId
      ? await readNightBinder(input.nightId, ownerId, binderId, viewerId)
      : null;
  if (!(open?.forTrade ? open : brought)) return { ok: false, reason: "not-found" };

  const theirs = await bindersWithCards([binderId]);
  const gets = clean(input.items, theirs);
  if (gets.length === 0) return { ok: false, reason: "empty" };
  /* Yours from the "+": refused outright when any is not yours. */
  const giveEntries = (input.give ?? []).flatMap((line) =>
    line.entryId ? [line.entryId] : [],
  );
  const owned = await ownedEntries(viewerId, giveEntries);
  const giveCheck = checkGive(input.give ?? [], quantities(owned), []);
  if (!giveCheck.ok) return { ok: false, reason: giveCheck.reason };
  const give = giveCheck.lines.slice(0, OFFER_MAX_CARDS);
  const giveShown = await forTradeOnly([
    ...new Set(
      give.flatMap((line) => (line.entryId ? [owned.get(line.entryId)!.binderId] : [])),
    ),
  ]);
  const mine = [
    ...new Set([
      ...(await ownedBy(viewerId, [...new Set(input.attachBinderIds)].slice(0, 10))),
      ...giveShown,
    ]),
  ].slice(0, 12);

  const ownerName = theirs[0] ? await nameOf(ownerId) : "them";
  const viewerName = await nameOf(viewerId);
  if (input.note && isObjectionable(input.note))
    return { ok: false, reason: "refused" };
  const cards = picked(gets, theirs);
  const giving = picked(give, [], await cardsOfLines(give, "all"));
  const both = [...giving, ...cards];
  const threadId = await sendCardsMessage(
    viewerId,
    ownerId,
    giving.length > 0
      ? sidedOfferLine(
          "sent",
          viewerName,
          giving.map((card) => card.name),
          cards.map((card) => card.name),
          input.note,
        )
      : offerLine(
          "sent",
          viewerName,
          cards.map((card) => card.name),
          input.note,
        ),
    both.map((card) => card.cardId),
    both.map((card) => card.printingId),
    /* What the sender gives comes first; none, and it is one-sided. */
    giving.length,
  );
  if (!threadId) return { ok: false, reason: "unavailable" };

  const { data, error } = await getSupabaseAdmin()
    .from("trade_offers")
    .insert({
      thread_id: threadId,
      proposer_id: viewerId,
      receiver_id: ownerId,
      turn_player_id: ownerId,
      status: "open",
      proposer_gets: gets,
      receiver_gets: give,
      proposer_binder_ids: mine,
      receiver_binder_ids: [binderId],
      note: input.note?.trim().slice(0, 500) || null,
    })
    .select("id")
    .single();
  if (error || !data) {
    if (!missing(error)) console.error("Could not save the offer", error);
    return { ok: false, reason: "unavailable" };
  }
  return { ok: true, offerId: data.id, threadId, ownerName };
}

/** The offer as `viewerId` sees it, or null when it is not theirs. */
export async function readOffer(
  offerId: string,
  viewerId: string,
): Promise<OfferView | null> {
  if (!isSupabaseConfigured()) return null;
  const row = await loadRow(offerId);
  if (!row || (row.proposer_id !== viewerId && row.receiver_id !== viewerId))
    return null;
  return viewOf(row, viewerId);
}

async function viewOf(row: OfferRow, viewerId: string): Promise<OfferView> {
  const proposing = row.proposer_id === viewerId;
  const otherId = proposing ? row.receiver_id : row.proposer_id;
  const tookBack = withdrawnBy(row);
  /* Attached binders show only while the offer is still being made. */
  const live = row.status === "open" || row.status === "countered";
  const [proposerBinders, receiverBinders, { data: other }] = await Promise.all([
    bindersWithCards(row.proposer_binder_ids),
    bindersWithCards(row.receiver_binder_ids),
    getSupabaseAdmin()
      .from("players")
      .select("display_name, avatar_url")
      .eq("id", otherId)
      .maybeSingle(),
  ]);
  const yourBinders = proposing ? proposerBinders : receiverBinders;
  const theirBinders = proposing ? receiverBinders : proposerBinders;
  const youGetLines = proposing ? row.proposer_gets : row.receiver_gets;
  const youGiveLines = proposing ? row.receiver_gets : row.proposer_gets;
  /* Your own cards may name any binder of yours; theirs only a binder
     the offer shows you, so their private collection stays theirs. */
  const [theirCards, yourCards] = await Promise.all([
    cardsOfLines(youGetLines, new Set(theirBinders.map((binder) => binder.id))),
    cardsOfLines(youGiveLines, "all"),
  ]);
  return {
    id: row.id,
    threadId: row.thread_id,
    status: row.status,
    yourTurn: live && row.turn_player_id === viewerId,
    round: row.round,
    note: row.note,
    updatedAt: row.updated_at,
    ...(row.trade_id !== undefined ? { traded: row.trade_id !== null } : {}),
    ...(tookBack
      ? { withdrawnBy: tookBack === viewerId ? ("you" as const) : ("them" as const) }
      : {}),
    them: {
      playerId: otherId,
      displayName: other?.display_name ?? "Someone",
      avatarUrl: avatarSrc(other?.avatar_url),
    },
    youGet: picked(youGetLines, [], theirCards),
    youGive: picked(youGiveLines, [], yourCards),
    theirBinders: live ? theirBinders : [],
    yourBinders: live ? yourBinders : [],
  };
}

/** The newest offers in a conversation, as the viewer sees them. */
export async function offersForThread(
  threadId: string,
  viewerId: string,
): Promise<OfferView[]> {
  if (!isSupabaseConfigured()) return [];
  const { data, error } = await getSupabaseAdmin()
    .from("trade_offers")
    .select("*")
    .eq("thread_id", threadId)
    /* 0 is the list behind a confirmed "I have it", not an offer anybody
       made (thread-trades.ts). */
    .gt("round", 0)
    .order("updated_at", { ascending: false })
    .limit(3);
  if (error) {
    if (!missing(error))
      console.error("Could not read the conversation's offers", error);
    return [];
  }
  const rows = ((data ?? []) as OfferRow[]).filter(
    (row) => row.proposer_id === viewerId || row.receiver_id === viewerId,
  );
  return Promise.all(rows.map((row) => viewOf(row, viewerId)));
}

/**
 * The viewer's move: change the lists (send it back), accept, or
 * decline. Only on their turn, only while it is open.
 */
export async function answerOffer(
  offerId: string,
  viewerId: string,
  answer:
    | { action: "change"; get: OfferLine[]; give: OfferLine[] }
    | { action: "accept" }
    | { action: "decline" },
): Promise<{ ok: true; offer: OfferView } | { ok: false; reason: OfferFailure }> {
  if (!isSupabaseConfigured()) return { ok: false, reason: "unavailable" };
  const row = await loadRow(offerId);
  if (!row || (row.proposer_id !== viewerId && row.receiver_id !== viewerId)) {
    return { ok: false, reason: "not-found" };
  }
  if (row.status === "agreed" || row.status === "declined")
    return { ok: false, reason: "closed" };
  if (row.turn_player_id !== viewerId) return { ok: false, reason: "not-your-turn" };

  const proposing = row.proposer_id === viewerId;
  const otherId = proposing ? row.receiver_id : row.proposer_id;
  if (await blockedBetween(viewerId, otherId)) return { ok: false, reason: "blocked" };
  const viewerName = await nameOf(viewerId);
  const now = new Date().toISOString();
  let patch: Partial<OfferRow> & { updated_at: string };
  let line: string;
  let lineCards: string[] = [];
  let linePrintings: (string | null)[] = [];
  let lineGiveCount: number | null = null;

  if (answer.action === "change") {
    const theirIds = proposing ? row.receiver_binder_ids : row.proposer_binder_ids;
    const yourIds = proposing ? row.proposer_binder_ids : row.receiver_binder_ids;
    const askedOfYou = proposing ? row.receiver_gets : row.proposer_gets;
    const offeredToYou = proposing ? row.proposer_gets : row.receiver_gets;
    const sides = await checkSides({
      viewerId,
      otherId,
      give: answer.give,
      get: answer.get,
      asked: askedOfYou,
      theirBinderIds: theirIds,
      offered: offeredToYou,
    });
    if (!sides.ok) return { ok: false, reason: sides.reason };
    const { give, get } = sides;
    if (get.length === 0 && give.length === 0) return { ok: false, reason: "empty" };
    /* Only binders up for trade are attached: a card from a private
       binder goes on the offer, its binder does not. */
    const [giveShown, getShown] = await Promise.all([
      forTradeOnly(sides.giveBinderIds),
      forTradeOnly(sides.getBinderIds),
    ]);
    const nextYours = [...new Set([...yourIds, ...giveShown])].slice(0, 12);
    const nextTheirs = [...new Set([...theirIds, ...getShown])].slice(0, 12);
    patch = {
      updated_at: now,
      status: "countered",
      turn_player_id: otherId,
      round: row.round + 1,
      proposer_gets: proposing ? get : give,
      receiver_gets: proposing ? give : get,
      proposer_binder_ids: proposing ? nextYours : nextTheirs,
      receiver_binder_ids: proposing ? nextTheirs : nextYours,
    };
    const [yourCards, theirCards] = await Promise.all([
      cardsOfLines(give, "all"),
      cardsOfLines(get, "all"),
    ]);
    const giving = picked(give, [], yourCards);
    const getting = picked(get, [], theirCards);
    lineCards = [...giving, ...getting].map((card) => card.cardId);
    linePrintings = [...giving, ...getting].map((card) => card.printingId);
    lineGiveCount = giving.length;
    line = sidedOfferLine(
      "changed",
      viewerName,
      giving.map((card) => card.name),
      getting.map((card) => card.name),
      null,
    );
  } else if (answer.action === "accept") {
    if (row.proposer_gets.length === 0 && row.receiver_gets.length === 0) {
      return { ok: false, reason: "empty" };
    }
    patch = { updated_at: now, status: "agreed" };
    line = offerLine("agreed", viewerName, [], null);
  } else {
    patch = { updated_at: now, status: "declined" };
    line = offerLine("declined", viewerName, [], null);
  }

  /*
   * Compare-and-set: the write lands only if the offer is still exactly
   * what was checked above (same status, same round, still this
   * player's turn). Two Accept taps, or Accept racing Decline, used to
   * both pass the checks and both write, each posting its own line in
   * the conversation. Now the second matches no row and stops here,
   * before any message is sent.
   */
  const { data: written, error } = await getSupabaseAdmin()
    .from("trade_offers")
    .update(patch)
    .eq("id", offerId)
    .eq("status", row.status)
    .eq("round", row.round)
    .eq("turn_player_id", viewerId)
    .select("id");
  if (error) {
    console.error("Could not answer the offer", error);
    return { ok: false, reason: "unavailable" };
  }
  if (!written || written.length === 0) {
    const current = await loadRow(offerId);
    return {
      ok: false,
      reason:
        current && (current.status === "agreed" || current.status === "declined")
          ? "closed"
          : "not-your-turn",
    };
  }
  await sendCardsMessage(
    viewerId,
    otherId,
    line,
    lineCards,
    linePrintings,
    lineGiveCount,
  );
  const next = await loadRow(offerId);
  return next
    ? { ok: true, offer: await viewOf(next, viewerId) }
    : { ok: false, reason: "unavailable" };
}

/**
 * "Withdraw offer": whoever made the last move takes it back while the
 * other side is still deciding. The write only lands if the offer is
 * still exactly that, waiting on them, so an Accept that got there first
 * stands and this says the offer is finished.
 */
export async function withdrawOffer(
  offerId: string,
  viewerId: string,
): Promise<{ ok: true; offer: OfferView } | { ok: false; reason: OfferFailure }> {
  if (!isSupabaseConfigured()) return { ok: false, reason: "unavailable" };
  const row = await loadRow(offerId);
  if (!row || (row.proposer_id !== viewerId && row.receiver_id !== viewerId)) {
    return { ok: false, reason: "not-found" };
  }
  if (row.status === "agreed" || row.status === "declined") {
    /* A second tap on their own withdrawal is a yes, not an error. */
    return withdrawnBy(row) === viewerId
      ? { ok: true, offer: await viewOf(row, viewerId) }
      : { ok: false, reason: "closed" };
  }
  /* Their move: the way out is Decline. */
  if (row.turn_player_id === viewerId) return { ok: false, reason: "not-your-turn" };

  const { data: written, error } = await getSupabaseAdmin()
    .from("trade_offers")
    .update({
      status: "declined",
      turn_player_id: viewerId,
      updated_at: new Date().toISOString(),
    })
    .eq("id", offerId)
    .eq("status", row.status)
    .eq("round", row.round)
    .eq("turn_player_id", row.turn_player_id)
    .select("id");
  if (error) {
    console.error("Could not withdraw the offer", error);
    return { ok: false, reason: "unavailable" };
  }
  const next = await loadRow(offerId);
  if (!written || written.length === 0) {
    if (next && withdrawnBy(next) === viewerId)
      return { ok: true, offer: await viewOf(next, viewerId) };
    return { ok: false, reason: "closed" };
  }
  /* A block closes the conversation, not the way out of an offer. */
  if (!(await blockedBetween(viewerId, row.turn_player_id))) {
    await sendCardsMessage(
      viewerId,
      row.turn_player_id,
      offerLine("withdrawn", await nameOf(viewerId), [], null),
      [],
    );
  }
  return next
    ? { ok: true, offer: await viewOf(next, viewerId) }
    : { ok: false, reason: "unavailable" };
}

/**
 * Both sides of an offer, checked as a public POST must be:
 *
 *   * "You give": every binder entry must sit in one of the viewer's own
 *     binders; a catalogue card only when the other side asked for it
 *     (`asked`). Anything else refuses the whole offer ("not-yours").
 *   * "You get": entries in the other player's binders the viewer may
 *     see (up for trade) or that an offer already showed them, and any
 *     card that exists in the catalogue. Anything else is dropped.
 */
async function checkSides(input: {
  viewerId: string;
  otherId: string;
  give: OfferLine[];
  get: OfferLine[];
  asked: OfferLine[];
  theirBinderIds: string[];
  /**
   * What the viewer was already offered: entries the other side put on
   * it, which may sit in a binder of theirs the viewer cannot open (a
   * card from their private collection). Those may be kept, never added.
   */
  offered?: OfferLine[];
}): Promise<
  | {
      ok: true;
      give: OfferLine[];
      get: OfferLine[];
      giveBinderIds: string[];
      getBinderIds: string[];
    }
  | { ok: false; reason: OfferFailure }
> {
  const giveEntries = input.give.flatMap((line) =>
    line.entryId ? [line.entryId] : [],
  );
  const owned = await ownedEntries(input.viewerId, giveEntries);
  const give = checkGive(input.give, quantities(owned), input.asked);
  if (!give.ok) return { ok: false, reason: give.reason };

  /* Theirs: every binder of theirs up for trade, and any an offer
     already opened to the viewer. */
  const open = (await listBinders(input.otherId, input.viewerId)).map(
    (binder) => binder.id,
  );
  const theirIds = [...new Set([...open, ...input.theirBinderIds])];
  const getEntries = input.get.flatMap((line) => (line.entryId ? [line.entryId] : []));
  const [theirs, known] = await Promise.all([
    ownedEntries(input.otherId, getEntries),
    knownCards(input.get),
  ]);
  const alreadyOffered = new Set(
    (input.offered ?? []).flatMap((line) => (line.entryId ? [line.entryId] : [])),
  );
  const visible = new Map(
    [...theirs].filter(
      ([entryId, entry]) =>
        theirIds.includes(entry.binderId) || alreadyOffered.has(entryId),
    ),
  );
  const get = cleanGet(input.get, quantities(visible), known).slice(0, OFFER_MAX_CARDS);

  return {
    ok: true,
    give: give.lines.slice(0, OFFER_MAX_CARDS),
    get,
    giveBinderIds: [
      ...new Set(
        give.lines.flatMap((line) =>
          line.entryId ? [owned.get(line.entryId)!.binderId] : [],
        ),
      ),
    ],
    getBinderIds: [
      ...new Set(
        get.flatMap((line) =>
          line.entryId ? [visible.get(line.entryId)!.binderId] : [],
        ),
      ),
    ],
  };
}

/**
 * A two-sided offer from the conversation itself (2026-12-03): the
 * message box's "+", then the review with "You give" and "You get".
 * At least one card on either side: give-only is the old offer, get-only
 * is a request. Every step is a message carrying both sides, with
 * give_count saying where the line falls.
 */
export async function createThreadOffer(input: {
  viewerId: string;
  threadId: string;
  give: OfferLine[];
  get: OfferLine[];
  note: string | null;
}): Promise<
  | { ok: true; offerId: string; threadId: string; otherName: string }
  | { ok: false; reason: OfferFailure }
> {
  if (!isSupabaseConfigured()) return { ok: false, reason: "unavailable" };
  const { viewerId } = input;
  const admin = getSupabaseAdmin();
  const conversationId = (await conversationIdFor(input.threadId)) ?? input.threadId;
  const { data: thread } = await admin
    .from("flare_threads")
    .select("id, author_player_id, responder_player_id")
    .eq("id", conversationId)
    .maybeSingle();
  if (
    !thread ||
    (thread.author_player_id !== viewerId && thread.responder_player_id !== viewerId)
  ) {
    return { ok: false, reason: "not-found" };
  }
  const otherId =
    thread.author_player_id === viewerId
      ? thread.responder_player_id
      : thread.author_player_id;
  if (otherId === viewerId) return { ok: false, reason: "yours" };
  if (await blockedBetween(viewerId, otherId)) return { ok: false, reason: "blocked" };

  /* Nobody has asked the viewer for anything yet: a catalogue card on
     "You give" is refused, as is any entry that is not theirs. */
  const sides = await checkSides({
    viewerId,
    otherId,
    give: input.give,
    get: input.get,
    asked: [],
    theirBinderIds: [],
  });
  if (!sides.ok) return { ok: false, reason: sides.reason };
  const { give, get } = sides;
  if (give.length === 0 && get.length === 0) return { ok: false, reason: "empty" };
  /* Before anything is written: the message carrying the offer would be
     refused, and the offer would sit in the chat with nothing said. */
  if (input.note && isObjectionable(input.note))
    return { ok: false, reason: "refused" };

  /* What each side trades from: the binders the cards are in, and the
     viewer's binders up for trade, so the other side can pick back. */
  const mineForTrade = (await listBinders(viewerId, viewerId))
    .filter((binder) => binder.forTrade)
    .map((binder) => binder.id);
  const theirsOpen = (await listBinders(otherId, viewerId)).map((binder) => binder.id);
  /* A card from a private binder goes; the binder is never attached. */
  const proposerBinderIds = [
    ...new Set([...(await forTradeOnly(sides.giveBinderIds)), ...mineForTrade]),
  ].slice(0, 12);
  const receiverBinderIds = [...new Set([...sides.getBinderIds, ...theirsOpen])].slice(
    0,
    12,
  );

  const [yourCards, theirCards, viewerName, otherName] = await Promise.all([
    cardsOfLines(give, "all"),
    cardsOfLines(get, "all"),
    nameOf(viewerId),
    nameOf(otherId),
  ]);
  const giving = picked(give, [], yourCards);
  const getting = picked(get, [], theirCards);
  const note = input.note?.trim().slice(0, 500) || null;

  const { data, error } = await admin
    .from("trade_offers")
    .insert({
      thread_id: conversationId,
      proposer_id: viewerId,
      receiver_id: otherId,
      turn_player_id: otherId,
      status: "open",
      proposer_gets: get,
      receiver_gets: give,
      proposer_binder_ids: proposerBinderIds,
      receiver_binder_ids: receiverBinderIds,
      note,
    })
    .select("id")
    .single();
  if (error || !data) {
    if (!missing(error)) console.error("Could not save the offer", error);
    return { ok: false, reason: "unavailable" };
  }

  const both = [...giving, ...getting];
  await sendCardsMessage(
    viewerId,
    otherId,
    sidedOfferLine(
      "sent",
      viewerName,
      giving.map((card) => card.name),
      getting.map((card) => card.name),
      note,
    ),
    both.map((card) => card.cardId),
    both.map((card) => card.printingId),
    giving.length,
  );
  return { ok: true, offerId: data.id, threadId: conversationId, otherName };
}

/**
 * ONE OFFER FROM AN OFFER SHEET WITH ITS "+" (2026-12-03).
 *
 * The founder, on the "Your offer" sheet of a Flare: "the + button
 * should also exist on this screen - like you should be able to add
 * cards from your binders here to offer", and then: one offer, not the
 * Flare offer plus a second one. So when the sheet's "+" added cards,
 * the Flare's (or hunt's) cards and yours go as a single trade offer and
 * a single "Offer on your Flare: ..." message carrying every card.
 *
 * The cards they asked for are catalogue lines they asked for, so they
 * pass `checkGive` as asked; yours must be entries in your own binders
 * (any binder, private included, the binder itself never attached).
 * Accepted, "We swapped" moves all of them (trade-binders.ts).
 */
export async function checkOwnGive(
  viewerId: string,
  give: OfferLine[],
): Promise<boolean> {
  if (give.length === 0) return true;
  const owned = await ownedEntries(
    viewerId,
    give.flatMap((line) => (line.entryId ? [line.entryId] : [])),
  );
  return checkGive(give, quantities(owned), []).ok;
}

export async function createCardsOffer(input: {
  viewerId: string;
  otherId: string;
  /** The cards they asked for that the viewer is offering. */
  asked: { cardId: string; printingId: string | null; quantity: number }[];
  /** Cards of the viewer's from the "+": binder entries only. */
  give: OfferLine[];
  note: string | null;
}): Promise<
  { ok: true; offerId: string; threadId: string } | { ok: false; reason: OfferFailure }
> {
  if (!isSupabaseConfigured()) return { ok: false, reason: "unavailable" };
  const { viewerId, otherId } = input;
  if (otherId === viewerId) return { ok: false, reason: "yours" };
  if (await blockedBetween(viewerId, otherId)) return { ok: false, reason: "blocked" };

  const askedLines: OfferLine[] = input.asked.map((card) => ({
    cardId: card.cardId,
    printingId: card.printingId,
    quantity: card.quantity,
  }));
  const owned = await ownedEntries(
    viewerId,
    input.give.flatMap((line) => (line.entryId ? [line.entryId] : [])),
  );
  const checked = checkGive(
    [...askedLines, ...input.give],
    quantities(owned),
    askedLines,
  );
  if (!checked.ok) return { ok: false, reason: checked.reason };
  const give = checked.lines.slice(0, OFFER_MAX_CARDS);
  if (give.length === 0) return { ok: false, reason: "empty" };
  if (input.note && isObjectionable(input.note))
    return { ok: false, reason: "refused" };

  const threadId = await pairThreadId(otherId, viewerId);
  if (!threadId) return { ok: false, reason: "unavailable" };
  const shown = await forTradeOnly([
    ...new Set(
      give.flatMap((line) => (line.entryId ? [owned.get(line.entryId)!.binderId] : [])),
    ),
  ]);
  const theirsOpen = (await listBinders(otherId, viewerId)).map((binder) => binder.id);
  const cards = picked(give, [], await cardsOfLines(give, "all"));
  const note = input.note?.trim().slice(0, 500) || null;

  const { data, error } = await getSupabaseAdmin()
    .from("trade_offers")
    .insert({
      thread_id: threadId,
      proposer_id: viewerId,
      receiver_id: otherId,
      turn_player_id: otherId,
      status: "open",
      proposer_gets: [],
      receiver_gets: give,
      proposer_binder_ids: shown,
      receiver_binder_ids: theirsOpen.slice(0, 12),
      note,
    })
    .select("id")
    .single();
  if (error || !data) {
    if (!missing(error)) console.error("Could not save the offer", error);
    return { ok: false, reason: "unavailable" };
  }
  /* "I have it" (2026-12-03): the cards that answer it, then yours;
     give_count says where the line falls. */
  const label = (card: OfferCard) =>
    card.quantity > 1 ? `${card.name} ×${card.quantity}` : card.name;
  const answered = cards.filter((card) => card.catalogue);
  const extra = cards.filter((card) => !card.catalogue);
  await sendCardsMessage(
    viewerId,
    otherId,
    haveItBody(answered.map(label), extra.map(label), note),
    [...answered, ...extra].map((card) => card.cardId),
    [...answered, ...extra].map((card) => card.printingId),
    answered.length,
  );
  return { ok: true, offerId: data.id, threadId };
}
