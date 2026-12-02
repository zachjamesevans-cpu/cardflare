import { after } from "next/server";
import { z } from "zod";

import { apiPlayer, apiSession, badRequest } from "@/lib/api/auth";
import { readJsonPayload } from "@/lib/api/payload";
import { isValidJoinCode, normalizeJoinCode } from "@/lib/events/join-code";
import {
  countParticipants,
  findParticipation,
  joinEvent,
  listParticipants,
  touchParticipation,
} from "@/lib/events/participants";
import { findStoreById } from "@/lib/events/repository";
import { enterRoomByCode, resolveCode } from "@/lib/events/rooms";
import { roomTimersForStore } from "@/lib/event-hub/room-timers";
import {
  heldByCard,
  heldCountByCard,
  matchFor,
  offersByFlare,
} from "@/lib/matching/schema";
import { boardReadable, boardWritable, roomPhase } from "@/lib/events/schema";
import { goingState } from "@/lib/events/going";
import { remoteFlares } from "@/lib/events/remote-view";
import { listRoomOffers } from "@/lib/matching/repository";
import { listBinder, listRoomFlares } from "@/lib/lists/repository";
import { postFlaresOnJoin } from "@/lib/events/auto-post";
import { MAX_FLARES } from "@/lib/lists/schema";
import { linkSessionToPlayer } from "@/lib/players/accounts";
import {
  accountRoomIdentity,
  nameSessionAfterAccount,
} from "@/lib/players/room-identity";
import { hasLocal, saveLocal } from "@/lib/players/locals";
import { awardRoomCheckIn } from "@/lib/players/embers";
import { collectionAvailability } from "@/lib/players/collection";
import { yourGames } from "@/lib/players/game-mix";
import {
  createPlayerSession,
  deletePlayerSession,
  renamePlayerSession,
} from "@/lib/players/repository";
import { createSessionToken, hashSessionToken } from "@/lib/players/session";
import { joinAsPlayerSchema } from "@/lib/players/schema";
import { checkRateLimit } from "@/lib/rate-limit";
import { clientKey } from "@/lib/request-context";
import { counterAvailability } from "@/lib/singles/repository";
import { siteUrl } from "@/lib/site";

export const dynamic = "force-dynamic";

/**
 * The room, for a native client. Same resolution, same membership rules,
 * same lib calls as `/e/[code]` — an app-held session token instead of
 * the cookie is the only difference, so the room a player joined on
 * their phone's browser is the room the app shows them.
 */

type Params = { params: Promise<{ code: string }> };

/**
 * Avatar paths are relative on the website and useless to a phone, which
 * has no origin to resolve them against. Absolutised here, at the one
 * seam where the audience stops being a browser.
 */
type WithArt = {
  avatarUrl: string | null;
  ringArt?: { url: string } | null;
  auraArt?: { url: string } | null;
};

function absoluteAvatars<T extends WithArt>(rows: T[]): T[] {
  const base = siteUrl();

  /* Cosmetic art seeded by a migration ships in the repo and is stored
     as "/cosmetics/x.svg", so it needs the same treatment the pictures
     do before a phone can fetch it. */
  const art = <A extends { url: string } | null | undefined>(file: A): A =>
    file && file.url.startsWith("/")
      ? ({ ...file, url: `${base}${file.url}` } as A)
      : file;

  return rows.map((row) => ({
    ...row,
    avatarUrl: row.avatarUrl?.startsWith("/")
      ? `${base}${row.avatarUrl}`
      : row.avatarUrl,
    ...(row.ringArt !== undefined ? { ringArt: art(row.ringArt) } : {}),
    ...(row.auraArt !== undefined ? { auraArt: art(row.auraArt) } : {}),
  }));
}

function normalized(raw: string): string | null {
  const code = normalizeJoinCode(decodeURIComponent(raw));
  return isValidJoinCode(code) ? code : null;
}

/**
 * The store's public contact lines for the night's Event details:
 * where it is, how to call, where to read more. Read off the store
 * row rather than the published listing, because a room runs at a
 * store whether or not its page is published yet. Nulls when the shop
 * has not said.
 */
async function storeContact(
  storeId: string,
): Promise<{ address: string | null; phone: string | null; website: string | null }> {
  const store = await findStoreById(storeId);
  if (!store) return { address: null, phone: null, website: null };
  const address =
    [store.address_line, store.city, store.region, store.postal_code]
      .filter(Boolean)
      .join(", ") || null;
  return { address, phone: store.phone, website: store.website };
}

export async function GET(request: Request, { params }: Params): Promise<Response> {
  const code = normalized((await params).code);
  if (!code) return Response.json({ error: "not-found" }, { status: 404 });

  /*
   * The code and the account, resolved together: neither needs the
   * other, and each is a round trip. The account is read once for every
   * branch below, and remembered by `apiPlayer` for the seat lookup.
   */
  const [resolved, account] = await Promise.all([
    resolveCode(code),
    apiPlayer(request),
  ]);
  if (resolved.outcome === "not-found") {
    return Response.json({ error: "not-found" }, { status: 404 });
  }

  // Shows and quiet/lobby states are real answers, not errors. A lobby is
  // a joinable one — the POST below opens the walk-in room, exactly as the
  // website's lobby form does — so it carries the store's name for the
  // app's join screen.
  if (resolved.outcome !== "room") {
    return Response.json({
      state: resolved.outcome,
      account: account ? { displayName: account.displayName } : null,
      ...("store" in resolved && resolved.store
        ? { store: { name: resolved.store.name } }
        : {}),
      // Nothing at the counter, but a board may already be taking Flares.
      ...("earlyBoard" in resolved && resolved.earlyBoard
        ? { earlyBoard: resolved.earlyBoard }
        : {}),
    });
  }

  const room = resolved.room;
  const session = await apiSession(request, room.id);
  const [participation, following] = await Promise.all([
    session ? findParticipation(room.id, session.id) : null,
    /*
     * Whether the account already follows this store, for the Follow
     * chip beside the store's name. False for a guest, who has no chip.
     * Read on the not-joined answer too, because the join screen
     * carries the store's name as well.
     */
    account ? hasLocal(account.playerId, room.storeId) : false,
  ]);

  /* Bookkeeping, not part of the answer: written after it is sent. */
  if (session && participation) {
    const seen = participation.lastSeenAt;
    after(() =>
      touchParticipation(room.id, session.id, seen).catch((error) => {
        console.error("Could not touch the participation", error);
      }),
    );
  }

  // An early board is a joinable room days before doors; the flag lets
  // the app say so instead of pretending the event is live.
  const phase = roomPhase(room, Date.now());

  /* Who has said Going, and whether this account has: the Going button's
     first paint, on the joined and the not-joined answer alike. Beside
     it, who is here now and the store's contact lines, for the compact
     header and the Event details disclosure. */
  const [going, attendance, store, games] = await Promise.all([
    goingState(room.id, account?.playerId ?? null),
    countParticipants([room.id]),
    storeContact(room.storeId),
    /* The games the board opens on for this player (room-games.ts). */
    account ? yourGames(account.playerId) : Promise.resolve([] as string[]),
  ]);

  const base = {
    state: "room" as const,
    room: {
      /* The events row, for the Going button: the app fetches a room by
         code and says Going by id. */
      eventId: room.id,
      name: room.name,
      status: room.status,
      /* Links the room to the store's page, the founder's ask. */
      storeId: room.storeId,
      storeName: room.storeName,
      /* cardflare Verified, drawn beside the store's name in the app. */
      verified: room.storeVerified,
      kind: room.kind,
      startsAt: room.startsAt,
      endsAt: room.endsAt,
      /* Kept for the build that reads a boolean; `phase` is the whole word. */
      early: phase === "early",
      phase,
      goingCount: going.goingCount,
      youGoing: going.youGoing,
      /* Seen in the last fifteen minutes. The header's "3 here now",
         drawn only while the night is early or live and the count is
         above zero; a finished night clears to nothing. */
      hereNow: boardReadable(phase) ? (attendance.get(room.id)?.present ?? 0) : 0,
      store,
    },
    following,
    yourGames: games,
  };

  if (!session || !participation || !boardReadable(phase)) {
    /*
     * The account travels with the not-joined answer too. This is the
     * exact screen that used to ask a signed-in player to pick a name.
     */
    const notJoined = {
      ...base,
      joined: false,
      account: account ? { displayName: account.displayName } : null,
    };
    if (!boardReadable(phase)) return Response.json(notJoined);

    /*
     * The founder (2026-10-03): "anyone can go into there and see who is
     * looking for which cards before the tournament or event starts".
     * Narrowed on 2026-12-01 for safety: a viewer who has not said Going
     * reads the board's wants, read-only, in the joined answer's shape
     * with their own match fields empty - but not who is asking.
     */
    /*
     * From outside the room (2026-12-01): what people are looking for,
     * and nobody named. No roster, no headcount, no showcases, no offers
     * - who is there and what they carry is for the people in the room
     * (src/lib/events/remote-view.ts).
     */
    const flares = remoteFlares(await listRoomFlares(room.id));
    const counterHas = await counterAvailability(
      room.storeId,
      flares.map((entry) => entry.cardId),
    );

    return Response.json({
      ...notJoined,
      room: { ...notJoined.room, hereNow: 0 },
      roster: [],
      flares: flares.map((entry) => ({
        ...entry,
        match: null,
        heldCount: 0,
        counterMayHave: counterHas.has(entry.cardId),
        offers: [],
      })),
    });
  }

  const [participants, flares, binder, offers, timers] = await Promise.all([
    listParticipants(room.id),
    listRoomFlares(room.id),
    listBinder(session.id),
    listRoomOffers(room.id),
    /* The tournament clocks, for a phone that stepped away from the
       wall. Instants, not countdowns — the phone ticks them itself. */
    roomTimersForStore(room.storeId),
  ]);

  const held = heldByCard(binder);

  /* Counts come from the binder alone. The collection folded in below
     proves printings, never quantities. */
  const heldCounts = heldCountByCard(binder);

  /* Two more reads off the same card ids, together. */
  const cardIds = flares.map((entry) => entry.cardId);
  const [collection, counterHas] = await Promise.all([
    session.player_id ? collectionAvailability(session.player_id, cardIds) : null,
    counterAvailability(room.storeId, cardIds),
  ]);
  if (collection) {
    for (const [cardId, printings] of collection) {
      const proven = held.get(cardId) ?? new Set<string>();
      for (const printingId of printings) proven.add(printingId);
      held.set(cardId, proven);
    }
  }
  const grouped = offersByFlare(offers);

  return Response.json({
    ...base,
    joined: true,
    timers,
    you: { sessionId: session.id, displayName: session.display_name },
    /*
     * Present when a bearer token is on the request. The app's join
     * screen uses it to stop asking for a name: a signed-in player joins
     * as themselves, and the name lives in profile settings.
     */
    account: account ? { displayName: account.displayName } : null,
    participants: absoluteAvatars(participants),
    flares: flares.map((entry) => ({
      ...entry,
      match: entry.playerSessionId === session.id ? null : matchFor(entry, held),
      /* For the card viewer's "You have N in your binder", on tap. */
      heldCount: heldCounts.get(entry.cardId) ?? 0,
      counterMayHave: counterHas.has(entry.cardId),
      offers: offerRows(grouped.get(entry.id) ?? []),
    })),
  });
}

/** An offer as the app draws it under a Flare. */
function offerRows(
  offers: ReturnType<typeof offersByFlare> extends Map<string, infer O> ? O : never,
) {
  return offers.map((offer) => ({
    responderSessionId: offer.responderSessionId,
    displayName: offer.displayName,
    message: offer.message,
    quantity: offer.quantity,
    present: offer.present,
  }));
}

const joinSchema = z.object({ displayName: z.string().optional() });

const JOIN_MAX = 20;
const JOIN_WINDOW_MS = 10 * 60 * 1000;

/** Join the room — the API twin of the website's join form. */
export async function POST(request: Request, { params }: Params): Promise<Response> {
  const code = normalized((await params).code);
  if (!code) return Response.json({ error: "not-found" }, { status: 404 });

  const parsed = joinSchema.safeParse((await readJsonPayload(request)) ?? {});
  if (!parsed.success) return badRequest("displayName must be a string");

  // Per client, not per code: one keen tester (or one busy Friday) must
  // never exhaust a whole room's join allowance for everyone else.
  const rate = checkRateLimit(
    `api-join:${await clientKey()}`,
    JOIN_MAX,
    JOIN_WINDOW_MS,
  );
  if (!rate.allowed) {
    return Response.json({ error: "rate-limited" }, { status: 429 });
  }

  // The only place a walk-in room is opened, same as the website's form.
  // Early boards accept joins too: posting ahead is the whole feature,
  // and a posted night is a room from the moment it is posted.
  const event = await enterRoomByCode(code);
  if (!event || !boardWritable(roomPhase(event, Date.now()))) {
    return Response.json({ error: "not-open" }, { status: 409 });
  }

  /*
   * TOKEN ONLY, deliberately, and the one place that is right.
   *
   * Everywhere else a room route resolves a signed-in player's seat by
   * account when the token misses. Here that would be wrong: this
   * handler decides whether to MINT a token by asking whether the
   * device already has an identity, and an account-resolved session
   * would answer yes for a device holding nothing. The fresh install
   * would be told "you are in" and handed no way to act.
   */
  let session = await apiSession(request);
  let freshToken: string | null = null;
  let created = false;
  let resumed = false;
  const submitted = (parsed.data.displayName ?? "").trim();

  /*
   * A signed-in player joins as themselves, the same rule the website
   * follows. Their name is unique and lives in profile settings, so a
   * name sent up from a join screen is ignored rather than argued with.
   */
  const account = await apiPlayer(request);

  if (account) {
    /*
     * One identity per account, whichever client is asking — the same call
     * the website's join makes, so joining here while already in the room
     * from the mobile site resumes that seat rather than adding a second
     * person to the board.
     */
    const identity = await accountRoomIdentity(
      account.playerId,
      account.displayName,
      session,
    );
    session = await nameSessionAfterAccount(identity.session, account.displayName);
    freshToken = identity.freshToken;
    created = identity.created;
    resumed = identity.resumed;
  } else if (session) {
    // Renamed in place, never replaced — a new session would abandon the
    // binder and every membership hanging off the old one.
    if (submitted && submitted !== session.display_name) {
      const name = joinAsPlayerSchema.safeParse({ displayName: submitted });
      if (!name.success) return badRequest("That display name will not work.");

      await renamePlayerSession(session.id, name.data.displayName);
      session = { ...session, display_name: name.data.displayName };
    }
  } else {
    const name = joinAsPlayerSchema.safeParse({ displayName: submitted });
    if (!name.success) return badRequest("A display name is required to join.");

    freshToken = createSessionToken();
    created = true;
    session = await createPlayerSession(
      name.data.displayName,
      hashSessionToken(freshToken),
    );
  }

  // Already here counts as joined; asked before the write, which cannot
  // tell the two apart afterwards.
  const wasAlreadyHere = Boolean(await findParticipation(event.id, session.id));

  const joined = await joinEvent(event.id, session.id);
  if (!joined) {
    // Only a session this request created may be undone. An adopted one
    // belongs to the account and is very likely in another room.
    if (created) await deletePlayerSession(session.id);
    return Response.json({ error: "unavailable" }, { status: 503 });
  }

  // A bearer-authenticated app user claims the session, exactly as the
  // website links a signed-in viewer. Guests join with nothing extra.
  let accountPlayerId = session.player_id;
  let posting = { posted: 0, skipped: 0 };
  if (!accountPlayerId && account) {
    await linkSessionToPlayer(session.id, account.playerId);
    accountPlayerId = account.playerId;
  }

  // Same rule as the website's join: a signed-in join saves the store as
  // one of the player's locals, silently and idempotently.
  if (accountPlayerId) {
    void awardRoomCheckIn(accountPlayerId, event.storeId);
    await saveLocal(accountPlayerId, event.storeId);
    /* The player's Flares go up on the board as they walk in; the app's
       next read of the room shows them. See auto-post.ts. */
    posting = await postFlaresOnJoin(event.id, session, accountPlayerId);
  }

  return Response.json({
    joined: true,
    /*
     * True when this account was already in the room from another client.
     * The app says so rather than silently doing nothing, because "join"
     * appearing to have no effect is exactly what a duplicate used to look
     * like from the inside.
     */
    resumed: resumed || wasAlreadyHere,
    /* How many of the player's Flares went on the board, and how many
       did not fit. The board holds MAX_FLARES per player. */
    posted: posting.posted,
    skipped: posting.skipped,
    boardCap: MAX_FLARES,
    you: { sessionId: session.id, displayName: session.display_name },
    // Returned once, stored by the app; the website's cookie in header form.
    ...(freshToken ? { sessionToken: freshToken } : {}),
  });
}
