import "server-only";

import { avatarSrc } from "@/lib/players/profile-image";
import { storePagePosts, type StorePostItem } from "@/lib/feed/repository";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase/admin";

/**
 * The rest of a store's page (2026-12-01). The founder: "click on dragon's
 * lair ... and see a fully fleshed out page. maybe tabs for events and the
 * feed?", then yes to: a stats line, Events · Posts · About, past nights,
 * and regulars as the people you follow plus a count.
 *
 * Every number is counted, never estimated, and the page hides one under
 * `STAT_FLOOR` (store-page-copy.ts) so a new shop never reads "0 trades".
 */

export interface StorePageStats {
  /** Players who follow it (their locals). */
  followers: number;
  /** Trades confirmed in its rooms. */
  trades: number;
  /** Nights it has run. */
  nights: number;
}

export interface StoreRegular {
  playerId: string;
  displayName: string;
  avatarUrl: string | null;
}

export interface PastNight {
  eventId: string;
  name: string;
  startsAt: string;
}

export interface StorePageExtras {
  stats: StorePageStats;
  /** People the viewer follows who call it their local, and how many do in all. */
  regulars: { faces: StoreRegular[]; total: number };
  past: PastNight[];
  posts: StorePostItem[];
}

const EMPTY: StorePageExtras = {
  stats: { followers: 0, trades: 0, nights: 0 },
  regulars: { faces: [], total: 0 },
  past: [],
  posts: [],
};

const PAST_SHOWN = 6;
const FACES_SHOWN = 6;

export async function storePageExtras(
  storeId: string,
  viewerId: string | null,
): Promise<StorePageExtras> {
  if (!isSupabaseConfigured()) return EMPTY;
  const admin = getSupabaseAdmin();
  const nowIso = new Date().toISOString();

  try {
    const [followers, events, past, posts, follows] = await Promise.all([
      admin
        .from("player_locals")
        .select("player_id", { count: "exact", head: true })
        .eq("store_id", storeId),
      admin
        .from("events")
        .select("id")
        .eq("store_id", storeId)
        .is("cancelled_at", null)
        .lt("starts_at", nowIso),
      admin
        .from("events")
        .select("id, name, starts_at")
        .eq("store_id", storeId)
        .is("cancelled_at", null)
        .lt("starts_at", nowIso)
        .order("starts_at", { ascending: false })
        .limit(PAST_SHOWN),
      storePagePosts(storeId, viewerId),
      viewerId
        ? admin.from("player_follows").select("followed_id").eq("follower_id", viewerId)
        : Promise.resolve({ data: [] as { followed_id: string }[], error: null }),
    ]);

    const ranIds = (events.data ?? []).map((row) => row.id);
    const trades = ranIds.length
      ? await admin
          .from("trades")
          .select("id", { count: "exact", head: true })
          .in("event_id", ranIds)
      : { count: 0 };

    /* Regulars: only people the viewer already follows get a face. */
    const followed = (follows.data ?? []).map((row) => row.followed_id);
    let faces: StoreRegular[] = [];
    if (followed.length > 0) {
      const { data: locals } = await admin
        .from("player_locals")
        .select("player_id")
        .eq("store_id", storeId)
        .in("player_id", followed)
        .limit(FACES_SHOWN);
      const ids = (locals ?? []).map((row) => row.player_id);
      if (ids.length > 0) {
        const { data: players } = await admin
          .from("players")
          .select("id, display_name, avatar_url")
          .in("id", ids);
        faces = (players ?? []).map((row) => ({
          playerId: row.id,
          displayName: row.display_name,
          avatarUrl: avatarSrc(row.avatar_url),
        }));
      }
    }

    return {
      stats: {
        followers: followers.count ?? 0,
        trades: trades.count ?? 0,
        nights: ranIds.length,
      },
      regulars: { faces, total: followers.count ?? 0 },
      past: (past.data ?? []).map((row) => ({
        eventId: row.id,
        name: row.name,
        startsAt: row.starts_at,
      })),
      posts,
    };
  } catch (error) {
    console.error("Could not read the store page's extras", error);
    return EMPTY;
  }
}
