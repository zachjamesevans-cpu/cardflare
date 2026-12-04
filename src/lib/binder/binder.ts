import "server-only";

import { createHash } from "node:crypto";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase/admin";
import { binderSessionFor } from "@/lib/lists/haves";
import {
  addToBinder,
  listBinder,
  PRINTING_COLUMNS,
  removeFromBinder,
} from "@/lib/lists/repository";
import type { AddEntryInput } from "@/lib/lists/schema";
import { afterResponse } from "@/lib/after-response";
import { afterHolderChanged } from "@/lib/nearby/matching";
import { cardArt, printingLabel, type CardPrinting } from "@/lib/cards/schema";
import type { BinderCardRow, BinderRow } from "@/lib/supabase/types";
import { LAST_POCKET, nextFreePocket } from "./pocket-math";
import {
  DEFAULT_BINDER_COVER,
  DEFAULT_BINDER_LAYOUT,
  isBinderCover,
  type BinderCoverId,
  type BinderLayout,
} from "./covers";

/**
 * Binders.
 *
 * Every binder is one of the player's own, named by them, with ONE
 * switch: up for trade. On, it is public to signed-in players and its
 * cards are available to trade; off, it is private and its cards take
 * no part in anything. The founder (2026-10-03): "a toggle to enable it
 * as a public / trade binder. Anything that's public is up for trade.
 * IRL people will have a trade binder of bigger cards, and sometimes a
 * separate binder for things such as lower dollar 'playables'."
 *
 * The cards live in `binder_cards`. The Have list (`player_cards`) is
 * what nearby matching, the room and offers have always read, and it
 * is DERIVED now: the union of the cards in every binder up for trade,
 * kept in step here on every write that could change it. Nothing else
 * in the product had to learn about binders for a card to be matched.
 *
 * Every screen asks the same two questions of a binder: "may I open
 * this one" and "which of these cards do I want". A private binder is
 * null for everyone but its owner.
 */

export const BINDER_NAME_MAX = 40;
export const MAX_BINDERS = 20;
export const MAX_BINDER_CARDS = 200;
/** What the migration named the binder that holds an existing Have list. */
export const FIRST_BINDER_NAME = "Trade binder";
/** The binder every account starts with, up for trade (ensureTradeBinder). */
export const DEFAULT_TRADE_BINDER_NAME = "Trades";

export interface BinderCard {
  entryId: string;
  /** The printing the owner put in, or null for any printing. */
  printingId: string | null;
  /**
   * The pocket it sits in: page 1 is 0 to 8, page 2 is 9 to 17. Gaps are
   * real and kept, the way a binder keeps a slot open for a card you are
   * still chasing.
   */
  pocket: number;
  cardId: string;
  name: string;
  number: string;
  imageUrl: string | null;
  printingLabel: string | null;
  quantity: number;
  note: string | null;
  /** The viewer wants this card: an open want or hunt line. Always false for the owner. */
  onYourHunt: boolean;
}

export interface Binder {
  id: string;
  name: string;
  /** Up for trade: public, and its cards are on the Have list. */
  forTrade: boolean;
  /** Anybody may see it: shown on the profile, or up for trade. */
  isPublic: boolean;
  ownerId: string;
  ownerName: string;
  /** The viewer is the owner. */
  yours: boolean;
  /** Always 3: pages are three by three. */
  layout: BinderLayout;
  cover: BinderCoverId;
  /** By pocket. */
  cards: BinderCard[];
  /** The short link's code: cardflare.gg/b/<shareCode>. Null before it has one. */
  shareCode: string | null;
  count: number;
  onYourHunts: number;
  /** The account's own Trades binder: always for trade, never deleted. */
  isDefault: boolean;
}

/** What a profile needs about a binder, without the cards. */
export interface BinderSummary {
  id: string;
  name: string;
  /** The account's own Trades binder: always for trade, never deleted. */
  isDefault: boolean;
  forTrade: boolean;
  isPublic: boolean;
  count: number;
  layout: BinderLayout;
  cover: BinderCoverId;
  onYourHunts: number;
}

export type BinderSettingsPatch = {
  name?: string;
  cover?: BinderCoverId;
  forTrade?: boolean;
  /** Shown on your profile to anyone. For trade is always public. */
  isPublic?: boolean;
};

/**
 * Whether anybody but the owner may see a binder: public, or up for
 * trade (a trade binder is public by definition - people have to see it
 * to offer on it). The two were one switch until the founder: "sometimes
 * you don't necessarily want something up for trade, but also want it
 * visible on your profile".
 */
export function shownToOthers(row: {
  for_trade: boolean;
  is_public: boolean;
}): boolean {
  return row.for_trade || row.is_public;
}

export type BinderWriteResult =
  | { ok: true }
  | {
      ok: false;
      reason: "at-cap" | "unavailable" | "not-yours" | "invalid" | "default-trade";
    };

/*
 * EVERY ACCOUNT HAS A TRADES BINDER. The founder (2026-11-27): "every
 * cardflare account should have a base trade binder on their account
 * marked as trades, makes it dead simple for people to understand".
 * Its cards are matched with Flares near you, like any binder up for
 * trade. It is the account's OLDEST binder up for trade (so somebody who
 * already had one keeps theirs as it), made the first time the owner's
 * binders are read when there is none, never deleted, and always for
 * trade. Others do not see it while it is empty.
 */

/** The account's default trade binder among its rows: the oldest up for trade. */
export function defaultTradeBinderId(
  rows: readonly Pick<BinderRow, "id" | "for_trade" | "created_at">[],
): string | null {
  let best: { id: string; at: string } | null = null;
  for (const row of rows) {
    if (!row.for_trade) continue;
    if (!best || row.created_at < best.at) best = { id: row.id, at: row.created_at };
  }
  return best?.id ?? null;
}

/**
 * The made binder's id, the same for the account every time: two reads
 * at once (the Profile and Nearby open together) both try the insert, and
 * the second fails on the primary key instead of making a second binder.
 */
function defaultTradeBinderUuid(playerId: string): string {
  const hex = createHash("sha1").update(`cardflare:trades:${playerId}`).digest("hex");
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    `5${hex.slice(13, 16)}`,
    `${((parseInt(hex.slice(16, 18), 16) & 0x3f) | 0x80).toString(16)}${hex.slice(18, 20)}`,
    hex.slice(20, 32),
  ].join("-");
}

/** The owner's rows, with a Trades binder made first when none is up for trade. */
async function withTradeBinder(
  ownerId: string,
  rows: BinderRow[],
): Promise<BinderRow[]> {
  if (rows.some((row) => row.for_trade)) return rows;
  const { error } = await getSupabaseAdmin()
    .from("binders")
    .insert({
      id: defaultTradeBinderUuid(ownerId),
      player_id: ownerId,
      name: DEFAULT_TRADE_BINDER_NAME,
      cover: DEFAULT_BINDER_COVER,
      layout: DEFAULT_BINDER_LAYOUT,
      is_public: true,
      for_trade: true,
      position: rows.length,
      share_code: newShareCode(),
    });
  /* 23505: made a moment ago by the other read. Anything else: the page
     still draws, without it, and the next read tries again. */
  if (error && error.code !== "23505") {
    console.error("Could not make the Trades binder", error);
    return rows;
  }
  return binderRows(ownerId);
}

/* ------------------------------------------------------------------ */
/* Reads                                                               */
/* ------------------------------------------------------------------ */

/**
 * The cards the viewer is after: every open want on their list and
 * every hunt line still short of its count. Card ids only; a binder
 * entry for any printing of a wanted card counts, the way the Feed's
 * "You have this" counts.
 */
async function wantedCardIds(viewerId: string | null): Promise<Set<string>> {
  if (!viewerId || !isSupabaseConfigured()) return new Set();
  const admin = getSupabaseAdmin();
  const [wants, hunts] = await Promise.all([
    admin.from("player_wants").select("card_id").eq("player_id", viewerId),
    admin.from("hunts").select("id").eq("player_id", viewerId),
  ]);
  const ids = new Set<string>((wants.data ?? []).map((row) => row.card_id));
  const huntIds = (hunts.data ?? []).map((row) => row.id);
  if (huntIds.length > 0) {
    const { data: lines } = await admin
      .from("hunt_requests")
      .select("card_id, quantity_needed, quantity_found")
      .in("hunt_id", huntIds);
    for (const line of lines ?? []) {
      if ((line.quantity_found ?? 0) < line.quantity_needed) ids.add(line.card_id);
    }
  }
  return ids;
}

async function ownerName(playerId: string): Promise<string | null> {
  if (!isSupabaseConfigured()) return null;
  const { data } = await getSupabaseAdmin()
    .from("players")
    .select("display_name")
    .eq("id", playerId)
    .maybeSingle();
  return data?.display_name ?? null;
}

/** Placed cards by pocket, and anything not placed yet FIRST, newest first. */
function inOwnerOrder<T extends { position: number | null; created_at: string }>(
  rows: T[],
): T[] {
  return [...rows].sort((a, b) => {
    if (a.position === null && b.position === null) {
      return b.created_at.localeCompare(a.created_at);
    }
    if (a.position === null) return -1;
    if (b.position === null) return 1;
    return a.position - b.position;
  });
}

/**
 * Every row's pocket. A row with a position has it; one without (only
 * before the pockets migration ran) takes the first free pocket, in the
 * order the binder used to draw them, so nothing shifts on the day.
 */
function pocketsFor(
  rows: { id: string; position: number | null }[],
): Map<string, number> {
  const taken = new Set(
    rows.flatMap((row) => (row.position === null ? [] : [row.position])),
  );
  const pockets = new Map<string, number>();
  let free = 0;
  for (const row of rows) {
    if (row.position !== null) {
      pockets.set(row.id, row.position);
      continue;
    }
    while (taken.has(free)) free += 1;
    taken.add(free);
    pockets.set(row.id, free);
  }
  return pockets;
}

interface Facts {
  name: string;
  number: string;
  imageUrl: string | null;
  printingLabel: string | null;
}

/**
 * Names, numbers, labels and art for a binder's rows: the named
 * printing's picture, or the plainest printing of the card when the
 * row names none, the same way a Flare resolves its picture.
 */
async function factsFor(rows: BinderCardRow[]): Promise<Map<string, Facts>> {
  const facts = new Map<string, Facts>();
  if (rows.length === 0 || !isSupabaseConfigured()) return facts;
  const admin = getSupabaseAdmin();
  const cardIds = [...new Set(rows.map((row) => row.card_id))];
  const printingIds = [
    ...new Set(rows.flatMap((row) => (row.printing_id ? [row.printing_id] : []))),
  ];
  const [cards, printings, base] = await Promise.all([
    admin
      .from("cards")
      .select("id, exact_name, canonical_card_number")
      .in("id", cardIds),
    printingIds.length > 0
      ? admin.from("card_printings").select(PRINTING_COLUMNS).in("id", printingIds)
      : Promise.resolve({ data: [] as unknown[] }),
    admin.from("card_printings").select(PRINTING_COLUMNS).in("card_id", cardIds),
  ]);
  const toPrinting = (row: Record<string, unknown>): CardPrinting => ({
    id: row.id as string,
    setCode: (row.set_code as string | null) ?? null,
    setName: (row.set_name as string | null) ?? null,
    printingLabel: (row.printing_label as string | null) ?? null,
    variantType: (row.variant_type as string | null) ?? null,
    rarity: (row.rarity as string | null) ?? null,
    printingName: (row.printing_name as string | null) ?? null,
    isPromo: (row.is_promo as boolean | null) ?? null,
    imageUrl: (row.image_url as string | null) ?? null,
  });
  const named = new Map(
    ((printings.data ?? []) as Record<string, unknown>[]).map((row) => [
      row.id as string,
      toPrinting(row),
    ]),
  );
  const byCard = new Map<string, CardPrinting[]>();
  for (const row of (base.data ?? []) as Record<string, unknown>[]) {
    const cardId = row.card_id as string;
    byCard.set(cardId, [...(byCard.get(cardId) ?? []), toPrinting(row)]);
  }
  const cardRows = new Map(
    (cards.data ?? []).map((row) => [
      row.id,
      { name: row.exact_name, number: row.canonical_card_number },
    ]),
  );
  for (const row of rows) {
    const card = cardRows.get(row.card_id);
    if (!card) continue;
    const printing = row.printing_id ? (named.get(row.printing_id) ?? null) : null;
    facts.set(row.id, {
      name: card.name,
      number: card.number,
      /* A named printing with no scan borrows a sibling's art rather than
         drawing a black tile: see `cardArt`. */
      imageUrl: cardArt(printing?.imageUrl, byCard.get(row.card_id) ?? [], card.name),
      printingLabel:
        row.printing_id && printing ? printingLabel(printing, card.name) : null,
    });
  }
  return facts;
}

async function binderRow(ownerId: string, binderId: string): Promise<BinderRow | null> {
  if (!isSupabaseConfigured()) return null;
  const { data, error } = await getSupabaseAdmin()
    .from("binders")
    .select("*")
    .eq("id", binderId)
    .eq("player_id", ownerId)
    .maybeSingle();
  if (error) {
    console.error("Could not read the binder", error);
    return null;
  }
  return data as BinderRow | null;
}

async function binderRows(ownerId: string): Promise<BinderRow[]> {
  if (!isSupabaseConfigured()) return [];
  const { data, error } = await getSupabaseAdmin()
    .from("binders")
    .select("*")
    .eq("player_id", ownerId)
    .order("position")
    .order("created_at");
  if (error) {
    console.error("Could not list the binders", error);
    return [];
  }
  return (data ?? []) as BinderRow[];
}

async function cardRows(binderId: string): Promise<BinderCardRow[]> {
  const { data, error } = await getSupabaseAdmin()
    .from("binder_cards")
    .select("*")
    .eq("binder_id", binderId);
  if (error) {
    console.error("Could not read the binder's cards", error);
    return [];
  }
  return (data ?? []) as BinderCardRow[];
}

function coverOf(row: BinderRow): BinderCoverId {
  return isBinderCover(row.cover) ? row.cover : DEFAULT_BINDER_COVER;
}

async function assemble(
  row: BinderRow,
  name: string,
  viewerId: string | null,
  /** A Night's attendee looking at a binder its owner chose to show them. */
  sharedForNight = false,
): Promise<Binder | null> {
  const yours = viewerId === row.player_id;
  if (!yours && !shownToOthers(row) && !sharedForNight) return null;
  const [rows, wanted] = await Promise.all([
    cardRows(row.id),
    yours ? Promise.resolve(new Set<string>()) : wantedCardIds(viewerId),
  ]);
  const facts = await factsFor(rows);
  const ordered = inOwnerOrder(rows);
  const pocketOf = pocketsFor(ordered);
  const cards: BinderCard[] = ordered.map((card) => {
    const fact = facts.get(card.id);
    return {
      entryId: card.id,
      printingId: card.printing_id,
      pocket: pocketOf.get(card.id) ?? 0,
      cardId: card.card_id,
      name: fact?.name ?? "Unknown card",
      number: fact?.number ?? "",
      imageUrl: fact?.imageUrl ?? null,
      printingLabel: fact?.printingLabel ?? null,
      quantity: card.quantity,
      note: card.note,
      onYourHunt: wanted.has(card.card_id),
    };
  });
  return {
    id: row.id,
    name: row.name,
    forTrade: row.for_trade,
    isPublic: shownToOthers(row),
    ownerId: row.player_id,
    ownerName: name,
    yours,
    layout: DEFAULT_BINDER_LAYOUT,
    cover: coverOf(row),
    cards: [...cards].sort((a, b) => a.pocket - b.pocket),
    shareCode: row.share_code ?? null,
    count: cards.length,
    onYourHunts: cards.filter((card) => card.onYourHunt).length,
    isDefault: false,
  };
}

/**
 * A binder, for whoever is looking. Null when the owner has no
 * account, the binder does not exist, or it is private and the viewer
 * is not the owner.
 */
export async function readBinder(
  ownerId: string,
  viewerId: string | null,
  binderId: string,
): Promise<Binder | null> {
  const [name, row] = await Promise.all([
    ownerName(ownerId),
    binderRow(ownerId, binderId),
  ]);
  if (!name || !row) return null;
  const binder = await assemble(row, name, viewerId);
  if (!binder || !row.for_trade) return binder;
  return {
    ...binder,
    isDefault: defaultTradeBinderId(await binderRows(ownerId)) === row.id,
  };
}

/**
 * A binder brought to a Night, for an attendee the Night's rules have
 * already let in (`broughtVisible`). The one door past a binder's
 * privacy, and only `night-binders.ts` opens it: the owner's choice to
 * show a private binder to one Night's attendees, until it ends.
 */
export async function readBinderForNight(
  ownerId: string,
  viewerId: string | null,
  binderId: string,
): Promise<Binder | null> {
  const [name, row] = await Promise.all([
    ownerName(ownerId),
    binderRow(ownerId, binderId),
  ]);
  if (!name || !row) return null;
  return assemble(row, name, viewerId, true);
}

/** Letters and digits nobody misreads: no 0/o, 1/l/i. */
const SHARE_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";
const SHARE_CODE = /^[a-z0-9]{6,12}$/;

/** A fresh short-link code, eight characters. */
export function newShareCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  return Array.from(bytes, (byte) => SHARE_ALPHABET[byte % SHARE_ALPHABET.length]).join(
    "",
  );
}

/**
 * The binder a share link names: its short code (cardflare.gg/b/k7qm2xpa)
 * or, for the links shared before codes, its id. Null when neither
 * matches a binder.
 */
export async function binderIdFromLink(raw: string): Promise<string | null> {
  if (!isSupabaseConfigured()) return null;
  const value = raw.trim().toLowerCase();
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(value)) {
    return value;
  }
  if (!SHARE_CODE.test(value)) return null;
  const { data } = await getSupabaseAdmin()
    .from("binders")
    .select("id")
    .eq("share_code", value)
    .maybeSingle();
  return data?.id ?? null;
}

/**
 * Whose binder this is, from its id alone: the share link
 * (cardflare.gg/b/<id>) carries nothing else. Null when there is no such
 * binder. Says nothing about whether the viewer may open it; `readBinder`
 * still decides that.
 */
export async function binderOwner(binderId: string): Promise<string | null> {
  if (!isSupabaseConfigured()) return null;
  const { data } = await getSupabaseAdmin()
    .from("binders")
    .select("player_id")
    .eq("id", binderId)
    .maybeSingle();
  return data?.player_id ?? null;
}

/**
 * Every binder the viewer may open, in the owner's order. A visitor
 * sees only the ones up for trade; the owner sees all of theirs.
 */
export async function listBinders(
  ownerId: string,
  viewerId: string | null,
): Promise<BinderSummary[]> {
  const [name, read] = await Promise.all([ownerName(ownerId), binderRows(ownerId)]);
  if (!name) return [];
  const yours = viewerId === ownerId;
  const rows = yours ? await withTradeBinder(ownerId, read) : read;
  const visible = rows.filter((row) => yours || shownToOthers(row));
  if (visible.length === 0) return [];

  /*
   * A summary is a count and a hunt tally, so it is read as one: the
   * card ids of every visible binder in a single (paged) query and the
   * viewer's wants once, rather than building every binder in full —
   * names, printings and art for cards nobody is about to see.
   */
  const [cards, wanted] = await Promise.all([
    binderCardIds(visible.map((row) => row.id)),
    yours ? Promise.resolve(new Set<string>()) : wantedCardIds(viewerId),
  ]);
  const defaultId = defaultTradeBinderId(rows);
  const summaries = summarizeBinders(visible, cards, wanted).map((summary) => ({
    ...summary,
    isDefault: summary.id === defaultId,
  }));
  /* An empty binder up for trade is nothing to show anybody else: the
     Trades binder every account has would otherwise read "0 cards" on
     every profile. */
  return yours
    ? summaries
    : summaries.filter((summary) => summary.count > 0 || !summary.forTrade);
}

/** Every card id in these binders, by binder. Paged past the row limit. */
async function binderCardIds(
  binderIds: string[],
): Promise<{ binder_id: string; card_id: string }[]> {
  const admin = getSupabaseAdmin();
  const PAGE = 1000;
  const all: { binder_id: string; card_id: string }[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await admin
      .from("binder_cards")
      .select("binder_id, card_id")
      .in("binder_id", binderIds)
      .order("id")
      .range(from, from + PAGE - 1);
    if (error) {
      console.error("Could not count the binders' cards", error);
      return all;
    }
    all.push(...(data ?? []));
    if ((data ?? []).length < PAGE) return all;
  }
}

/** The summaries, in the binders' own order, from their card ids. */
export function summarizeBinders(
  rows: Pick<BinderRow, "id" | "name" | "for_trade" | "is_public" | "cover">[],
  cards: { binder_id: string; card_id: string }[],
  wanted: Set<string>,
): BinderSummary[] {
  const counts = new Map<string, { count: number; onYourHunts: number }>();
  for (const card of cards) {
    const tally = counts.get(card.binder_id) ?? { count: 0, onYourHunts: 0 };
    tally.count += 1;
    if (wanted.has(card.card_id)) tally.onYourHunts += 1;
    counts.set(card.binder_id, tally);
  }
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    isDefault: false,
    forTrade: row.for_trade,
    isPublic: shownToOthers(row),
    count: counts.get(row.id)?.count ?? 0,
    layout: DEFAULT_BINDER_LAYOUT,
    cover: isBinderCover(row.cover) ? row.cover : DEFAULT_BINDER_COVER,
    onYourHunts: counts.get(row.id)?.onYourHunts ?? 0,
  }));
}

/**
 * The owner's first binder up for trade, for the app build that still
 * asks for "the" trade binder. Null when none is up.
 */
export async function firstTradeBinderId(ownerId: string): Promise<string | null> {
  const rows = await binderRows(ownerId);
  return rows.find((row) => row.for_trade)?.id ?? null;
}

/* ------------------------------------------------------------------ */
/* The Have list, derived                                              */
/* ------------------------------------------------------------------ */

/**
 * Brings one card's Have list row in step with the binders: on the
 * list, marked available, when any binder up for trade holds it; off
 * the list otherwise. Called after every write that could change the
 * answer, for exactly the cards it could change.
 */
async function syncTradeCard(
  playerId: string,
  displayName: string,
  cardId: string,
  printingId: string | null,
): Promise<void> {
  if (!isSupabaseConfigured()) return;
  const admin = getSupabaseAdmin();
  /* Two reads rather than an embed: the hand-kept types declare no
     relationships, so an embed would type as never. */
  const { data: up } = await admin
    .from("binders")
    .select("id")
    .eq("player_id", playerId)
    .eq("for_trade", true);
  const upIds = (up ?? []).map((row) => row.id);
  let quantity = 0;
  if (upIds.length > 0) {
    let held = admin
      .from("binder_cards")
      .select("binder_id, quantity")
      .in("binder_id", upIds)
      .eq("card_id", cardId);
    held = printingId
      ? held.eq("printing_id", printingId)
      : held.is("printing_id", null);
    const { data } = await held;
    /* A binder's copies are every pocket holding the card, added up; across
       binders up for trade, the most any one holds, as before pockets could
       repeat a card. */
    const byBinder = new Map<string, number>();
    for (const row of data ?? []) {
      byBinder.set(row.binder_id, (byBinder.get(row.binder_id) ?? 0) + row.quantity);
    }
    quantity = Math.min(99, Math.max(0, ...byBinder.values()));
  }

  if (quantity > 0) {
    const session = await binderSessionFor(playerId, displayName, true);
    if (!session) return;
    await addToBinder(session.id, {
      cardId,
      printingId,
      quantity,
      note: null,
      deckLabel: null,
    });
    let mark = admin
      .from("player_cards")
      .update({ local_trade: true, quantity })
      .eq("player_session_id", session.id)
      .eq("card_id", cardId);
    mark = printingId
      ? mark.eq("printing_id", printingId)
      : mark.is("printing_id", null);
    await mark;
    afterResponse(() => afterHolderChanged(playerId, cardId));
    return;
  }

  const session = await binderSessionFor(playerId, displayName, false);
  if (!session) return;
  const entries = (await listBinder(session.id)).filter(
    (entry) => entry.cardId === cardId && entry.printingId === printingId,
  );
  for (const entry of entries) await removeFromBinder(entry.id, session.id);
}

/**
 * Every copy of one card in the owner's binders up for trade, binder by
 * binder in the owner's order: what a logged "gave" takes copies from.
 */
export async function tradeHoldings(
  playerId: string,
  cardId: string,
): Promise<
  { binderId: string; cardId: string; printingId: string | null; quantity: number }[]
> {
  if (!isSupabaseConfigured()) return [];
  const up = (await binderRows(playerId)).filter((row) => row.for_trade);
  if (up.length === 0) return [];
  const { data, error } = await getSupabaseAdmin()
    .from("binder_cards")
    .select("binder_id, card_id, printing_id, quantity")
    .in(
      "binder_id",
      up.map((row) => row.id),
    )
    .eq("card_id", cardId);
  if (error) {
    console.error("Could not read the card's binder copies", error);
    return [];
  }
  const order = new Map(up.map((row, index) => [row.id, index]));
  /* One line per binder and printing, every pocket of it added up: a
     binder may hold the same card in several pockets. */
  const lines = new Map<
    string,
    { binderId: string; cardId: string; printingId: string | null; quantity: number }
  >();
  for (const row of data ?? []) {
    const key = `${row.binder_id}:${row.printing_id ?? ""}`;
    const line = lines.get(key);
    if (line) line.quantity += row.quantity;
    else
      lines.set(key, {
        binderId: row.binder_id,
        cardId: row.card_id,
        printingId: row.printing_id,
        quantity: row.quantity,
      });
  }
  return [...lines.values()].sort(
    (a, b) => (order.get(a.binderId) ?? 0) - (order.get(b.binderId) ?? 0),
  );
}

/**
 * Moves one card in one of the owner's binders by a delta, in a single
 * statement (`binder_card_adjust`): copies are added to the count that
 * is there, or taken off it, and the card leaves the binder only at
 * zero. Returns the change actually made, which the 99-copy and
 * 200-card caps can make smaller than asked. The Have list follows.
 */
export async function adjustBinderCard(
  playerId: string,
  displayName: string,
  change: {
    binderId: string;
    cardId: string;
    printingId: string | null;
    delta: number;
  },
): Promise<number> {
  if (!isSupabaseConfigured() || change.delta === 0) return 0;
  const row = await binderRow(playerId, change.binderId);
  if (!row) return 0;
  const { data, error } = await getSupabaseAdmin().rpc("binder_card_adjust", {
    p_binder: change.binderId,
    p_card: change.cardId,
    p_printing: change.printingId,
    p_delta: Math.round(change.delta),
  });
  if (error) {
    console.error("Could not move the binder card", error);
    return 0;
  }
  const applied = typeof data === "number" ? data : 0;
  if (applied !== 0 && row.for_trade) {
    await syncTradeCard(playerId, displayName, change.cardId, change.printingId);
  }
  return applied;
}

/**
 * The binder a card that came in by trade goes into: the owner's first
 * binder up for trade, or a new "Trade binder" when none is up.
 */
export async function tradeBinderFor(playerId: string): Promise<string | null> {
  const existing = await firstTradeBinderId(playerId);
  if (existing) return existing;
  const made = await createBinder(playerId, {
    name: FIRST_BINDER_NAME,
    forTrade: true,
  });
  return made.ok ? made.id : null;
}

/** Every card of one binder, brought in step: after a toggle or a delete. */
async function syncTradeBinderCards(
  playerId: string,
  displayName: string,
  rows: Pick<BinderCardRow, "card_id" | "printing_id">[],
): Promise<void> {
  const seen = new Set<string>();
  for (const row of rows) {
    const key = `${row.card_id}:${row.printing_id ?? ""}`;
    if (seen.has(key)) continue;
    seen.add(key);
    await syncTradeCard(playerId, displayName, row.card_id, row.printing_id);
  }
}

/* ------------------------------------------------------------------ */
/* Writes                                                              */
/* ------------------------------------------------------------------ */

function cleanName(name: string): string | null {
  const trimmed = name.replace(/\s+/g, " ").trim();
  if (trimmed.length === 0 || trimmed.length > BINDER_NAME_MAX) return null;
  return trimmed;
}

/** A new binder, last in the row. Private unless asked for. */
export async function createBinder(
  playerId: string,
  input: {
    name: string;
    cover?: BinderCoverId;
    forTrade?: boolean;
    isPublic?: boolean;
  },
): Promise<
  { ok: true; id: string } | { ok: false; reason: "at-cap" | "invalid" | "unavailable" }
> {
  if (!isSupabaseConfigured()) return { ok: false, reason: "unavailable" };
  const name = cleanName(input.name);
  if (!name) return { ok: false, reason: "invalid" };
  const admin = getSupabaseAdmin();
  const { count } = await admin
    .from("binders")
    .select("id", { count: "exact", head: true })
    .eq("player_id", playerId);
  if ((count ?? 0) >= MAX_BINDERS) return { ok: false, reason: "at-cap" };
  const forTrade = input.forTrade === true;
  const insert = () =>
    admin
      .from("binders")
      .insert({
        player_id: playerId,
        name,
        cover:
          input.cover && isBinderCover(input.cover)
            ? input.cover
            : DEFAULT_BINDER_COVER,
        layout: DEFAULT_BINDER_LAYOUT,
        is_public: forTrade || input.isPublic === true,
        for_trade: forTrade,
        position: count ?? 0,
        share_code: newShareCode(),
      })
      .select("id")
      .single();
  let { data, error } = await insert();
  /* A share code that happened to exist already: draw another. */
  if (error?.code === "23505") ({ data, error } = await insert());
  if (error || !data) {
    console.error("Could not create the binder", error);
    return { ok: false, reason: "unavailable" };
  }
  return { ok: true, id: data.id };
}

/** A binder and its cards, gone; its cards leave the Have list with it. */
export async function deleteBinder(
  playerId: string,
  displayName: string,
  binderId: string,
): Promise<BinderWriteResult> {
  if (!isSupabaseConfigured()) return { ok: false, reason: "unavailable" };
  const row = await binderRow(playerId, binderId);
  if (!row) return { ok: false, reason: "not-yours" };
  /* The Trades binder stays: emptied, renamed, recovered, never deleted. */
  if (row.for_trade && defaultTradeBinderId(await binderRows(playerId)) === row.id) {
    return { ok: false, reason: "default-trade" };
  }
  const cards = row.for_trade ? await cardRows(binderId) : [];
  const { error } = await getSupabaseAdmin()
    .from("binders")
    .delete()
    .eq("id", binderId)
    .eq("player_id", playerId);
  if (error) {
    console.error("Could not delete the binder", error);
    return { ok: false, reason: "unavailable" };
  }
  await syncTradeBinderCards(playerId, displayName, cards);
  return { ok: true };
}

/** Writes the settings the owner changed, and nothing else. */
export async function saveBinderSettings(
  playerId: string,
  displayName: string,
  patch: BinderSettingsPatch,
  binderId: string,
): Promise<BinderWriteResult> {
  if (!isSupabaseConfigured()) return { ok: false, reason: "unavailable" };
  const before = await binderRow(playerId, binderId);
  if (!before) return { ok: false, reason: "not-yours" };
  const row: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (patch.name !== undefined) {
    const name = cleanName(patch.name);
    if (!name) return { ok: false, reason: "invalid" };
    row.name = name;
  }
  if (patch.cover !== undefined && isBinderCover(patch.cover)) row.cover = patch.cover;
  /* For trade is public, and private is not for trade: whichever the
     owner just turned, the other follows. */
  let forTrade = patch.forTrade ?? before.for_trade;
  let isPublic = patch.isPublic ?? before.is_public;
  if (patch.isPublic === false) forTrade = false;
  /* The Trades binder is always for trade, so always public too. */
  if (
    before.for_trade &&
    !forTrade &&
    defaultTradeBinderId(await binderRows(playerId)) === before.id
  ) {
    return { ok: false, reason: "default-trade" };
  }
  if (forTrade) isPublic = true;
  if (forTrade !== before.for_trade) row.for_trade = forTrade;
  if (isPublic !== before.is_public) row.is_public = isPublic;
  const { error } = await getSupabaseAdmin()
    .from("binders")
    .update(row as never)
    .eq("id", binderId)
    .eq("player_id", playerId);
  if (error) {
    console.error("Could not save the binder settings", error);
    return { ok: false, reason: "unavailable" };
  }
  if (forTrade !== before.for_trade) {
    await syncTradeBinderCards(playerId, displayName, await cardRows(binderId));
  }
  return { ok: true };
}

/** One card to put in a binder, from the picker or a pasted list. */
export interface BinderAddItem {
  cardId: string;
  printingId: string | null;
  quantity: number;
}

export type BinderAddResult =
  | {
      ok: true;
      /** New pockets filled. */
      added: number;
      /** Cards already in the binder whose count went up instead. */
      merged: number;
      /** Left out because the binder was full. */
      skipped: number;
      /** The pocket the first new card went into, or null when none did. */
      firstPocket: number | null;
    }
  | { ok: false; reason: "at-cap" | "unavailable" | "not-yours" };

/**
 * Puts cards in a binder at once, the way the Flare picker posts them.
 *
 * The first new card goes in the pocket the owner tapped, or the first
 * empty one after it; the rest follow into the next empty pockets.
 * Without a pocket they go after the last card, the way you would slide
 * new cards into the back of a binder. A card already in the binder takes
 * a pocket of its own all the same: the founder (2026-10-13), "two
 * identical cards in different physical pockets must appear in two
 * separate digital pockets." The copies picked together in one go stay
 * one pocket's stack, as the picker's count says. In a binder up for
 * trade, the Have list follows at once.
 */
export async function addBinderCards(
  playerId: string,
  displayName: string,
  binderId: string,
  items: BinderAddItem[],
  startPocket: number | null = null,
): Promise<BinderAddResult> {
  if (!isSupabaseConfigured()) return { ok: false, reason: "unavailable" };
  const row = await binderRow(playerId, binderId);
  if (!row) return { ok: false, reason: "not-yours" };
  const admin = getSupabaseAdmin();

  const rows = await cardRows(binderId);
  const pockets = pocketsFor(inOwnerOrder(rows));
  const taken = new Set(pockets.values());
  const keyOf = (cardId: string, printingId: string | null) =>
    `${cardId}:${printingId ?? ""}`;

  /* The same card twice in one batch is one line with both counts. */
  const lines = new Map<string, BinderAddItem>();
  for (const item of items) {
    const key = keyOf(item.cardId, item.printingId);
    const before = lines.get(key);
    lines.set(key, {
      ...item,
      quantity: Math.min(
        99,
        (before?.quantity ?? 0) + Math.max(1, Math.round(item.quantity)),
      ),
    });
  }

  const last = taken.size > 0 ? Math.max(...taken) : -1;
  let cursor = startPocket ?? last + 1;
  let room = MAX_BINDER_CARDS - rows.length;
  /* Always 0 now that a card already in the binder takes its own pocket. */
  const merged = 0;
  let skipped = 0;
  let firstPocket: number | null = null;
  const inserts: {
    binder_id: string;
    card_id: string;
    printing_id: string | null;
    quantity: number;
    position: number;
  }[] = [];
  const touched: BinderAddItem[] = [];

  for (const item of lines.values()) {
    const pocket = room > 0 ? nextFreePocket(taken, cursor) : null;
    if (pocket === null) {
      skipped += 1;
      continue;
    }
    taken.add(pocket);
    cursor = pocket + 1;
    room -= 1;
    if (firstPocket === null) firstPocket = pocket;
    inserts.push({
      binder_id: binderId,
      card_id: item.cardId,
      printing_id: item.printingId,
      quantity: item.quantity,
      position: pocket,
    });
    touched.push(item);
  }

  if (inserts.length > 0) {
    const { error } = await admin.from("binder_cards").insert(inserts);
    if (error) {
      console.error("Could not add to the binder", error);
      return { ok: false, reason: "unavailable" };
    }
  }

  if (row.for_trade) {
    for (const item of touched) {
      await syncTradeCard(playerId, displayName, item.cardId, item.printingId);
    }
  }

  if (inserts.length === 0 && merged === 0 && skipped > 0) {
    return { ok: false, reason: "at-cap" };
  }
  return { ok: true, added: inserts.length, merged, skipped, firstPocket };
}

/** One scanned card for one exact pocket. */
export interface BinderPlacement {
  pocket: number;
  cardId: string;
  printingId: string | null;
}

export type BinderPlaceResult =
  | {
      ok: true;
      /** Cards put in their own pocket. */
      added: number;
      /** Cards already in the binder, or twice on the pages: counted up. */
      merged: number;
      /** Left out because their pocket already held a card. */
      occupied: number;
      /** Cards moved aside (to the back of the binder) for the scan. */
      displaced: number;
      /** Already in that very pocket, so left as they were. */
      unchanged: number;
      /** Left out because the binder was full. */
      skipped: number;
      /** The first pocket filled, or null when none was. */
      firstPocket: number | null;
    }
  /** Pockets the scan would land on already hold other cards. Nothing changed. */
  | { ok: false; reason: "occupied"; pockets: number[] }
  | { ok: false; reason: "unavailable" | "not-yours" };

/**
 * What to do when a scanned card's pocket already holds a different card:
 * "skip" leaves the scanned card out (what builds from before the second
 * scanner send), "ask" changes nothing and says which pockets are full so
 * the player can choose, and "replace" moves the cards there aside (kept
 * in the binder, unplaced) once the player has said so.
 */
export type PlaceMode = "skip" | "ask" | "replace";

/**
 * Scanned pages into a binder, each card in the very pocket it sat in.
 *
 * The founder: "it auto fills in an actual binder, with the exact same
 * location the cards were in in their binder", and (2026-10-13) "Never
 * overwrite an existing binder page without the user's explicit
 * confirmation ... make page imports atomic." So the placing happens in
 * one database transaction (binder_place_scanned): a failure part way
 * places nothing, and a placement retried under the same key replays its
 * first answer rather than counting every card up again. A binder keeps
 * one pocket per card and printing, as it always has, so a card already
 * in the binder, or two copies on the pages, counts up in the first
 * pocket instead of taking a second.
 */
export async function placeBinderPages(
  playerId: string,
  displayName: string,
  binderId: string,
  placements: BinderPlacement[],
  options: { mode?: PlaceMode; key?: string } = {},
): Promise<BinderPlaceResult> {
  if (!isSupabaseConfigured()) return { ok: false, reason: "unavailable" };
  const row = await binderRow(playerId, binderId);
  if (!row) return { ok: false, reason: "not-yours" };

  /* Each pocket once: the first card named for it. */
  const seen = new Set<number>();
  const cards = [...placements]
    .sort((a, b) => a.pocket - b.pocket)
    .filter((placement) => {
      if (seen.has(placement.pocket)) return false;
      seen.add(placement.pocket);
      return true;
    })
    .map((placement) => ({
      pocket: placement.pocket,
      card_id: placement.cardId,
      printing_id: placement.printingId,
    }));

  const { data, error } = await getSupabaseAdmin().rpc("binder_place_scanned", {
    p_binder: binderId,
    p_cards: cards,
    p_mode: options.mode ?? "skip",
    p_key: options.key ?? null,
  });
  if (error || !data) {
    console.error("Could not place scanned pages", error);
    return { ok: false, reason: "unavailable" };
  }
  const result = data as {
    ok: boolean;
    reason?: string;
    pockets?: number[];
    added?: number;
    merged?: number;
    occupied?: number;
    displaced?: number;
    unchanged?: number;
    skipped?: number;
    first_pocket?: number | null;
    touched?: { card_id: string; printing_id: string | null }[];
    replayed?: boolean;
  };
  if (!result.ok) {
    return result.reason === "occupied"
      ? { ok: false, reason: "occupied", pockets: result.pockets ?? [] }
      : { ok: false, reason: "unavailable" };
  }

  /* The Have list follows a binder up for trade: derived, and safe to
     run again, so it stays outside the transaction. Not on a replay. */
  if (row.for_trade && !result.replayed) {
    const done = new Set<string>();
    for (const item of result.touched ?? []) {
      const key = `${item.card_id}:${item.printing_id ?? ""}`;
      if (done.has(key)) continue;
      done.add(key);
      await syncTradeCard(playerId, displayName, item.card_id, item.printing_id);
    }
  }

  return {
    ok: true,
    added: result.added ?? 0,
    merged: result.merged ?? 0,
    occupied: result.occupied ?? 0,
    displaced: result.displaced ?? 0,
    unchanged: result.unchanged ?? 0,
    skipped: result.skipped ?? 0,
    firstPocket: result.first_pocket ?? null,
  };
}

/** Adds one card, after the last one: what the builds before pockets send. */
export async function addBinderCard(
  playerId: string,
  displayName: string,
  input: Pick<AddEntryInput, "cardId" | "printingId" | "quantity">,
  binderId: string,
): Promise<BinderWriteResult> {
  const result = await addBinderCards(playerId, displayName, binderId, [
    {
      cardId: input.cardId,
      printingId: input.printingId ?? null,
      quantity: input.quantity ?? 1,
    },
  ]);
  return result.ok ? { ok: true } : { ok: false, reason: result.reason };
}

/**
 * Moves one card to a pocket, in one database call: an empty pocket
 * takes it, a full one slides the run of cards from there along to the
 * next gap (`binder_place_card`). Never a swap, never a lost card.
 */
export async function placeBinderCard(
  playerId: string,
  binderId: string,
  entryId: string,
  pocket: number,
): Promise<BinderWriteResult> {
  if (!isSupabaseConfigured()) return { ok: false, reason: "unavailable" };
  if (!Number.isInteger(pocket) || pocket < 0 || pocket > LAST_POCKET) {
    return { ok: false, reason: "invalid" };
  }
  const row = await binderRow(playerId, binderId);
  if (!row) return { ok: false, reason: "not-yours" };
  const { error } = await getSupabaseAdmin().rpc("binder_place_card", {
    p_binder: binderId,
    p_entry: entryId,
    p_pocket: pocket,
  });
  if (error) {
    console.error("Could not move the binder card", error);
    return { ok: false, reason: "not-yours" };
  }
  return { ok: true };
}

/** Removes one of the owner's own cards. Somebody else's id is refused. */
export async function removeBinderCard(
  playerId: string,
  displayName: string,
  entryId: string,
  binderId: string,
): Promise<BinderWriteResult> {
  if (!isSupabaseConfigured()) return { ok: false, reason: "unavailable" };
  const row = await binderRow(playerId, binderId);
  if (!row) return { ok: false, reason: "not-yours" };
  const admin = getSupabaseAdmin();
  const { data: entry } = await admin
    .from("binder_cards")
    .select("card_id, printing_id")
    .eq("id", entryId)
    .eq("binder_id", binderId)
    .maybeSingle();
  if (!entry) return { ok: false, reason: "not-yours" };
  const { error } = await admin
    .from("binder_cards")
    .delete()
    .eq("id", entryId)
    .eq("binder_id", binderId);
  if (error) {
    console.error("Could not remove a card from the binder", error);
    return { ok: false, reason: "unavailable" };
  }
  if (row.for_trade)
    await syncTradeCard(playerId, displayName, entry.card_id, entry.printing_id);
  return { ok: true };
}

/**
 * How many copies sit in one pocket (founder, 2026-12-04: "should have a
 * way to lessen quantity inside binders too"). The owner sets it from
 * the card's large view, 1 to 99; taking a card out is still Remove. A
 * trade takes only the copies traded (binder_card_adjust), so a pocket
 * of three Luffys reads two after one goes. Answers the count stored.
 */
export async function setBinderCardQuantity(
  playerId: string,
  displayName: string,
  entryId: string,
  binderId: string,
  quantity: number,
): Promise<
  { ok: true; quantity: number } | { ok: false; reason: "not-yours" | "unavailable" }
> {
  if (!isSupabaseConfigured()) return { ok: false, reason: "unavailable" };
  const row = await binderRow(playerId, binderId);
  if (!row) return { ok: false, reason: "not-yours" };
  const copies = Math.min(99, Math.max(1, Math.round(quantity)));
  const { data, error } = await getSupabaseAdmin()
    .from("binder_cards")
    .update({ quantity: copies })
    .eq("id", entryId)
    .eq("binder_id", binderId)
    .select("card_id, printing_id")
    .maybeSingle();
  if (error) {
    console.error("Could not change the pocket's copies", error);
    return { ok: false, reason: "unavailable" };
  }
  if (!data) return { ok: false, reason: "not-yours" };
  if (row.for_trade)
    await syncTradeCard(playerId, displayName, data.card_id, data.printing_id);
  return { ok: true, quantity: copies };
}

/**
 * The owner's new order, pocket by pocket: position 0 for the first id
 * and so on. Ids that are not the binder's are ignored, and a card the
 * list left out keeps a place after the listed ones, so a reorder sent
 * from a stale screen cannot lose a card.
 */
export async function saveBinderOrder(
  playerId: string,
  entryIds: string[],
  binderId: string,
): Promise<BinderWriteResult> {
  if (!isSupabaseConfigured()) return { ok: false, reason: "unavailable" };
  const row = await binderRow(playerId, binderId);
  if (!row) return { ok: false, reason: "not-yours" };
  const own = (await cardRows(binderId)).map((card) => ({
    id: card.id,
    position: card.position,
  }));
  const ownIds = new Set(own.map((entry) => entry.id));
  const placed = entryIds.filter(
    (id, index) => ownIds.has(id) && entryIds.indexOf(id) === index,
  );
  /* One statement, so the one-card-per-pocket rule is checked once. */
  const { error } = await getSupabaseAdmin().rpc("binder_save_order", {
    p_binder: binderId,
    p_ids: placed,
  });
  if (error) {
    console.error("Could not save the binder order", error);
    return { ok: false, reason: "unavailable" };
  }
  return { ok: true };
}
