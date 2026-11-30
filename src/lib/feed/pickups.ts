import "server-only";

import { getSupabaseAdmin } from "@/lib/supabase/admin";

import { PICKUP_SHOWN } from "./pickup-copy";
import { socialForPosts } from "./post-queries";
import type { AddedItem, CardFacts } from "./repository";

/**
 * Pickups for the Feed: what the people you follow put in their binders,
 * one post per binder per day, with its hearts and comments. The founder
 * (2026-11-29): "chunc added eb05 manga shirahoshi to their PC binder.
 * then friends can comment like 'omg he finally got it'."
 *
 * Only binders their owner has made public: a private binder is nobody's
 * Feed. Null when binder_pickups does not exist yet, so the Feed falls
 * back to its old read until the migration has run.
 */

/** How far back a pickup stays in the Feed. */
const PICKUP_DAYS = 7;

/** At most this many pickups in one Feed. */
const PICKUP_LIMIT = 30;

type Person = {
  playerId: string;
  displayName: string;
  avatarUrl: string | null;
  frame: string | null;
  ring: string | null;
};

export async function pickupItems(
  followed: Map<string, Person>,
  wanted: Set<string>,
  viewerId: string,
  cardFacts: (ids: string[]) => Promise<Map<string, CardFacts>>,
): Promise<AddedItem[] | null> {
  const people = [...followed.keys()];
  if (people.length === 0) return [];
  const admin = getSupabaseAdmin();
  const since = new Date(Date.now() - PICKUP_DAYS * 86_400_000).toISOString();

  const { data: rows, error } = await admin
    .from("binder_pickups")
    .select("id, player_id, binder_id, card_ids, updated_at")
    .in("player_id", people)
    .gt("updated_at", since)
    .order("updated_at", { ascending: false })
    .limit(PICKUP_LIMIT);
  if (error) {
    /* 42P01: the table is not there yet. Anything else is a real
       failure, and the old read is still the right fallback. */
    if (error.code !== "42P01") console.error("Could not read pickups", error);
    return null;
  }
  if (!rows?.length) return [];

  const binderIds = [
    ...new Set(rows.flatMap((row) => (row.binder_id ? [row.binder_id] : []))),
  ];
  const tradeOwners = [
    ...new Set(rows.filter((row) => !row.binder_id).map((row) => row.player_id)),
  ];

  const [binders, trade, facts, social] = await Promise.all([
    binderIds.length > 0
      ? admin
          .from("binders")
          .select("id, name, is_public, cover, for_trade")
          .in("id", binderIds)
      : Promise.resolve({
          data: [] as {
            id: string;
            name: string;
            is_public: boolean;
            cover: string;
            for_trade: boolean;
          }[],
        }),
    tradeOwners.length > 0
      ? admin
          .from("player_binders")
          .select("player_id, is_public")
          .in("player_id", tradeOwners)
      : Promise.resolve({ data: [] as { player_id: string; is_public: boolean }[] }),
    cardFacts(rows.flatMap((row) => (row.card_ids ?? []).slice(0, PICKUP_SHOWN))),
    socialForPosts(
      rows.map((row) => row.id),
      viewerId,
    ),
  ]);

  const binderOf = new Map((binders.data ?? []).map((row) => [row.id, row]));
  const tradePublic = new Set(
    (trade.data ?? []).filter((row) => row.is_public).map((row) => row.player_id),
  );

  return rows.flatMap((row): AddedItem[] => {
    const person = followed.get(row.player_id);
    if (!person) return [];
    const binder = row.binder_id ? binderOf.get(row.binder_id) : null;
    const isPublic = row.binder_id
      ? Boolean(binder?.is_public)
      : tradePublic.has(row.player_id);
    if (!isPublic) return [];
    const cardIds: string[] = [...new Set(row.card_ids ?? [])];
    if (cardIds.length === 0) return [];
    /*
     * "You're looking for" only on a binder that is up for trade
     * (2026-11-29). A PC binder is nobody's offer: pointing at a card
     * in it sets up a "can I have it?" the owner never invited.
     */
    const forTrade = row.binder_id ? Boolean(binder?.for_trade) : true;
    const yours = (cardId: string) => forTrade && wanted.has(cardId);
    const hearts = social.get(row.id);
    return [
      {
        kind: "added",
        playerId: person.playerId,
        displayName: person.displayName,
        avatarUrl: person.avatarUrl,
        frame: person.frame,
        ring: person.ring,
        total: cardIds.length,
        onYourListCount: cardIds.filter(yours).length,
        cards: cardIds.slice(0, PICKUP_SHOWN).flatMap((cardId) => {
          const card = facts.get(cardId);
          return card ? [{ cardId, ...card, onYourList: yours(cardId) }] : [];
        }),
        postId: row.id,
        binderName: binder?.name ?? "Trade",
        binderId: row.binder_id,
        binderCover: binder?.cover ?? "charcoal",
        cardIds,
        postedAt: row.updated_at,
        likes: hearts?.likes ?? 0,
        comments: hearts?.comments ?? 0,
        liked: hearts?.liked ?? false,
      },
    ];
  });
}
