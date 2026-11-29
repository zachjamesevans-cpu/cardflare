import "server-only";

import { pointForPostalCode, zipsWithin, type Point } from "@/lib/geo/zip";
import { boundingBox } from "@/lib/stores/nearby";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase/admin";
import {
  activeSnapshot,
  withSnapshot,
  type Requirement,
  type Row,
  type Slice,
  type Snapshot,
  type TableSnapshot,
  type TopSlice,
} from "@/lib/supabase/snapshot";

/**
 * The Feed in one database round trip.
 *
 * The founder (2026-11-29): "it takes way too long to load. instagram is
 * loading whole pictures and it takes a tenth of the time." The Feed was
 * about eighty reads in fourteen rounds, and each round is a trip from the
 * server to the database's web API, about 200 ms apiece; the database
 * itself answered each in about a millisecond. Upgrading the database did
 * nothing, which is how we know.
 *
 * So `feed_snapshot` (supabase/migrations/20261129090000_feed_snapshot.sql)
 * gathers every row the Feed's reads can return, once, and the Feed runs
 * exactly as it always did with those reads answered in memory
 * (src/lib/supabase/snapshot.ts). Nothing in the Feed's logic changed.
 *
 * The slices below say what the SQL loaded COMPLETELY, and they must move
 * with it: a slice that claims more than the SQL loads would hide rows.
 * Claiming less only costs a trip, because a read no slice vouches for
 * goes to the database as before.
 *
 * Off switch: FEED_SNAPSHOT=off in the environment. And if the function is
 * missing or fails, the Feed is built the old way, a little slower.
 */

/** The widest Local radius (src/lib/local/shared.ts), so any reach fits. */
const WIDEST_RADIUS_MILES = 100;
/** The nearby-stores box (NEARBY_RADIUS_MILES in repository.ts). */
const STORES_RADIUS_MILES = 25;

/*
 * The viewer's ZIP, remembered between Feeds on a warm server. It only
 * decides which ZIPs the snapshot loads: if it is stale, the Feed's own
 * ZIP read is simply not covered and goes to the database, so the answer
 * is never wrong, only a round trip slower once.
 */
const POSTAL_TTL_MS = 10 * 60 * 1000;
const postalByPlayer = new Map<string, { postal: string | null; at: number }>();

/** Exactly the columns feed_snapshot loads for these two tables. */
const CARD_COLUMNS = new Set(["id", "exact_name", "canonical_card_number", "game"]);
const PRINTING_COLUMNS = new Set([
  "id",
  "card_id",
  "set_code",
  "set_name",
  "printing_label",
  "variant_type",
  "rarity",
  "printing_name",
  "is_promo",
  "image_url",
]);

interface RawSnapshot {
  at: string;
  cut: { flare: string; recent: string; notice: string };
  sets: Record<
    | "players"
    | "authors"
    | "authorSessions"
    | "held"
    | "wanted"
    | "posts"
    | "flares"
    | "cards"
    | "printings"
    | "stores"
    | "storeEvents"
    | "worn",
    string[]
  >;
  rows: Record<string, Row[]>;
}

const exact = (column: string, value: string): Requirement => ({
  column,
  kind: "exact",
  value,
});
const atLeast = (column: string, value: string): Requirement => ({
  column,
  kind: "atLeast",
  value,
});
const atMost = (column: string, value: string): Requirement => ({
  column,
  kind: "atMost",
  value,
});
const within = (
  column: string,
  values: string[],
  requires: Requirement[] = [],
): Slice => ({
  column,
  values: new Set(values),
  requires,
});

/** The coverage the SQL earned, table by table. Kept beside it on purpose. */
export function tablesFor(
  raw: RawSnapshot,
  viewer: string,
  zips: string[],
  box: number[] | null,
): Map<string, TableSnapshot> {
  const { sets, cut } = raw;
  const me = [viewer];
  const recentFlares = atLeast("created_at", cut.flare);

  const slices: Record<
    string,
    { slices: Slice[]; tops?: TopSlice[]; columns?: Set<string> }
  > = {
    players: { slices: [within("id", sets.players)] },
    player_sessions: { slices: [within("player_id", sets.players)] },
    player_equips: { slices: [within("player_id", sets.players)] },
    player_follows: { slices: [within("follower_id", me), within("followed_id", me)] },
    player_locals: { slices: [within("player_id", me)] },
    player_blocks: { slices: [within("blocker_id", me), within("blocked_id", me)] },
    player_games: { slices: [within("player_id", me)] },
    player_wants: { slices: [within("player_id", me), within("card_id", sets.held)] },
    player_cards: {
      slices: [
        within("player_session_id", sets.authorSessions),
        within("card_id", sets.wanted),
      ],
    },
    flares: {
      slices: [
        within("player_id", sets.authors, [recentFlares]),
        within("player_session_id", sets.authorSessions, [recentFlares]),
        within("posted_postal_code", zips, [recentFlares]),
        within("card_id", sets.held, [exact("status", "eq.open")]),
        within("posted_batch", sets.posts),
      ],
      tops: [
        {
          filters: ["status=eq.open"],
          time: { column: "created_at", min: cut.flare },
          order: "created_at.desc",
          limit: 120,
        },
        {
          filters: [
            "player_id=not.is.null",
            "event_id=is.null",
            "status=eq.open",
            "intent=in.(want,showcase)",
          ],
          time: { column: "created_at", min: cut.flare },
          order: "created_at.desc",
          limit: 360,
        },
      ],
    },
    flare_posts: { slices: [within("id", sets.posts)] },
    flare_post_likes: { slices: [within("post_id", sets.posts)] },
    flare_post_comments: { slices: [within("post_id", sets.posts)] },
    flare_responses: { slices: [within("flare_id", sets.flares)] },
    cards: { slices: [within("id", sets.cards)], columns: CARD_COLUMNS },
    card_printings: {
      slices: [within("id", sets.printings), within("card_id", sets.cards)],
      columns: PRINTING_COLUMNS,
    },
    stores: {
      slices: [
        within("id", sets.stores),
        {
          requires: [
            exact("listing_state", "eq.published"),
            exact("postal_code", "not.is.null"),
            exact("or", "(latitude.is.null,longitude.is.null)"),
          ],
        },
        ...(box
          ? [
              {
                requires: [
                  exact("listing_state", "eq.published"),
                  atLeast("latitude", String(box[0])),
                  atMost("latitude", String(box[1])),
                  atLeast("longitude", String(box[2])),
                  atMost("longitude", String(box[3])),
                ],
              },
            ]
          : []),
      ],
    },
    events: {
      slices: [within("store_id", sets.stores)],
      tops: [{ filters: ["status=neq.closed"], order: "starts_at.asc", limit: 200 }],
    },
    trades: {
      slices: [
        within("event_id", sets.storeEvents, [atLeast("confirmed_at", cut.recent)]),
      ],
    },
    store_posts: {
      slices: [within("store_id", sets.stores, [atLeast("published_at", cut.recent)])],
    },
    announcements: { slices: [{ requires: [atLeast("expires_at", cut.notice)] }] },
    cosmetics: { slices: [within("slug", sets.worn)] },
  };

  const tables = new Map<string, TableSnapshot>();
  for (const [name, coverage] of Object.entries(slices)) {
    tables.set(name, { rows: raw.rows[name] ?? [], ...coverage });
  }
  return tables;
}

async function postalFor(playerId: string): Promise<string | null> {
  const hit = postalByPlayer.get(playerId);
  if (hit && Date.now() - hit.at < POSTAL_TTL_MS) return hit.postal;
  const { data } = await getSupabaseAdmin()
    .from("players")
    .select("postal_code")
    .eq("id", playerId)
    .maybeSingle();
  const postal = data?.postal_code ?? null;
  postalByPlayer.set(playerId, { postal, at: Date.now() });
  return postal;
}

/** One trip for everything the Feed will read, or null to build it as before. */
export async function loadFeedSnapshot(
  playerId: string,
  device: Point | null,
): Promise<Snapshot | null> {
  if (!isSupabaseConfigured() || process.env.FEED_SNAPSHOT === "off") return null;

  try {
    const origin = device ?? pointForPostalCode(await postalFor(playerId));
    const zips = origin ? zipsWithin(origin, WIDEST_RADIUS_MILES) : [];
    const area = origin ? boundingBox(origin, STORES_RADIUS_MILES) : null;
    const box = area ? [area.minLat, area.maxLat, area.minLon, area.maxLon] : null;

    const { data, error } = await getSupabaseAdmin().rpc(
      "feed_snapshot" as never,
      { p_viewer: playerId, p_zips: zips, p_box: box } as never,
    );
    if (error || !data) {
      if (error) console.error("Could not read the Feed snapshot", error);
      return null;
    }
    const raw = data as unknown as RawSnapshot;

    /* The ZIP as of now, for next time. */
    const me = raw.rows.players?.find((row) => row.id === playerId);
    if (me && "postal_code" in me) {
      postalByPlayer.set(playerId, {
        postal: (me.postal_code as string | null) ?? null,
        at: Date.now(),
      });
    }

    return { tables: tablesFor(raw, playerId, zips, box), answered: 0, missed: [] };
  } catch (caught) {
    console.error("Could not read the Feed snapshot", caught);
    return null;
  }
}

/**
 * Runs `work` with the viewer's Feed reads answered from one snapshot.
 * Inside one already (the API route wraps the session lookup too), it
 * just runs.
 */
export async function withFeedSnapshot<T>(
  playerId: string,
  device: Point | null,
  work: () => Promise<T>,
): Promise<T> {
  if (activeSnapshot()) return work();
  const started = Date.now();
  const snapshot = await loadFeedSnapshot(playerId, device);
  if (!snapshot) return work();
  const result = await withSnapshot(snapshot, work);
  console.log(
    `Feed snapshot: ${snapshot.answered} reads answered, ${snapshot.missed.length} sent, ${Date.now() - started} ms`,
  );
  return result;
}
