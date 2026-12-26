import "server-only";

import { milesApart, pointForPostalCode, type Point } from "@/lib/geo/zip";
import {
  FALLBACK_TIME_ZONE,
  digestCopy,
  digestKey,
  digestKeyPrefix,
  isDigestHour,
  localDay,
  usableTimeZone,
  type DigestCopy,
  type DigestPerson,
} from "@/lib/nearby/digest-copy";
import { pruneStaleNearbyNotices } from "@/lib/nearby/live";
import { nearbyMatchesFor } from "@/lib/nearby/matches";
import { comparePeople, type RankedPerson } from "@/lib/nearby/matches-rank";
import { notifyNearbyDigest } from "@/lib/notifications/notify";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { everyRow, everyRowIn } from "@/lib/supabase/every-row";

/**
 * The daily nearby digest: one push a day, in the 18:00 hour where the
 * player is, and only when something is new. Run hourly by
 * src/app/api/cron/nearby-digest; each run takes the players whose
 * local clock reads six-something now.
 *
 * WHERE A PLAYER IS, in time. No player row stores a time zone and a
 * device's never reaches the server, so it is worked out, best first:
 *
 *   1. their home store's zone (player_home_store),
 *   2. the zone of the store they followed most recently (player_locals),
 *   3. the zone of the nearest store to their ZIP, within
 *      NEAREST_STORE_MILES (a store's zone is one its owner set),
 *   4. America/New_York (FALLBACK_TIME_ZONE).
 *
 * A store still on the column's default, "UTC", says nothing about
 * where it is and is skipped at every step.
 *
 * WHAT IS IN IT (2026-12-26): the player's Nearby matches
 * (src/lib/nearby/matches.ts), the people matched since, led by the
 * best trade: mutual, then have, then want. See digest-copy.ts.
 *
 * "NEW" is since the player's last digest (the newest notice under
 * their digest key), or the last 24 hours when there has never been
 * one, and never more than a week back. The digest notice is the only
 * marker: no column to keep in step.
 */

/** How far a store may be from a ZIP and still lend it its zone. */
export const NEAREST_STORE_MILES = 300;
/** The furthest back a digest looks, however long since the last. */
const LOOKBACK_CAP_MS = 7 * 24 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
/** Stop starting new players this far into a run; maxDuration is 60s. */
const TIME_BUDGET_MS = 45 * 1000;

export type ZoneSource = "home-store" | "followed-store" | "nearest-store" | "fallback";

/** The first of these that is a real zone, and which one it was. */
export function pickTimeZone(found: {
  home?: string | null;
  followed?: string | null;
  nearest?: string | null;
}): { zone: string; source: ZoneSource } {
  const real = (zone: string | null | undefined) =>
    usableTimeZone(zone) === zone ? zone : null;
  const home = real(found.home);
  if (home) return { zone: home, source: "home-store" };
  const followed = real(found.followed);
  if (followed) return { zone: followed, source: "followed-store" };
  const nearest = real(found.nearest);
  if (nearest) return { zone: nearest, source: "nearest-store" };
  return { zone: FALLBACK_TIME_ZONE, source: "fallback" };
}

/** Every player's zone, worked out as above, in as few reads as it takes. */
export async function timeZonesFor(
  players: { id: string; postal_code: string | null }[],
): Promise<Map<string, { zone: string; source: ZoneSource }>> {
  const admin = getSupabaseAdmin();
  const ids = players.map((player) => player.id);

  /* The home-store table may not exist yet (20261224090000): an error
     there is "no home stores", not a failed run. */
  const [homes, locals] = await Promise.all([
    everyRowIn(ids, (slice) =>
      admin
        .from("player_home_store")
        .select("player_id, store_id")
        .in("player_id", slice),
    ),
    everyRowIn(ids, (slice) =>
      admin
        .from("player_locals")
        .select("player_id, store_id, created_at")
        .in("player_id", slice),
    ),
  ]);
  const homeOf = new Map(
    (homes.error ? [] : homes.data).map((row) => [row.player_id, row.store_id]),
  );
  const followedOf = new Map<string, { storeId: string; at: string }>();
  for (const row of locals.data) {
    const known = followedOf.get(row.player_id);
    if (!known || row.created_at > known.at) {
      followedOf.set(row.player_id, { storeId: row.store_id, at: row.created_at });
    }
  }

  /* Every store that knows its zone and where it is: the ones named
     above come out of this too, and it is the nearest-store search. */
  const { data: stores } = await everyRow(() =>
    admin
      .from("stores")
      .select("id, timezone, latitude, longitude")
      .neq("timezone", "UTC"),
  );
  const zoneOf = new Map(stores.map((row) => [row.id, row.timezone]));
  const placed = stores.flatMap((row) =>
    typeof row.latitude === "number" && typeof row.longitude === "number"
      ? [
          {
            zone: row.timezone,
            point: { latitude: row.latitude, longitude: row.longitude },
          },
        ]
      : [],
  );
  const nearestByZip = new Map<string, string | null>();
  const nearestTo = (zip: string | null): string | null => {
    const point: Point | null = pointForPostalCode(zip);
    if (!zip || !point) return null;
    if (nearestByZip.has(zip)) return nearestByZip.get(zip) ?? null;
    let best: { zone: string; miles: number } | null = null;
    for (const store of placed) {
      const miles = milesApart(point, store.point);
      if (miles <= NEAREST_STORE_MILES && (!best || miles < best.miles)) {
        best = { zone: store.zone, miles };
      }
    }
    nearestByZip.set(zip, best?.zone ?? null);
    return best?.zone ?? null;
  };

  const zones = new Map<string, { zone: string; source: ZoneSource }>();
  for (const player of players) {
    const home = homeOf.get(player.id);
    const followed = followedOf.get(player.id)?.storeId;
    const picked = pickTimeZone({
      home: home ? zoneOf.get(home) : null,
      followed: followed ? zoneOf.get(followed) : null,
      nearest: null,
    });
    zones.set(
      player.id,
      picked.source === "fallback"
        ? pickTimeZone({ nearest: nearestTo(player.postal_code) })
        : picked,
    );
  }
  return zones;
}

/** When this player's last digest was recorded, or null. */
async function lastDigestAt(playerId: string): Promise<string | null> {
  const { data, error } = await getSupabaseAdmin()
    .from("notifications")
    .select("created_at")
    .eq("player_id", playerId)
    .like("dedupe_key", `${digestKeyPrefix(playerId)}%`)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) return null;
  return data?.created_at ?? null;
}

/** Where "new" starts for this player. */
export async function digestSince(playerId: string, now: Date): Promise<string> {
  const last = await lastDigestAt(playerId);
  const floor = now.getTime() - LOOKBACK_CAP_MS;
  const from = last ? Date.parse(last) : now.getTime() - DAY_MS;
  return new Date(Math.max(from, floor)).toISOString();
}

/**
 * Everybody on the player's Nearby matches matched since `sinceIso`,
 * the list's own order without the New/Earlier split (which is about
 * the screen, not the digest). The same list the screen reads, so a
 * two-way trade in the push is a two-way trade on the screen.
 */
export function digestPeopleSince(
  people: readonly RankedPerson[],
  sinceIso: string,
): { people: DigestPerson[]; leadId: string | null } {
  const fresh = people
    .filter((person) => person.matchedAt > sinceIso)
    .map((person) => ({ ...person, isNew: true }))
    .sort(comparePeople);
  /* Cards new since the last digest first, so the push names one. */
  const names = (cards: RankedPerson["has"]) =>
    [...cards]
      .sort(
        (a, b) =>
          Number(b.matchedAt > sinceIso) - Number(a.matchedAt > sinceIso) ||
          b.matchedAt.localeCompare(a.matchedAt),
      )
      .map((card) => card.cardName);
  return {
    people: fresh.map((person) => ({
      playerId: person.player.playerId,
      name: person.player.displayName,
      kind: person.kind,
      has: names(person.has),
      wants: names(person.wants),
    })),
    leadId: fresh[0]?.player.playerId ?? null,
  };
}

/** What one player's digest would say now, or null for nothing new. */
export async function digestFor(
  playerId: string,
  now: Date,
): Promise<{ copy: DigestCopy; actorId: string | null } | null> {
  const since = await digestSince(playerId, now);
  /* A match notice whose ask came down is no longer news in the inbox. */
  await pruneStaleNearbyNotices(playerId);
  const { people, leadId } = digestPeopleSince(
    await nearbyMatchesFor(playerId, now),
    since,
  );
  const copy = digestCopy(people);
  if (!copy) return null;
  return { copy, actorId: leadId };
}

/** The keys of these that already have their digest. */
async function alreadySent(keys: string[]): Promise<Set<string>> {
  const { data, error } = await everyRowIn(keys, (slice) =>
    getSupabaseAdmin()
      .from("notifications")
      .select("dedupe_key")
      .in("dedupe_key", slice),
  );
  /* Unknown is not "nobody": the dedupe key still stops a repeat. */
  if (error) console.error("Could not read who had their digest", error);
  return new Set(data.flatMap((row) => (row.dedupe_key ? [row.dedupe_key] : [])));
}

export interface DigestRun {
  players: number;
  due: number;
  considered: number;
  sent: number;
  skipped: number;
  truncated: boolean;
  zones: Record<ZoneSource, number>;
}

/**
 * One run: everybody with Nearby matching on and a ZIP whose clock
 * reads six-something, minus whoever already has today's digest.
 * Switching Nearby matching off is switching the digest off; the push
 * switch "Offers and trades" silences the buzz, and the Inbox keeps it.
 */
export async function runNearbyDigest(now: Date = new Date()): Promise<DigestRun> {
  const started = Date.now();
  const { data: players, error } = await everyRow(() =>
    getSupabaseAdmin()
      .from("players")
      .select("id, postal_code")
      .eq("nearby_matching", true)
      .not("postal_code", "is", null),
  );
  if (error) console.error("Could not list nearby players", error);

  const zones = await timeZonesFor(players);
  const tally: Record<ZoneSource, number> = {
    "home-store": 0,
    "followed-store": 0,
    "nearest-store": 0,
    fallback: 0,
  };
  const due = players.flatMap((player) => {
    const found = zones.get(player.id) ?? pickTimeZone({});
    if (!isDigestHour(now, found.zone)) return [];
    tally[found.source] += 1;
    return [{ id: player.id, key: digestKey(player.id, localDay(now, found.zone)) }];
  });

  const sentBefore = await alreadySent(due.map((player) => player.key));
  let considered = 0;
  let sent = 0;
  let truncated = false;
  for (const player of due) {
    if (sentBefore.has(player.key)) continue;
    if (Date.now() - started >= TIME_BUDGET_MS) {
      truncated = true;
      break;
    }
    considered += 1;
    try {
      const digest = await digestFor(player.id, now);
      if (!digest) continue;
      const delivered = await notifyNearbyDigest({
        playerId: player.id,
        dedupeKey: player.key,
        title: digest.copy.title,
        body: digest.copy.body,
        url: digest.copy.url,
        actorId: digest.actorId,
        meta: digest.copy.row,
      });
      if (delivered) sent += 1;
    } catch (caught) {
      console.error("Could not build a nearby digest", caught);
    }
  }

  return {
    players: players.length,
    due: due.length,
    considered,
    sent,
    skipped: sentBefore.size,
    truncated,
    zones: tally,
  };
}
