import { z } from "zod";

import { forOldBuild } from "@/app/api/v1/binders/_shared";
import { absoluteImageUrls } from "@/lib/api/absolute";
import { apiPlayer } from "@/lib/api/auth";
import { readJsonPayload } from "@/lib/api/payload";
import { getViewer } from "@/lib/auth/session";
import { playerForUser } from "@/lib/players/accounts";
import { resolveEquipped } from "@/lib/players/cosmetics";
import { dressedEquipsFor, wornArtFor } from "@/lib/players/equips";
import { followPlayer, followState, unfollowPlayer } from "@/lib/players/follows";
import { afterResponse } from "@/lib/after-response";
import { notifyNewFollower } from "@/lib/notifications/notify";
import { publicProfile } from "@/lib/players/profile";
import { blockState, blockedBetween, profileHiddenBy } from "@/lib/players/safety";
import { profileStats } from "@/lib/players/stats";
import { getPlayerSession } from "@/lib/players/session";
import { siteUrl } from "@/lib/site";
import { LIMITS, tooMany } from "@/lib/api/throttle";

/*
 * The id is checked before it touches anything. It reaches PostgREST
 * filters and the follow writes; a non-uuid there is at best a 500 from
 * Postgres and at worst a string somebody crafted for a filter.
 */
const playerIdSchema = z.string().uuid();

/** Repo-shipped art, made fetchable by a client with no origin. */
function absoluteArt<T extends { url: string } | null>(art: T): T {
  if (!art || !art.url.startsWith("/")) return art;
  return { ...art, url: `${siteUrl()}${art.url}` };
}

/** The signed-in PLAYER behind a request, from cookie or bearer alike. */
async function viewerPlayerId(request: Request): Promise<string | null> {
  const viewer = await getViewer();
  if (viewer.kind === "player") return viewer.playerId;
  if (viewer.kind !== "anonymous") {
    return (await playerForUser(viewer.user.id))?.id ?? null;
  }
  return (await apiPlayer(request))?.playerId ?? null;
}

/** Anybody standing in a room: an account, a guest seat, or a bearer. */
async function mayLook(request: Request): Promise<boolean> {
  const viewer = await getViewer();
  if (viewer.kind !== "anonymous") return true;
  const [session, api] = await Promise.all([getPlayerSession(), apiPlayer(request)]);
  return Boolean(session || api);
}

/**
 * A player's public face, as JSON — what the room's profile popup shows.
 *
 * Strictly the PUBLIC shape: name, picture, lifetime Embers, what they
 * are wearing, and the showcase. The spendable balance does not appear
 * here because `publicProfile` has no field to carry it in; that is the
 * founder's two-number rule enforced by the type, not by this route
 * remembering to omit it.
 *
 * Who may ask: anybody standing in a room. On the website that means a
 * signed-in account OR a guest session cookie; from the app it means a
 * bearer token — the same people who can already see this player's
 * name, badge and frame on the roster. No credentials at all gets a
 * 401, so the route is not an open directory of players.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ playerId: string }> },
) {
  const parsedId = playerIdSchema.safeParse((await params).playerId);
  if (!parsedId.success) {
    return Response.json({ error: "No such player." }, { status: 404 });
  }
  const playerId = parsedId.data;

  /*
   * Who is asking and whether they may, at once (these used to run one
   * after another, with the bearer token verified twice). The answer
   * gates everything after it: a caller with no right to look gets the
   * 401 before a single read of the profile is made, rather than after
   * the whole thing was built and thrown away.
   */
  const [allowed, me] = await Promise.all([mayLook(request), viewerPlayerId(request)]);
  if (!allowed) {
    return Response.json({ error: "Join a room first." }, { status: 401 });
  }

  /* A block hides the profile, both ways. Somebody who blocked you gets
     exactly the answer a missing player gets, so the block cannot be
     read off the response. The blocker gets the same 404 with a code
     of their own, so the app can offer Unblock and nothing else. */
  const block =
    me && me !== playerId
      ? await blockState(me, playerId)
      : { blocked: false, blockedBy: false };
  const hidden = profileHiddenBy(block);
  if (hidden) return hidden;

  /* After the viewer, because the binder's panel depends on who asks:
     a private binder is absent for everyone but its owner. */
  const [dressed, profile] = await Promise.all([
    dressedEquipsFor(playerId),
    publicProfile(playerId, me),
  ]);
  if (!profile) {
    return Response.json({ error: "No such player." }, { status: 404 });
  }

  /* Viewer-relative: whether YOU follow them and they follow you. Only
     a signed-in player has a side of that relationship; a guest gets
     nulls and the clients hide the button. */
  const [worn, dressedArt, follow, stats] = await Promise.all([
    resolveEquipped(profile.equipped),
    wornArtFor(dressed),
    me ? followState(me, playerId) : null,
    profileStats(playerId, me),
  ]);

  return Response.json({
    follow: me && me !== playerId ? follow : null,
    /* Both directions, so a blocked profile offers neither Follow nor
       Message, and a profile that blocked you says nothing about it. */
    ...block,
    stats,
    playerId: profile.playerId,
    displayName: profile.displayName,
    handle: profile.handle,
    bio: profile.bio,
    pronouns: profile.pronouns,
    /* Absolute, because the app has no origin to resolve "/api/..."
       against; the website resolves it against itself either way. */
    avatarUrl: profile.avatarUrl?.startsWith("/")
      ? `${siteUrl()}${profile.avatarUrl}`
      : profile.avatarUrl,
    coverUrl: profile.coverUrl?.startsWith("/")
      ? `${siteUrl()}${profile.coverUrl}`
      : profile.coverUrl,
    embersEarned: profile.embersEarned,
    /* The stores that named them an organizer: the TO chip under the
       name, the same list the website draws. */
    organizerAt: profile.organizerAt,
    /* The ring around the picture: the avatar slot, since the split. */
    frame: worn.avatarFrame,
    /* The catalogue ring, worn over the frame when both are set. */
    ring: dressed.ring,
    /* The avatar effect floating around the picture. */
    aura: dressed.aura,
    /* The dropped-in files behind them. Absolute for the same reason
       the picture is: art seeded by a migration ships in the repo as
       "/cosmetics/x.svg", and a phone has no origin to resolve that
       against. */
    ringArt: absoluteArt(dressedArt.ring),
    auraArt: absoluteArt(dressedArt.aura),
    effect: worn.effect,
    /*
     * Every catalogue slot they are wearing.
     *
     * Already read above for the ring and the aura, so this costs
     * nothing extra, and without it the app could not draw somebody
     * else's card border however much drawing code it had. The website
     * reads these from the same `dressed` map by another route.
     */
    equips: dressed,
    /* Per-card dressing, resolved here so the client never needs the
       null-means-default rule. */
    /* Their hunts, so the app's profile screen draws the same panel the
       website does rather than an empty one. */
    hunts: profile.hunts,
    binders: absoluteImageUrls(profile.binders.map(forOldBuild)),
    flares: absoluteImageUrls(profile.flares),
    showcase: profile.showcase.map((entry) => ({
      id: entry.id,
      name: entry.name,
      number: entry.number,
      imageUrl: entry.imageUrl,
      frame: entry.frame ?? worn.frame,
      holo: entry.holo ?? worn.holo,
      note: entry.note,
      /* The card's own border, holo and animation; a kind left out
         wears `equips` (showcase-dress.ts wornOnCard). */
      dress: entry.dress,
    })),
  });
}

/**
 * Follow or unfollow, from the popup or the full profile.
 *
 * Accounts only - a guest session can look but has no identity to
 * follow FROM. The response returns the new state so the button can
 * settle without a second read.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ playerId: string }> },
) {
  const parsedId = playerIdSchema.safeParse((await params).playerId);
  if (!parsedId.success) {
    return Response.json({ error: "No such player." }, { status: 404 });
  }
  const playerId = parsedId.data;

  const me = await viewerPlayerId(request);
  if (!me) return Response.json({ error: "Sign in to follow." }, { status: 401 });
  if (me === playerId) {
    return Response.json({ error: "That is you." }, { status: 400 });
  }
  const limited = tooMany(`follow:${me}`, LIMITS.follow.limit, LIMITS.follow.windowMs);
  if (limited) return limited;

  const body = (await readJsonPayload(request)) as { action?: string } | null;
  const action = body?.action;
  if (action !== "follow" && action !== "unfollow") {
    return Response.json({ error: "Unrecognised follow action" }, { status: 400 });
  }

  /* No following across a block, either way. Unfollowing is always
     allowed (a block already cut the edges, so it is a no-op). The
     refusal reads as a missing player, the same as the profile. */
  if (action === "follow" && (await blockedBetween(me, playerId))) {
    return Response.json({ error: "No such player." }, { status: 404 });
  }

  const done =
    action === "follow"
      ? await followPlayer(me, playerId)
      : await unfollowPlayer(me, playerId);

  if (!done) {
    return Response.json({ error: "That did not go through." }, { status: 500 });
  }

  // Being followed is worth knowing about. Fire and forget: the edge is
  // already written, and the dedupe key makes a refollow free.
  if (action === "follow") {
    afterResponse(() => notifyNewFollower(me, playerId));
  }

  return Response.json({ follow: await followState(me, playerId) });
}
