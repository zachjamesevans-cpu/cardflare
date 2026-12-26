import "server-only";

import {
  DIGEST_FACES,
  digestCountFromBody,
  digestLineFromTitle,
} from "@/lib/nearby/digest-copy";
import { pruneStaleNearbyNotices } from "@/lib/nearby/live";
import { avatarWearFor } from "@/lib/players/equips";
import type { CosmeticArtFile } from "@/lib/players/art-files";
import { avatarPathFor, avatarSrc } from "@/lib/players/profile-image";
import { blockedSet } from "@/lib/players/safety";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase/admin";
import { wornFrame } from "@/lib/players/worn-frame";

/**
 * The player's inbox, for the website AND the app.
 *
 * The backbone has recorded these since Milestone 13 and the app has
 * read them since Milestone 14 — but only over `/api/v1`, so a player
 * on a laptop had no way to see the offer that arrived while they were
 * away. Same rows, same order, same fifty-item window; the app's route
 * now calls this too, so the two inboxes cannot drift on what a row is.
 */

/**
 * The person behind a notice, dressed the way they are everywhere else.
 *
 * The founder, with Instagram's notifications beside ours: each row
 * there leads with the person's picture. This is that picture — the
 * same fields `FollowedPlayer` and a room roster carry, so the face
 * on a notice is the face on the profile, worn ring and all.
 */
export interface InboxActor {
  playerId: string;
  displayName: string;
  avatarUrl: string | null;
  frame: string | null;
  ring: string | null;
  aura: string | null;
  ringArt: CosmeticArtFile | null;
  auraArt: CosmeticArtFile | null;
}

export interface InboxItem {
  id: string;
  kind: string;
  title: string;
  body: string | null;
  /** Where it happened. A room path, ready to link. */
  url: string | null;
  createdAt: string;
  readAt: string | null;
  /**
   * Who did it, or null: for a board opening, for a guest with no
   * profile to lead with, and for a player who has since left. A row
   * without one leads with the kind's icon instead of a face.
   */
  actor: InboxActor | null;
  /**
   * The daily nearby digest's row (2026-12-26), on that kind only:
   * everybody it counted, the lead's sentence shortened, and up to
   * three faces. The list draws "3 new matches nearby" from the count
   * and the line under it; the title stays the push's words.
   */
  digest?: InboxDigest | null;
}

export interface InboxDigest {
  count: number;
  line: string;
  faces: InboxActor[];
}

type NoticeMeta = { count?: unknown; line?: unknown; faceIds?: unknown } | null;

/**
 * A digest row's count, line and faces: from the meta stored with it,
 * or, for a digest from before the meta was, worked back from its
 * words with the lead's face alone.
 */
export function digestRow(
  row: {
    title: string;
    body: string | null;
    actor_id: string | null;
    meta: NoticeMeta;
  },
  actors: Map<string, InboxActor>,
): InboxDigest {
  const meta = row.meta;
  const ids =
    meta && Array.isArray(meta.faceIds)
      ? meta.faceIds.filter((id): id is string => typeof id === "string")
      : row.actor_id
        ? [row.actor_id]
        : [];
  const count =
    meta && typeof meta.count === "number" && meta.count > 0
      ? meta.count
      : digestCountFromBody(row.body);
  const line =
    meta && typeof meta.line === "string" && meta.line
      ? meta.line
      : digestLineFromTitle(row.title);
  return {
    count,
    line,
    faces: ids
      .flatMap((id) => {
        const face = actors.get(id);
        return face ? [face] : [];
      })
      .slice(0, DIGEST_FACES),
  };
}

/** The face ids a digest's meta names, for the one read of people. */
function metaFaceIds(meta: NoticeMeta): string[] {
  return meta && Array.isArray(meta.faceIds)
    ? meta.faceIds.filter((id): id is string => typeof id === "string")
    : [];
}

/**
 * The PostgREST filter that leaves out notices from anyone blocked
 * either way, or null when nobody is. A notice with no actor (a board
 * opening) always stays: `not.in` alone would drop it, since a null
 * is never "not in" anything.
 */
export function actorNotBlockedFilter(hidden: Iterable<string>): string | null {
  const ids = [...hidden];
  return ids.length === 0
    ? null
    : `actor_id.is.null,actor_id.not.in.(${ids.join(",")})`;
}

export async function listInbox(playerId: string): Promise<InboxItem[]> {
  if (!isSupabaseConfigured()) return [];
  /* A match whose Flare came down is not news any more (nearby/live.ts). */
  await pruneStaleNearbyNotices(playerId);

  const hidden = await blockedSet(playerId);
  const notBlocked = actorNotBlockedFilter(hidden);
  const read = (columns: string) => {
    let query = getSupabaseAdmin()
      .from("notifications")
      .select(columns)
      .eq("player_id", playerId);
    if (notBlocked) query = query.or(notBlocked);
    return query.order("created_at", { ascending: false }).limit(50);
  };
  const BASE = "id, kind, title, body, url, created_at, read_at, actor_id";
  type Row = {
    id: string;
    kind: string;
    title: string;
    body: string | null;
    url: string | null;
    created_at: string;
    read_at: string | null;
    actor_id: string | null;
    meta?: NoticeMeta;
  };
  let { data, error } = await read(`${BASE}, meta`);
  /* Before 20261226130000 has run there is no meta column: read the
     rest, and a digest row works itself out from its words. */
  if (error && (error.code === "42703" || error.code === "PGRST204")) {
    ({ data, error } = await read(BASE));
  }

  if (error) {
    console.error("Could not read the inbox", error);
    return [];
  }

  const rows = (data ?? []) as unknown as Row[];
  /* Nobody blocked either way shows as a digest face either. */
  const faceIds = rows.flatMap((row) =>
    row.kind === "nearby-digest"
      ? metaFaceIds(row.meta ?? null).filter((id) => !hidden.has(id))
      : [],
  );
  const actors = await actorsFor([...rows.map((row) => row.actor_id), ...faceIds]);

  return rows.map((row) => ({
    id: row.id,
    kind: row.kind,
    title: row.title,
    body: row.body,
    url: row.url,
    createdAt: row.created_at,
    readAt: row.read_at,
    actor: row.actor_id ? (actors.get(row.actor_id) ?? null) : null,
    ...(row.kind === "nearby-digest"
      ? {
          digest: digestRow(
            {
              ...row,
              meta: row.meta
                ? {
                    ...row.meta,
                    faceIds: metaFaceIds(row.meta).filter((id) => !hidden.has(id)),
                  }
                : null,
            },
            actors,
          ),
        }
      : {}),
  }));
}

/**
 * The players behind a page of notices, one read for all of them.
 *
 * Fifty rows from a busy room are mostly the same handful of people,
 * so the ids are deduplicated before anything is fetched. Same query
 * and same dressing as a People list, so one person looks the same
 * on both screens.
 */
async function actorsFor(ids: (string | null)[]): Promise<Map<string, InboxActor>> {
  const actors = new Map<string, InboxActor>();
  const wanted = [...new Set(ids.filter((id): id is string => Boolean(id)))];
  if (wanted.length === 0) return actors;

  const [{ data, error }, wear] = await Promise.all([
    getSupabaseAdmin()
      .from("players")
      .select(
        "id, display_name, avatar_url, avatar_animated, tier, equipped_avatar_frame",
      )
      .in("id", wanted),
    avatarWearFor(wanted),
  ]);

  if (error) {
    /* A notice without a face is still a notice: fall back to the icon
       rather than hide the inbox behind one failed read. */
    console.error("Could not read the people behind the inbox", error);
    return actors;
  }

  for (const row of data ?? []) {
    actors.set(row.id, {
      playerId: row.id,
      displayName: row.display_name,
      avatarUrl: avatarSrc(avatarPathFor(row)),
      frame: wornFrame(row),
      ring: wear.get(row.id)?.ring ?? null,
      aura: wear.get(row.id)?.aura ?? null,
      ringArt: wear.get(row.id)?.ringArt ?? null,
      auraArt: wear.get(row.id)?.auraArt ?? null,
    });
  }

  return actors;
}

/** How many are still unread — the number the tab bar wears. */
export async function unreadCount(playerId: string): Promise<number> {
  if (!isSupabaseConfigured()) return 0;
  await pruneStaleNearbyNotices(playerId);

  /* The same notices the list shows, so the badge can clear. */
  const notBlocked = actorNotBlockedFilter(await blockedSet(playerId));
  let query = getSupabaseAdmin()
    .from("notifications")
    .select("id", { count: "exact", head: true })
    .eq("player_id", playerId)
    .is("read_at", null);
  if (notBlocked) query = query.or(notBlocked);
  const { count, error } = await query;

  if (error) {
    console.error("Could not count unread notifications", error);
    return 0;
  }

  return count ?? 0;
}

/** Marks the whole inbox read. Scoped to the caller's own rows. */
export async function markInboxRead(playerId: string): Promise<void> {
  if (!isSupabaseConfigured()) return;

  const { error } = await getSupabaseAdmin()
    .from("notifications")
    .update({ read_at: new Date().toISOString() })
    .eq("player_id", playerId)
    .is("read_at", null);

  if (error) console.error("Could not mark the inbox read", error);
}
