import "server-only";

import { readNightBinder } from "@/lib/events/night-binders";
import { binderOwner, readBinder } from "@/lib/binder/binder";
import { sendCardsMessage } from "@/lib/local/threads";
import { avatarSrc } from "@/lib/players/profile-image";
import { blockedBetween } from "@/lib/players/safety";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase/admin";
import { offerLine, OFFER_MAX_CARDS } from "@/lib/trades/trade-offer-copy";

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

interface OfferLine {
  entryId: string;
  quantity: number;
}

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
}

/** One card in an offer or a binder an offer can draw from. */
export interface OfferCard {
  entryId: string;
  binderId: string;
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
  them: { playerId: string; displayName: string; avatarUrl: string | null };
  /** What you get, from their binders. */
  youGet: OfferCard[];
  /** What you give, from your binders. */
  youGive: OfferCard[];
  /** The binders you may take from (theirs) and give from (yours). */
  theirBinders: OfferBinder[];
  yourBinders: OfferBinder[];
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

/** Every card in these binders, with art, as an offer draws them. */
async function bindersWithCards(binderIds: string[]): Promise<OfferBinder[]> {
  if (binderIds.length === 0) return [];
  const admin = getSupabaseAdmin();
  const [{ data: binders }, { data: rows }] = await Promise.all([
    admin.from("binders").select("id, name, cover").in("id", binderIds),
    admin
      .from("binder_cards")
      .select("id, binder_id, card_id, printing_id, quantity, position, created_at")
      .in("binder_id", binderIds),
  ]);
  const entries = rows ?? [];
  const cardIds = [...new Set(entries.map((row) => row.card_id))];
  const printingIds = [
    ...new Set(entries.flatMap((row) => (row.printing_id ? [row.printing_id] : []))),
  ];
  const [{ data: cards }, { data: printed }, { data: anyArt }] = await Promise.all([
    cardIds.length
      ? admin
          .from("cards")
          .select("id, exact_name, canonical_card_number")
          .in("id", cardIds)
      : Promise.resolve({
          data: [] as {
            id: string;
            exact_name: string;
            canonical_card_number: string;
          }[],
        }),
    printingIds.length
      ? admin.from("card_printings").select("id, image_url").in("id", printingIds)
      : Promise.resolve({ data: [] as { id: string; image_url: string | null }[] }),
    cardIds.length
      ? admin
          .from("card_printings")
          .select("card_id, image_url")
          .in("card_id", cardIds)
          .not("image_url", "is", null)
      : Promise.resolve({
          data: [] as { card_id: string; image_url: string | null }[],
        }),
  ]);
  const cardOf = new Map((cards ?? []).map((card) => [card.id, card]));
  const artOfPrinting = new Map((printed ?? []).map((row) => [row.id, row.image_url]));
  const artOfCard = new Map<string, string>();
  for (const row of anyArt ?? []) {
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

function picked(lines: OfferLine[], binders: OfferBinder[]): OfferCard[] {
  const byEntry = new Map(
    binders.flatMap((binder) => binder.cards.map((card) => [card.entryId, card])),
  );
  return lines.flatMap((line) => {
    const card = byEntry.get(line.entryId);
    return card ? [{ ...card, quantity: line.quantity }] : [];
  });
}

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
  | "closed";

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
  const mine = await ownedBy(
    viewerId,
    [...new Set(input.attachBinderIds)].slice(0, 10),
  );

  const ownerName = theirs[0] ? await nameOf(ownerId) : "them";
  const viewerName = await nameOf(viewerId);
  const cards = picked(gets, theirs);
  const threadId = await sendCardsMessage(
    viewerId,
    ownerId,
    offerLine(
      "sent",
      viewerName,
      cards.map((card) => card.name),
      input.note,
    ),
    cards.map((card) => card.cardId),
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
      receiver_gets: [],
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
  return {
    id: row.id,
    threadId: row.thread_id,
    status: row.status,
    yourTurn: live && row.turn_player_id === viewerId,
    round: row.round,
    note: row.note,
    updatedAt: row.updated_at,
    them: {
      playerId: otherId,
      displayName: other?.display_name ?? "Someone",
      avatarUrl: avatarSrc(other?.avatar_url),
    },
    youGet: picked(youGetLines, theirBinders),
    youGive: picked(youGiveLines, yourBinders),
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

  if (answer.action === "change") {
    const [proposerBinders, receiverBinders] = await Promise.all([
      bindersWithCards(row.proposer_binder_ids),
      bindersWithCards(row.receiver_binder_ids),
    ]);
    const theirBinders = proposing ? receiverBinders : proposerBinders;
    const yourBinders = proposing ? proposerBinders : receiverBinders;
    const get = clean(answer.get, theirBinders);
    const give = clean(answer.give, yourBinders);
    if (get.length === 0 && give.length === 0) return { ok: false, reason: "empty" };
    patch = {
      updated_at: now,
      status: "countered",
      turn_player_id: otherId,
      round: row.round + 1,
      proposer_gets: proposing ? get : give,
      receiver_gets: proposing ? give : get,
    };
    const wanted = picked(get, theirBinders);
    lineCards = wanted.map((card) => card.cardId);
    line = offerLine(
      "changed",
      viewerName,
      wanted.map((card) => card.name),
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

  const { error } = await getSupabaseAdmin()
    .from("trade_offers")
    .update(patch)
    .eq("id", offerId);
  if (error) {
    console.error("Could not answer the offer", error);
    return { ok: false, reason: "unavailable" };
  }
  await sendCardsMessage(viewerId, otherId, line, lineCards);
  const next = await loadRow(offerId);
  return next
    ? { ok: true, offer: await viewOf(next, viewerId) }
    : { ok: false, reason: "unavailable" };
}
