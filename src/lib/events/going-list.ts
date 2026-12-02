import "server-only";

import {
  DEFAULT_BINDER_COVER,
  isBinderCover,
  type BinderCoverId,
} from "@/lib/binder/covers";
import { cardFacts } from "@/lib/feed/repository";
import { listParticipants } from "@/lib/events/participants";
import { theyHaveCounts } from "@/lib/events/night-matches";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase/admin";

/**
 * Who's going (2026-12-01). The founder: tap "14 going" and see "all
 * people that are going, their profile pic, and the binder they're
 * bringing ... should default to their trade binder for less friction".
 *
 * Nobody picks anything: the binder shown is the one they said they are
 * bringing to this night if they ever did (night_binders), otherwise
 * their first binder up for trade. A private binder never shows here.
 * People who have cards the viewer is looking for come first, then the
 * people the viewer follows, then everybody else; the viewer's own row
 * sits on top. Signed-in viewers only: the route refuses a guest, so
 * names and binders stay off the open web.
 */

/** Cards drawn on a person's binder tile. */
export const GOING_THUMBS = 4;

export interface GoingBinder {
  id: string;
  name: string;
  cover: BinderCoverId;
  count: number;
  cards: { cardId: string; cardName: string; imageUrl: string | null }[];
}

export interface GoingPerson {
  playerId: string;
  displayName: string;
  avatarUrl: string | null;
  you: boolean;
  following: boolean;
  /** Cards the viewer is looking for that they have. */
  has: number;
  binder: GoingBinder | null;
  /** Their other trade binders, for "+1 more". */
  moreBinders: number;
}

export interface GoingList {
  event: { id: string; name: string; code: string };
  people: GoingPerson[];
  /**
   * The viewer is not going: nobody is listed, only how many
   * (2026-12-01). Names beside binders, tied to a place and a time, are
   * for the people who will be there.
   */
  locked: boolean;
  count: number;
}

/** Viewer first, then matches, then follows, then the order they said Going. */
export function sortGoing(people: GoingPerson[]): GoingPerson[] {
  return people
    .map((person, index) => ({ person, index }))
    .toSorted((a, b) => {
      if (a.person.you !== b.person.you) return a.person.you ? -1 : 1;
      if (a.person.has !== b.person.has) return b.person.has - a.person.has;
      if (a.person.following !== b.person.following) return a.person.following ? -1 : 1;
      return a.index - b.index;
    })
    .map(({ person }) => person);
}

export async function goingList(
  code: string,
  viewerId: string,
): Promise<GoingList | null> {
  if (!isSupabaseConfigured()) return null;
  const admin = getSupabaseAdmin();

  const { data: event, error: eventError } = await admin
    .from("events")
    .select("id, name, join_code")
    .eq("join_code", code.toUpperCase())
    .maybeSingle();
  if (eventError) console.error("Could not read the night for Who's going", eventError);
  if (!event) return null;

  const participants = await listParticipants(event.id);
  const seen = new Set<string>();
  const accounts = participants.flatMap((row) => {
    if (!row.playerId || seen.has(row.playerId)) return [];
    seen.add(row.playerId);
    return [row];
  });
  const ids = accounts.map((row) => row.playerId as string);
  const night = {
    id: event.id,
    name: event.name,
    code: event.join_code ?? code.toUpperCase(),
  };
  if (!ids.includes(viewerId)) {
    return { event: night, people: [], locked: true, count: ids.length };
  }

  const [players, picks, trade, follows, has] = await Promise.all([
    admin.from("players").select("id, display_name, avatar_url").in("id", ids),
    admin.from("night_binders").select("player_id, binder_id").eq("event_id", event.id),
    admin
      .from("binders")
      .select("id, player_id, name, cover, is_public")
      .in("player_id", ids)
      .eq("for_trade", true)
      .order("position")
      .order("created_at"),
    admin
      .from("player_follows")
      .select("followed_id")
      .eq("follower_id", viewerId)
      .in("followed_id", ids),
    theyHaveCounts(event.id, viewerId),
  ]);
  for (const [what, result] of [
    ["players", players],
    ["picks", picks],
    ["trade binders", trade],
    ["follows", follows],
  ] as const) {
    if (result.error)
      console.error(`Who's going: could not read ${what}`, result.error);
  }

  /* Picked for this night, if they ever picked; public ones only here. */
  const pickedIds = (picks.data ?? [])
    .filter((row) => ids.includes(row.player_id))
    .map((row) => row.binder_id);
  const picked = pickedIds.length
    ? await admin
        .from("binders")
        .select("id, player_id, name, cover, is_public")
        .in("id", pickedIds)
        .eq("is_public", true)
    : {
        data: [] as {
          id: string;
          player_id: string;
          name: string;
          cover: string;
          is_public: boolean;
        }[],
      };

  type Row = { id: string; player_id: string; name: string; cover: string };
  const chosen = new Map<string, { first: Row; more: number }>();
  for (const row of picked.data ?? []) {
    const had = chosen.get(row.player_id);
    if (had) had.more += 1;
    else chosen.set(row.player_id, { first: row, more: 0 });
  }
  const tradeOf = new Map<string, Row[]>();
  for (const row of trade.data ?? []) {
    if (!row.is_public) continue;
    tradeOf.set(row.player_id, [...(tradeOf.get(row.player_id) ?? []), row]);
  }
  for (const id of ids) {
    if (chosen.has(id)) continue;
    const list = tradeOf.get(id) ?? [];
    if (list.length > 0) chosen.set(id, { first: list[0], more: list.length - 1 });
  }

  /* The shown binders' cards: a count and the first few, in pocket order. */
  const binderIds = [...chosen.values()].map((entry) => entry.first.id);
  const { data: cards, error: cardError } = binderIds.length
    ? await admin
        .from("binder_cards")
        .select("binder_id, card_id, position, created_at")
        .in("binder_id", binderIds)
    : { data: [], error: null };
  if (cardError) console.error("Who's going: could not read binder cards", cardError);
  const byBinder = new Map<
    string,
    { card_id: string; position: number | null; created_at: string }[]
  >();
  for (const row of cards ?? []) {
    byBinder.set(row.binder_id, [...(byBinder.get(row.binder_id) ?? []), row]);
  }
  for (const list of byBinder.values()) {
    list.sort(
      (a, b) =>
        (a.position ?? Number.MAX_SAFE_INTEGER) -
          (b.position ?? Number.MAX_SAFE_INTEGER) ||
        a.created_at.localeCompare(b.created_at),
    );
  }
  const thumbIds = [...byBinder.values()].flatMap((list) =>
    list.slice(0, GOING_THUMBS).map((row) => row.card_id),
  );
  const facts = await cardFacts([...new Set(thumbIds)]);

  const playerOf = new Map((players.data ?? []).map((row) => [row.id, row]));
  const followed = new Set((follows.data ?? []).map((row) => row.followed_id));

  const people = accounts.map((row): GoingPerson => {
    const id = row.playerId as string;
    const player = playerOf.get(id);
    const entry = chosen.get(id);
    const list = entry ? (byBinder.get(entry.first.id) ?? []) : [];
    return {
      playerId: id,
      displayName: player?.display_name ?? row.displayName,
      avatarUrl: player?.avatar_url ?? row.avatarUrl ?? null,
      you: id === viewerId,
      following: followed.has(id),
      has: id === viewerId ? 0 : (has[id] ?? 0),
      binder: entry
        ? {
            id: entry.first.id,
            name: entry.first.name,
            cover: isBinderCover(entry.first.cover)
              ? entry.first.cover
              : DEFAULT_BINDER_COVER,
            count: list.length,
            cards: list.slice(0, GOING_THUMBS).flatMap((card) => {
              const fact = facts.get(card.card_id);
              return fact
                ? [
                    {
                      cardId: card.card_id,
                      cardName: fact.cardName,
                      imageUrl: fact.imageUrl,
                    },
                  ]
                : [];
            }),
          }
        : null,
      moreBinders: entry?.more ?? 0,
    };
  });

  return {
    event: night,
    people: sortGoing(people),
    locked: false,
    count: people.length,
  };
}
