import "server-only";

import { unreadCount } from "@/lib/notifications/inbox";
import { nightDay } from "@/lib/notifications/night-day";
import {
  messagePreview,
  offerBody,
  offerTitle,
  postHref,
  truncatePreview,
} from "@/lib/notifications/preview";
import { groupForKind } from "@/lib/notifications/push-prefs";
import { pushPrefsFor } from "@/lib/notifications/push-prefs-server";
import type { DigestRowMeta } from "@/lib/nearby/digest-copy";
import type { NotificationRow } from "@/lib/supabase/types";

import { sendEmail } from "@/lib/email/client";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase/admin";
import { avatarSrc } from "@/lib/players/profile-image";
import { blockedBetween } from "@/lib/players/safety";
import { isObjectionable } from "@/lib/moderation/objectionable";
import { WANTED_PATH } from "@/lib/nearby/shared";
import { siteUrl } from "@/lib/site";
import { giftedLine } from "@/lib/shop/shop-rules";
import {
  REFERRALS_PATH,
  REWARD_NOTICE_BODY,
  REWARD_NOTICE_BODY_INVITEE,
  rewardNoticeTitle,
} from "@/lib/players/referral-rules";
import { STORE_POST_NOTICES_PER_DAY } from "@/lib/stores/post-schema";
import { everyRow, everyRowIn } from "@/lib/supabase/every-row";

/**
 * The notification backbone: record first, deliver second.
 *
 * Every noteworthy event lands as a `notifications` row for a *player* —
 * accounts only, because a guest session has no address and no device.
 * Delivery then fans out over whatever the player has: email today, the
 * app's push tokens once it exists. The row is the record either way, so
 * the future app reads the same table as its inbox.
 *
 * Everything here is fire-and-forget from the caller's point of view:
 * an offer that was written must never fail because a notification could
 * not be delivered, so nothing throws and every failure is a log line.
 */

/** The one place a session becomes a notifiable person, or doesn't. */
async function notifiablePlayerForSession(
  sessionId: string,
): Promise<{ playerId: string; email: string | null } | null> {
  const admin = getSupabaseAdmin();

  const { data: session } = await admin
    .from("player_sessions")
    .select("player_id")
    .eq("id", sessionId)
    .maybeSingle();

  if (!session?.player_id) return null;

  const { data: player } = await admin
    .from("players")
    .select("id, user_id")
    .eq("id", session.player_id)
    .maybeSingle();

  if (!player) return null;

  const { data: user } = await admin.auth.admin.getUserById(player.user_id);

  return { playerId: player.id, email: user?.user?.email ?? null };
}

/**
 * The account behind a room session, or null for a guest.
 *
 * The actor on a notice: the responder who offered, the poster whose
 * card went up, the requester who confirmed. A guest has no profile
 * to lead with, so their notice keeps the kind's icon instead.
 */
async function playerIdForSession(sessionId: string): Promise<string | null> {
  const { data } = await getSupabaseAdmin()
    .from("player_sessions")
    .select("player_id")
    .eq("id", sessionId)
    .maybeSingle();

  return data?.player_id ?? null;
}

/** The Flare's card name and its room's join code, for the message. */
async function flareContext(flareId: string): Promise<{
  ownerSessionId: string;
  cardName: string;
  code: string;
  intent: "want" | "showcase";
} | null> {
  const admin = getSupabaseAdmin();

  const { data: flare } = await admin
    .from("flares")
    .select("player_session_id, card_id, event_id, intent")
    .eq("id", flareId)
    .maybeSingle();

  if (!flare) return null;

  /*
   * A board Flare, or nothing to notify about.
   *
   * This whole path is the room's: somebody raised a hand on a board and
   * the poster's phone should say so. An area Flare has no board and no
   * hands to raise — it is answered by opening a thread, which sends its
   * own notice — so there is deliberately nothing here for one.
   */
  if (!flare.event_id || !flare.player_session_id) return null;

  const [{ data: card }, { data: event }] = await Promise.all([
    admin.from("cards").select("exact_name").eq("id", flare.card_id).maybeSingle(),
    admin.from("events").select("join_code").eq("id", flare.event_id).maybeSingle(),
  ]);

  if (!event?.join_code) return null;

  return {
    ownerSessionId: flare.player_session_id,
    cardName: card?.exact_name ?? "your card",
    code: event.join_code,
    intent: flare.intent,
  };
}

/** PostgREST or Postgres saying a column is not there yet. */
function isMissingColumn(error: { code?: string } | null): boolean {
  return error?.code === "PGRST204" || error?.code === "42703";
}

/**
 * Records one notification, exactly once per underlying event.
 *
 * Returns false when the dedupe key already exists — the caller then skips
 * delivery too, because a re-offer updating its message must update the
 * room, not ping the phone again.
 */
async function record(entry: {
  playerId: string;
  kind:
    | "offer-received"
    | "trade-confirmed"
    | "early-board"
    | "board-open"
    | "new-follower"
    | "room-flare"
    | "message-received"
    | "nearby-match"
    | "post-comment"
    | "store-post"
    | "night-match"
    | "night-reminder"
    | "pages-ready"
    | "support-reply"
    | "support-new"
    | "referral-reward"
    | "gift-received"
    | "store-reply"
    | "nearby-digest";
  title: string;
  body: string | null;
  url: string;
  dedupeKey: string;
  /**
   * The player who did it, when a person did. The inbox leads with
   * their face, the way Instagram's does, and the name in the title
   * is not enough for that: names change, and a title is prose.
   * Null for the notices nobody sends - a board opening at a store.
   */
  actorId: string | null;
  /**
   * What a row draws beyond its words, when it draws more: the daily
   * digest's count, short line and faces (notifications.meta,
   * 20261226130000).
   */
  meta?: NotificationRow["meta"];
}): Promise<string | null> {
  let withMeta = entry.meta !== undefined;
  const write = (kind: NotificationRow["kind"]) =>
    getSupabaseAdmin()
      .from("notifications")
      .insert({
        player_id: entry.playerId,
        kind,
        title: entry.title,
        body: entry.body,
        url: entry.url,
        dedupe_key: entry.dedupeKey,
        actor_id: entry.actorId,
        ...(withMeta ? { meta: entry.meta } : {}),
      })
      .select("id")
      .maybeSingle();

  let { data, error } = await write(entry.kind);
  /* The meta column is newer than the notice (20261226130000): before
     it has run, the notice still goes in, and the row falls back to
     what its title and body say. */
  if (withMeta && isMissingColumn(error)) {
    withMeta = false;
    ({ data, error } = await write(entry.kind));
  }
  /* 23514: the database has not heard of this kind yet, because its
     migration (20261221100000) has not run. The notice goes in under the
     nearest older kind rather than being lost. */
  if (error?.code === "23514" && entry.kind === "gift-received") {
    ({ data, error } = await write("referral-reward"));
  }
  /* The same for the daily digest before 20261226090000 has run: it
     lands as a nearby notice, under its own dedupe key, which is what
     stops a second one that day either way. */
  if (error?.code === "23514" && entry.kind === "nearby-digest") {
    ({ data, error } = await write("nearby-match"));
  }

  if (error) {
    // 23505 is the dedupe doing its job; anything else is a real failure.
    if (error.code !== "23505") {
      console.error("Could not record the notification", error);
    }
    return null;
  }

  return data?.id ?? null;
}

/**
 * Push delivery through Expo's push service — the app track's payoff.
 *
 * Sent to every device the player's account has registered. Expo fans
 * out to Apple and Google; a ticket answering "DeviceNotRegistered"
 * means the app was deleted from that phone, and the token is pruned so
 * it is never paid for again. Fire-and-forget like email: the recorded
 * notification is the truth, delivery is best-effort.
 */
const EXPO_PUSH_ENDPOINT = "https://exp.host/--/api/v2/push/send";

/**
 * Who did it, for the push's picture: their name and an absolute link
 * to their uploaded picture. Null when nobody did it, or when they have
 * no picture, so a push only ever shows a real face.
 *
 * The still picture, never the animated one: a lock screen draws one
 * frame anyway, and a still is a fraction of the bytes for a phone to
 * fetch in the few seconds iOS gives it.
 */
export async function pushActor(
  actorId: string | null | undefined,
): Promise<{ name: string; avatar: string } | null> {
  if (!actorId) return null;
  const { data } = await getSupabaseAdmin()
    .from("players")
    .select("display_name, avatar_url")
    .eq("id", actorId)
    .maybeSingle();
  const path = avatarSrc(data?.avatar_url ?? null);
  if (!data || !path) return null;
  return { name: data.display_name, avatar: `${siteUrl()}${path}` };
}

async function deliverByPush(
  playerId: string,
  title: string,
  body: string | null,
  path: string,
  kind: NotificationRow["kind"],
  /** The player who did it, so the push can wear their face. */
  actorId: string | null = null,
): Promise<void> {
  const admin = getSupabaseAdmin();

  /* The account's switch for this kind of notice. Off means the Inbox
     keeps the notice and the phone stays quiet. */
  /* "Your pages are ready" answers something the player just asked for
     and is waiting on, so no group's switch silences it; every other
     kind follows the account's switches. */
  if (kind !== "pages-ready") {
    const prefs = await pushPrefsFor(playerId);
    if (!prefs[groupForKind(kind)]) return;
  }

  const { data: devices, error } = await admin
    .from("player_devices")
    .select("id, push_token")
    .eq("player_id", playerId);

  if (error || !devices || devices.length === 0) return;

  /* The badge is the Inbox's unread count, so the icon's number and
     the Inbox agree; the notice this push carries is already in it. */
  const [badge, actor] = await Promise.all([
    unreadCount(playerId).catch(() => 0),
    pushActor(actorId).catch(() => null),
  ]);

  try {
    const response = await fetch(EXPO_PUSH_ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(
        devices.map((device) => ({
          to: device.push_token,
          title,
          body: body ?? undefined,
          sound: "default",
          badge,
          /* Android 8 and later drops a push with no channel. The app
             creates "default" when it registers. */
          channelId: "default",
          /*
           * The sender's face. On iOS the app's notification service
           * extension (mobile/targets/notification-service) reads these
           * two fields and turns the push into a communication
           * notification: their picture large, the app's icon small in
           * the corner, the way Messages and Instagram look. It may
           * only touch a push marked mutable. A push with no actor, or
           * an actor with no picture, is delivered as it always was.
           */
          ...(actor ? { mutableContent: true } : {}),
          data: actor
            ? { url: path, actorName: actor.name, actorAvatar: actor.avatar }
            : { url: path },
        })),
      ),
      signal: AbortSignal.timeout(8_000),
    });

    const result = (await response.json().catch(() => null)) as {
      data?: { status: string; id?: string; details?: { error?: string } }[];
    } | null;

    const dead = devices.filter(
      (_, index) => result?.data?.[index]?.details?.error === "DeviceNotRegistered",
    );
    if (dead.length > 0) {
      await admin
        .from("player_devices")
        .delete()
        .in(
          "id",
          dead.map((device) => device.id),
        );
    }

    /* A ticket per accepted send. "DeviceNotRegistered" for a phone
       that deleted the app arrives in the RECEIPT, read later by the
       push-receipts cron, which is where the token is pruned. */
    const tickets = devices.flatMap((device, index) => {
      const ticket = result?.data?.[index];
      return ticket?.status === "ok" && ticket.id
        ? [{ ticket_id: ticket.id, device_id: device.id }]
        : [];
    });
    if (tickets.length > 0) {
      const { error: ticketError } = await admin.from("push_tickets").insert(tickets);
      if (ticketError) console.error("Could not keep the push tickets", ticketError);
    }
  } catch (caught) {
    console.error("Could not reach the push service", caught);
  }
}

/** How many people a fan-out works on at once. */
const FAN_OUT = 10;

/** A step for each person, FAN_OUT at a time. */
async function forEachInBatches<T>(
  everyone: T[],
  step: (one: T) => Promise<void>,
): Promise<void> {
  for (let at = 0; at < everyone.length; at += FAN_OUT) {
    await Promise.all(everyone.slice(at, at + FAN_OUT).map(step));
  }
}

/** Email delivery: plain and short, with the room one tap away. */
async function deliverByEmail(
  notificationId: string,
  to: string,
  title: string,
  body: string | null,
  path: string,
): Promise<void> {
  const link = `${siteUrl()}${path}`;

  const text = [title, body, `Open the room: ${link}`].filter(Boolean).join("\n\n");

  const html = `
    <div style="font-family: sans-serif; line-height: 1.6; color: #1a1a1a;">
      <p style="font-size: 16px; font-weight: bold;">${title}</p>
      ${body ? `<p>${body}</p>` : ""}
      <p><a href="${link}">Open the room</a> for the latest board.</p>
      <p style="font-size: 12px; color: #777;">
        cardflare tells you when something needs you in a room. You got this
        because you posted or offered while signed in.
      </p>
    </div>
  `;

  const sent = await sendEmail({ to, subject: title, html, text });

  if (sent.status === "sent") {
    await getSupabaseAdmin()
      .from("notifications")
      .update({ emailed_at: new Date().toISOString() })
      .eq("id", notificationId);
  }
}

/**
 * Somebody raised a hand on your Flare.
 *
 * The single most important notification in the product: the moment the
 * loop closes is exactly when the requester has wandered off to a match.
 * Guests are unreachable by design — their room page keeps polling — and
 * the offer itself succeeded before this was ever called.
 */
export async function notifyOfferReceived(
  flareId: string,
  responderSessionId: string,
  responderName: string,
  message: string | null,
  /** Several cards in one offer: still one notice, once. */
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- callers still say how many
  _batch: { count: number } = { count: 1 },
): Promise<void> {
  if (!isSupabaseConfigured()) return;

  try {
    const context = await flareContext(flareId);
    if (!context) return;

    const [recipient, actorId] = await Promise.all([
      notifiablePlayerForSession(context.ownerSessionId),
      playerIdForSession(responderSessionId),
    ]);
    if (!recipient) return;

    /*
     * One sentence whatever was offered (2026-12-26): "Maya Chen
     * offered on your Flare", their note under it in quotes. The
     * card-naming sentences read like a nearby match, which this is
     * not: somebody answered your Flare. Several cards in one offer
     * are still one notice under one key.
     */
    const title = offerTitle(responderName);
    const body = offerBody(message);
    const path = `/e/${context.code}`;

    const id = await record({
      playerId: recipient.playerId,
      kind: "offer-received",
      title,
      body,
      url: path,
      dedupeKey: `offer:${flareId}:${responderSessionId}`,
      actorId,
    });

    if (id) {
      await deliverByPush(
        recipient.playerId,
        title,
        body,
        path,
        "offer-received",
        actorId,
      );
      if (recipient.email) {
        await deliverByEmail(id, recipient.email, title, body, path);
      }
    }
  } catch (error) {
    console.error("Could not notify the Flare's owner", error);
  }
}

/**
 * "Zach has the Perona you're looking for" — a showcase answering a
 * Flare already up.
 *
 * The other half of the founder's showcase loop, and the half that
 * makes it worth posting: somebody offers a card up, and the people in
 * this room who already asked for that card are told, without the
 * shower speaking to anyone.
 *
 * Recorded as an offer-received, because that is exactly what it means
 * to the person receiving it — somebody in this room can answer your
 * Flare. The dedupe key is the pair, so one showcase tells one hunter
 * once however many times the board re-reads.
 */
export async function notifyShowcaseMatch(
  showcaseFlareId: string,
  showcaserName: string,
  hunters: { flareId: string; playerSessionId: string }[],
): Promise<void> {
  if (!isSupabaseConfigured()) return;

  try {
    const context = await flareContext(showcaseFlareId);
    if (!context) return;

    const title = `${showcaserName} has the ${context.cardName} you're looking for`;
    const body = null;
    const path = `/e/${context.code}`;
    const actorId = await playerIdForSession(context.ownerSessionId);

    for (const hunter of hunters) {
      const recipient = await notifiablePlayerForSession(hunter.playerSessionId);
      if (!recipient) continue;

      const id = await record({
        playerId: recipient.playerId,
        kind: "offer-received",
        title,
        body,
        url: path,
        dedupeKey: `showcase:${showcaseFlareId}:${hunter.flareId}`,
        actorId,
      });

      if (id) {
        await deliverByPush(
          recipient.playerId,
          title,
          body,
          path,
          "offer-received",
          actorId,
        );
        if (recipient.email) {
          await deliverByEmail(id, recipient.email, title, body, path);
        }
      }
    }
  } catch (error) {
    console.error("Could not notify the showcase's matches", error);
  }
}

/**
 * The doorbell: "the board for Friday's locals is open."
 *
 * Fired by the daily cron once a scheduled event's board has opened (the
 * store's early window or midnight of event day, whichever comes first),
 * so the board starts filling before anyone is in the building. A board
 * that opens after this run for a night that starts before the next one
 * is announced ahead: the cron passes `opensAt`, and the title says when
 * it opens rather than that it has.
 *
 * Sent to players who saved this store as a local, excluding anyone
 * already on the board; the body carries the player's own Flare count,
 * because "RSVP, and they go up when you check in" is the whole pitch.
 *
 * Push and inbox only, no email on purpose. The per-player dedupe key
 * makes every re-run of the cron free, and whoever already has theirs is
 * skipped before any work is done for them.
 */
export async function notifyBoardOpen(
  eventId: string,
  /** When the board opens, for one that has not yet. Null: it is open. */
  opensAt: number | null = null,
): Promise<void> {
  if (!isSupabaseConfigured()) return;

  try {
    const admin = getSupabaseAdmin();

    const { data: event } = await admin
      .from("events")
      .select("id, name, join_code, starts_at, store_id")
      .eq("id", eventId)
      .maybeSingle();
    if (!event?.join_code) return;

    const [{ data: store }, { data: savers }, joined] = await Promise.all([
      admin
        .from("stores")
        .select("name, timezone")
        .eq("id", event.store_id)
        .maybeSingle(),
      everyRow(() =>
        admin.from("player_locals").select("player_id").eq("store_id", event.store_id),
      ),
      // Players already on the board rang their own doorbell.
      seatedPlayers(eventId),
    ]);

    const waiting = [...new Set((savers ?? []).map((row) => row.player_id))].filter(
      (playerId) => !joined.has(playerId),
    );
    if (waiting.length === 0) return;

    const keyFor = (playerId: string) => `board-open:${eventId}:${playerId}`;
    /* Keys are long, so fewer to a request than bare ids. */
    const { data: told } = await everyRowIn(
      waiting.map(keyFor),
      (keys) => admin.from("notifications").select("dedupe_key").in("dedupe_key", keys),
      80,
    );
    const already = new Set((told ?? []).map((row) => row.dedupe_key));

    const timeZone = store?.timezone ?? "UTC";
    /* The store's day: a 7pm night in New York is already tomorrow in UTC. */
    const day = new Intl.DateTimeFormat("en-US", {
      weekday: "long",
      timeZone,
    }).format(new Date(event.starts_at));
    const storeName = store?.name ?? "your local store";
    const title =
      opensAt === null
        ? `The board is open: ${event.name} at ${storeName}`
        : `The board opens ${nightDay(opensAt, timeZone)}: ${event.name} at ${storeName}`;
    const path = `/e/${event.join_code}`;

    await forEachInBatches(
      waiting.filter((playerId) => !already.has(keyFor(playerId))),
      async (playerId) => {
        const { count } = await admin
          .from("player_wants")
          .select("id", { count: "exact", head: true })
          .eq("player_id", playerId);

        const body =
          (count ?? 0) > 0
            ? `You are looking for ${count} ${count === 1 ? "card" : "cards"}. RSVP, and ${count === 1 ? "it goes" : "they go"} up when you check in on ${day}.`
            : `Post what you are looking for and see who is coming ${day}.`;

        const id = await record({
          playerId,
          kind: "board-open",
          actorId: null,
          title,
          body,
          url: path,
          dedupeKey: keyFor(playerId),
        });

        if (id) await deliverByPush(playerId, title, body, path, "board-open");
      },
    );
  } catch (error) {
    console.error("Could not ring the board-open doorbell", error);
  }
}

/** The accounts seated at a night. A guest has nowhere to be told. */
async function seatedPlayers(eventId: string): Promise<Set<string>> {
  const admin = getSupabaseAdmin();
  const { data: seats } = await everyRow(() =>
    admin
      .from("event_participants")
      .select("player_session_id")
      .eq("event_id", eventId),
  );
  const sessionIds = (seats ?? []).map((row) => row.player_session_id);
  if (sessionIds.length === 0) return new Set();
  const { data: sessions } = await everyRowIn(sessionIds, (ids) =>
    admin.from("player_sessions").select("player_id").in("id", ids),
  );
  return new Set(
    (sessions ?? []).flatMap((row) => (row.player_id ? [row.player_id] : [])),
  );
}

/** What changed about a night, in the words its people read. Pure. */
export function nightChangeCopy(entry: {
  eventName: string;
  storeName: string;
  /** `formatEventMoment` in the store's zone: when it was going to be. */
  was: string;
  /** When it is now, or null for a night called off. */
  now: string | null;
}): { title: string; body: string } {
  const night = `${entry.eventName} at ${entry.storeName}`;
  return entry.now === null
    ? {
        title: `${night} is cancelled`,
        body: `It was ${entry.was}.`,
      }
    : {
        title: `${night} has a new time`,
        body: `Now ${entry.now}. It was ${entry.was}.`,
      };
}

/**
 * A night was called off or given a new start time: told to everyone who
 * said they were going, because they are the ones about to travel to it.
 *
 * Called once per change (events/actions.ts decides what counts as one),
 * so the key carries the moment of the change: a night moved twice tells
 * people twice, or the last thing they heard would be wrong.
 *
 * Recorded under the board-open kind, like a store post was: from the
 * store with nobody behind it, behind the "Rooms and events" switch, and
 * drawn with the storefront on every build already out.
 */
export async function notifyNightChanged(entry: {
  eventId: string;
  eventName: string;
  storeId: string;
  storeName: string;
  /** The room's code, or the store's for a night with none of its own. */
  code: string;
  was: string;
  now: string | null;
}): Promise<void> {
  if (!isSupabaseConfigured()) return;

  try {
    const { title, body } = nightChangeCopy(entry);
    /* A cancelled night's room is over; the store's page has the rest. */
    const path = entry.now === null ? `/s/${entry.storeId}` : `/e/${entry.code}`;
    const change = entry.now === null ? "cancelled" : `moved:${Date.now()}`;

    await forEachInBatches(
      [...(await seatedPlayers(entry.eventId))],
      async (playerId) => {
        const id = await record({
          playerId,
          kind: "board-open",
          title,
          body,
          url: path,
          dedupeKey: `night-change:${entry.eventId}:${playerId}:${change}`,
          actorId: null,
        });
        if (id) await deliverByPush(playerId, title, body, path, "board-open");
      },
    );
  } catch (error) {
    console.error("Could not tell a night's people it changed", error);
  }
}

/**
 * The kinds a test can imitate, with the wording each one really uses.
 *
 * Push notifications are the one part of the product that cannot be
 * checked by looking at a screen: the phone has to be locked, the app
 * has to be closed, and somebody else has to do something. This lets an
 * admin fire a real notification down the real rails at their own
 * account, so the plumbing can be proved before a Friday night.
 */
export const TEST_NOTICES = {
  "offer-received": {
    title: "Kaito offered on your Flare",
    body: "“I have the reverse holo, meet at table 4”",
  },
  "trade-confirmed": {
    title: "Kaito confirmed your Charizard trade",
    body: null,
  },
  "board-open": {
    title: "The board is open: Friday Locals at Card Cavern",
    body: "You are looking for 5 cards. RSVP, and they go up when you check in on Friday.",
  },
  "early-board": {
    title: "The Friday Locals board is open at Card Cavern",
    body: "12 cards are already wanted for Friday, and you own 3 of them. Bring the binder.",
  },
  "new-follower": {
    title: "Kaito followed you",
    body: null,
  },
  "room-flare": {
    title: "Kaito is looking for Umbreon VMAX",
    body: "It just went up in your room. Check your binder.",
  },
} as const;

export type TestNoticeKind = keyof typeof TEST_NOTICES;

/**
 * Fires one sample notification at a player, through the real path.
 *
 * Recorded in the inbox and pushed to their phones exactly as the live
 * event would be, so a failure here is a failure that would have
 * happened for real. The dedupe key carries a fresh id, because the
 * whole point is being able to press it twice.
 *
 * Returns how many devices were reached, which is the number that
 * actually answers "why did my phone not buzz".
 */
export async function sendTestNotice(
  playerId: string,
  kind: TestNoticeKind,
): Promise<{ recorded: boolean; devices: number }> {
  if (!isSupabaseConfigured()) return { recorded: false, devices: 0 };

  const sample = TEST_NOTICES[kind];
  const path = "/profile";

  const { count } = await getSupabaseAdmin()
    .from("player_devices")
    .select("id", { count: "exact", head: true })
    .eq("player_id", playerId);

  const id = await record({
    playerId,
    kind,
    title: sample.title,
    body: sample.body,
    url: path,
    dedupeKey: `test:${kind}:${playerId}:${crypto.randomUUID()}`,
    /* No actor. The recipient used to stand in for the sample's trader,
       which put the admin's own face on a row saying somebody had their
       card, and the audit read it as a notice from themselves. Kaito is
       nobody, so the row leads with the bell instead. */
    actorId: null,
  });

  /* The push wears the admin's own face, so one tap proves the picture
     path end to end; the Inbox row keeps no actor (see above). */
  if (id) {
    await deliverByPush(
      playerId,
      sample.title,
      sample.body,
      path,
      "board-open",
      playerId,
    );
  }

  return { recorded: id !== null, devices: count ?? 0 };
}

/**
 * Somebody followed you.
 *
 * The social half of the product shipped silent: follows existed, and
 * nobody was ever told one had happened. Push and inbox only, no email
 * - a follow is a nice-to-know, and an inbox full of them would teach
 * players to ignore the lane that carries offers.
 *
 * The dedupe key is the pair, so unfollow-and-refollow does not become
 * a way to poke somebody repeatedly.
 */
export async function notifyNewFollower(
  followerId: string,
  followedId: string,
): Promise<void> {
  if (!isSupabaseConfigured() || followerId === followedId) return;
  /* Never across a block, whichever side made it. */
  if (await blockedBetween(followerId, followedId)) return;

  try {
    const { data: follower } = await getSupabaseAdmin()
      .from("players")
      .select("display_name")
      .eq("id", followerId)
      .maybeSingle();

    const name = follower?.display_name ?? "A player";
    /* One line (2026-12-25): "Priya followed you", and no advice under
       it about following back. */
    const title = `${name} followed you`;
    const body = null;
    const path = `/p/${followerId}`;

    const id = await record({
      playerId: followedId,
      kind: "new-follower",
      title,
      body,
      url: path,
      dedupeKey: `follow:${followerId}:${followedId}`,
      actorId: followerId,
    });

    if (id)
      await deliverByPush(followedId, title, body, path, "new-follower", followerId);
  } catch (error) {
    console.error("Could not announce the new follower", error);
  }
}

/**
 * The requester confirmed a trade with you.
 *
 * Sent to the offer's responder — the requester tapped the button, so they
 * already know. The partner may have walked back to their table by then.
 */
export async function notifyTradeConfirmed(
  flareId: string,
  partnerSessionId: string,
  confirmerName: string,
): Promise<void> {
  if (!isSupabaseConfigured()) return;

  try {
    const context = await flareContext(flareId);
    if (!context) return;

    /* Only the requester can confirm, and the requester owns the Flare:
       the face on this notice is the Flare's owner. */
    const [recipient, actorId] = await Promise.all([
      notifiablePlayerForSession(partnerSessionId),
      playerIdForSession(context.ownerSessionId),
    ]);
    if (!recipient) return;

    /* Told, not asked (2026-12-03): one tap confirms a trade now. One
       line (2026-12-25): "Kaito confirmed your Umbreon trade". */
    const title = `${confirmerName} confirmed your ${context.cardName} trade`;
    const body = null;
    const path = `/e/${context.code}`;

    const id = await record({
      playerId: recipient.playerId,
      kind: "trade-confirmed",
      title,
      body,
      url: path,
      dedupeKey: `trade:${flareId}:${partnerSessionId}`,
      actorId,
    });

    if (id) {
      await deliverByPush(
        recipient.playerId,
        title,
        body,
        path,
        "trade-confirmed",
        actorId,
      );
      if (recipient.email) {
        await deliverByEmail(id, recipient.email, title, body, path);
      }
    }
  } catch (error) {
    console.error("Could not notify the trade partner", error);
  }
}

/**
 * A message landed in a Flare thread — the Local tab's conversations.
 *
 * ONE NOTICE PER THREAD PER SITTING, not one per message. The dedupe
 * key is thread + recipient, so the first unread message rings and the
 * rest of the burst arrives silently behind it; reading the thread
 * deletes the notice (see readThread), which is what lets the NEXT
 * message ring again. A conversation should interrupt somebody once,
 * not once per sentence.
 *
 * Push and inbox, no email: messages move at chat speed, and chat over
 * email is how a sender gets marked as spam.
 */
export async function notifyMessageReceived(
  threadId: string,
  senderId: string,
  recipientId: string,
  body: string,
  context?: { flareCardId?: string },
): Promise<void> {
  if (!isSupabaseConfigured() || senderId === recipientId) return;
  /* A confirmed trade's receipt ("✓ Traded Luffy") is a message too, and
     `notifyThreadTrade` tells them about the same tap a moment later. One
     tap is one notice: the receipt waits in the chat. */
  if (/^✓ Traded /.test(body)) return;

  try {
    const admin = getSupabaseAdmin();

    const [{ data: sender }, card] = await Promise.all([
      admin.from("players").select("display_name").eq("id", senderId).maybeSingle(),
      context?.flareCardId
        ? admin
            .from("cards")
            .select("exact_name")
            .eq("id", context.flareCardId)
            .maybeSingle()
            .then((result) => result.data)
        : Promise.resolve(null),
    ]);

    const name = sender?.display_name ?? "A player";
    const title = card?.exact_name
      ? `${name} messaged about ${card.exact_name}`
      : `${name} sent a message`;
    const preview = messagePreview(body);
    /* The thread itself, not the list: a tap lands in the conversation. */
    const path = `/local?thread=${encodeURIComponent(threadId)}`;

    const id = await record({
      playerId: recipientId,
      kind: "message-received",
      title,
      body: preview,
      url: path,
      dedupeKey: `message:${threadId}:${recipientId}`,
      actorId: senderId,
    });

    if (id)
      await deliverByPush(
        recipientId,
        title,
        preview,
        path,
        "message-received",
        senderId,
      );
  } catch (error) {
    console.error("Could not announce the message", error);
  }
}

/**
 * Somebody wrote under your Flare post.
 *
 * Once per commenter per post: the first line from a person buzzes,
 * the rest of their thoughts wait in the thread. Offers made from the
 * Feed do not come through here - the room's own "has your card"
 * notice already covers that tap.
 */
export async function notifyPostComment(
  postId: string,
  authorId: string,
  commenterId: string,
  commenterName: string,
  body: string,
  /** What was commented on: "Flare", or "pickup" for a binder pickup. */
  noun: "Flare" | "pickup" = "Flare",
): Promise<void> {
  if (!isSupabaseConfigured() || authorId === commenterId) return;
  /* Never across a block: the comment was refused anyway, and a notice
     from somebody you blocked is exactly what a block is for. */
  if (await blockedBetween(authorId, commenterId)) return;

  try {
    const title = `${commenterName} commented on your ${noun}`;
    const preview = truncatePreview(body);
    /* The post itself, not the Feed: a tap lands on what was said. */
    const path = postHref(postId);

    const id = await record({
      playerId: authorId,
      kind: "post-comment",
      title,
      body: preview,
      url: path,
      dedupeKey: `post-comment:${postId}:${commenterId}`,
      actorId: commenterId,
    });

    if (id)
      await deliverByPush(authorId, title, preview, path, "post-comment", commenterId);
  } catch (error) {
    console.error("Could not announce the comment", error);
  }
}

/**
 * Whether a nearby match writes its own inbox row. Off (2026-12-25):
 * the daily digest is the one notice for nearby matches, and a row per
 * match beside it was the same news twice. notifyNearbyMatch and the
 * matching that feeds it are kept, so switching this back on is one
 * line; src/lib/nearby/matching.ts asks it before doing any work.
 * Old rows still clear through pruneStaleNearbyNotices.
 */
export const NEARBY_MATCH_NOTICES = false;

/**
 * "Tyler is looking for your OP17 Shanks", to the HOLDER only.
 *
 * Nearby matching's one notice. The wanter hears nothing until the
 * holder answers, which keeps the room's oldest rule: a binder is never
 * broadcast, and a holder chooses to be found. The dedupe key is the
 * pair of rows, so one want and one card tell one person once however
 * often either side re-saves.
 */
export async function notifyNearbyMatch(match: {
  holderId: string;
  /** "want:<id>" or "flare:<id>": the ask this answers. */
  askKey: string;
  haveEntryId: string;
  /** The wanter, whose face leads the inbox row. */
  wanterId: string;
  wanterName: string;
  cardName: string;
  /** "4 mi" or "Under 2 mi" (shortMiles), after the card in the title. */
  milesLabel: string;
}): Promise<void> {
  if (!isSupabaseConfigured()) return;
  /* Never a notice naming somebody blocked, either way: it feeds the
     daily digest's push. The match list already leaves them out; this
     is the check that fails closed if the block table cannot be read. */
  if (await blockedBetween(match.holderId, match.wanterId)) return;

  try {
    /* One line (2026-12-25): "Zoe P wants your Umbreon · 4 mi". */
    const title = `${match.wanterName} wants your ${match.cardName} · ${match.milesLabel}`;
    const body = null;
    /* "Wanted near you", where every one of them is, grouped by card. */
    const path = WANTED_PATH;

    /*
     * Recorded, never pushed. The phone used to buzz for the first
     * three a day and once more to say there were more; now nothing
     * buzzes per match. The daily digest (src/app/api/cron/nearby-digest)
     * reads these notices at six in the evening where the holder is
     * and sends one push about everything new.
     */
    await record({
      playerId: match.holderId,
      kind: "nearby-match",
      title,
      body,
      url: path,
      dedupeKey: `nearby:${match.askKey}:${match.haveEntryId}`,
      actorId: match.wanterId,
    });
  } catch (error) {
    console.error("Could not notify the nearby match", error);
  }
}

/**
 * The daily nearby digest: one push, at six in the evening where the
 * player is, about everything new near them (src/lib/nearby/digest-copy.ts
 * has the words). Recorded first under a key that names the player's
 * local day, so a second run of the job that day finds the notice
 * already there and sends nothing. The face on the push is the person
 * the title names first.
 *
 * True when it was recorded now (and so pushed, switches allowing).
 */
export async function notifyNearbyDigest(entry: {
  playerId: string;
  dedupeKey: string;
  title: string;
  /** Null for a title-only push: Expo sends a push with no body. */
  body: string | null;
  url: string;
  actorId: string | null;
  /** The Notifications row's count, short line and faces. */
  meta?: DigestRowMeta;
}): Promise<boolean> {
  if (!isSupabaseConfigured()) return false;
  try {
    const id = await record({
      playerId: entry.playerId,
      kind: "nearby-digest",
      title: entry.title,
      body: entry.body,
      url: entry.url,
      dedupeKey: entry.dedupeKey,
      actorId: entry.actorId,
      meta: entry.meta,
    });
    if (!id) return false;
    await deliverByPush(
      entry.playerId,
      entry.title,
      entry.body,
      entry.url,
      "nearby-digest",
      entry.actorId,
    );
    return true;
  } catch (error) {
    console.error("Could not send the nearby digest", error);
    return false;
  }
}

/**
 * Night matches, the goer's side: somebody going to the same night
 * wants a card on your Have list. Counted rather than named, once a
 * day per night, because a roster grows all week and the point is to
 * open the room and look. Nobody did this, so no actor.
 */
export async function notifyNightMatchForGoer(entry: {
  playerId: string;
  eventId: string;
  eventName: string;
  storeName: string;
  /** `formatEventMoment` in the store's zone. */
  when: string;
  /** The room's code, or the store's for a room with none of its own. */
  code: string;
  count: number;
  /** YYYY-MM-DD in the store's zone: the once-a-day key. */
  day: string;
}): Promise<void> {
  if (!isSupabaseConfigured()) return;

  try {
    const n = entry.count;
    const title = `${n} ${n === 1 ? "person" : "people"} going to ${entry.eventName} ${n === 1 ? "is" : "are"} hunting cards in your binder`;
    const body = `${entry.storeName} · ${entry.when}`;
    const path = `/e/${entry.code}`;

    const id = await record({
      playerId: entry.playerId,
      kind: "night-match",
      title,
      body,
      url: path,
      dedupeKey: `night:${entry.eventId}:${entry.playerId}:${entry.day}`,
      actorId: null,
    });

    if (id) await deliverByPush(entry.playerId, title, body, path, "night-match");
  } catch (error) {
    console.error("Could not notify the goer's night matches", error);
  }
}

/** The reminder's words, pure so a test can read them without a database. */
export function nightReminderCopy(entry: {
  eventName: string;
  storeName: string;
  when: string;
  /** `nightDay`: "today" or "tomorrow", in the store's zone. */
  day: string;
  matches: number;
  bring: number;
}): { title: string; body: string } {
  const title = `${entry.eventName} is ${entry.day} at ${entry.storeName}`;
  if (entry.matches === 0) {
    return {
      title,
      body: `${entry.when}. Nothing matched yet. Post a Flare so people know what to bring.`,
    };
  }
  const matches = `${entry.matches} ${entry.matches === 1 ? "match" : "matches"} on the board`;
  const bring =
    entry.bring > 0
      ? `, ${entry.bring} ${entry.bring === 1 ? "card" : "cards"} to bring`
      : "";
  return { title, body: `${entry.when}. ${matches}${bring}.` };
}

/**
 * A reminder's sent-marker. The start time is part of it, so a night that
 * is moved after its reminder went out reminds again for the new time.
 */
export function reminderKey(
  eventId: string,
  playerId: string,
  startsAt: string,
): string {
  return `reminder:${eventId}:${playerId}:${Math.floor(Date.parse(startsAt) / 60_000)}`;
}

/**
 * The reminder: once per night per player who said Going, sent by the
 * daily cron in the day before doors, with the two numbers that decide
 * what goes in the bag. Nobody did this, so no actor; the dedupe key
 * makes a second run of the cron free.
 */
export async function notifyNightReminder(entry: {
  playerId: string;
  eventId: string;
  eventName: string;
  storeName: string;
  /** `formatEventMoment` in the store's zone. */
  when: string;
  day: string;
  startsAt: string;
  code: string;
  matches: number;
  bring: number;
}): Promise<boolean> {
  if (!isSupabaseConfigured()) return false;

  try {
    const { title, body } = nightReminderCopy(entry);
    const path = `/e/${entry.code}`;

    const id = await record({
      playerId: entry.playerId,
      kind: "night-reminder",
      title,
      body,
      url: path,
      dedupeKey: reminderKey(entry.eventId, entry.playerId, entry.startsAt),
      actorId: null,
    });

    if (id) await deliverByPush(entry.playerId, title, body, path, "night-reminder");
    return id !== null;
  } catch (error) {
    console.error("Could not send the night reminder", error);
    return false;
  }
}

/**
 * Scanned binder pages, read and ready to check. The founder: "maybe it
 * scans it, and then they'll get a notification once it's ready." One
 * notice per queue of pages, linking to the binder with the queue open.
 */
export async function notifyPagesReady(entry: {
  playerId: string;
  binderId: string;
  batchId: string;
  binderName: string;
  /** Pages read. */
  pages: number;
  /** Pages that could not be read, to retake. */
  failed: number;
}): Promise<boolean> {
  if (!isSupabaseConfigured()) return false;

  try {
    const { title, body } = pagesReadyCopy(entry.pages, entry.binderName, entry.failed);
    const path = `/profile/binders/${entry.binderId}?scan=${entry.batchId}`;

    const id = await record({
      playerId: entry.playerId,
      kind: "pages-ready",
      title,
      body,
      url: path,
      dedupeKey: `pages:${entry.batchId}`,
      actorId: null,
    });

    if (id) await deliverByPush(entry.playerId, title, body, path, "pages-ready");
    return id !== null;
  } catch (error) {
    console.error("Could not announce the scanned pages", error);
    return false;
  }
}

/**
 * "Your 5 pages are ready to check" / "Check them and add them to Trade
 * binder." A queue none of whose pages could be read says so, rather
 * than inviting a check of nothing; one with some failures counts them.
 */
export function pagesReadyCopy(
  pages: number,
  binderName: string,
  failed = 0,
): { title: string; body: string } {
  if (pages === 0) {
    return {
      title:
        failed === 1 ? "Your page couldn't be read" : "Your pages couldn't be read",
      body: "Open them to retake the photos.",
    };
  }
  const them = pages === 1 ? "it" : "them";
  return {
    title:
      pages === 1
        ? "Your page is ready to check"
        : `Your ${pages} pages are ready to check`,
    body:
      failed > 0
        ? `Check ${them} and add ${them} to ${binderName}. ${failed} couldn't be read; retake ${failed === 1 ? "it" : "them"} there.`
        : `Check ${them} and add ${them} to ${binderName}.`,
  };
}

/**
 * Night matches, the roster's side: somebody just said Going and wants
 * a card you hold. Once per (night, goer), with the goer's face on it.
 */
export async function notifyNightMatchForHolder(entry: {
  holderId: string;
  goerId: string;
  goerName: string;
  cardName: string;
  eventId: string;
  eventName: string;
  storeName: string;
  when: string;
  code: string;
}): Promise<void> {
  if (!isSupabaseConfigured()) return;

  try {
    const title = `${entry.goerName} is going to ${entry.eventName} and wants your ${entry.cardName}`;
    const body = `${entry.storeName} · ${entry.when}`;
    const path = `/e/${entry.code}`;

    const id = await record({
      playerId: entry.holderId,
      kind: "night-match",
      title,
      body,
      url: path,
      dedupeKey: `night:${entry.eventId}:${entry.holderId}:${entry.goerId}`,
      actorId: entry.goerId,
    });

    if (id)
      await deliverByPush(
        entry.holderId,
        title,
        body,
        path,
        "night-match",
        entry.goerId,
      );
  } catch (error) {
    console.error("Could not notify the holder's night match", error);
  }
}

/**
 * The partner said yes: the author hears the trade is confirmed. Both
 * sides are paid by then, so this can say so.
 */
export async function notifyTradeAcknowledged(
  flareId: string,
  requesterSessionId: string,
  partnerName: string,
  partnerSessionId: string,
): Promise<void> {
  if (!isSupabaseConfigured()) return;

  try {
    const context = await flareContext(flareId);
    if (!context) return;

    const [recipient, actorId] = await Promise.all([
      notifiablePlayerForSession(requesterSessionId),
      playerIdForSession(partnerSessionId),
    ]);
    if (!recipient) return;

    const title = `${partnerName} confirmed your ${context.cardName} trade`;
    const body = null;
    const path = `/e/${context.code}`;

    const id = await record({
      playerId: recipient.playerId,
      kind: "trade-confirmed",
      title,
      body,
      url: path,
      dedupeKey: `trade-ack:${flareId}:${requesterSessionId}`,
      actorId,
    });

    if (id)
      await deliverByPush(
        recipient.playerId,
        title,
        body,
        path,
        "trade-confirmed",
        actorId,
      );
  } catch (error) {
    console.error("Could not notify the trade's author", error);
  }
}

/**
 * "We traded", said in a conversation, and the answer to it.
 *
 * Three moments, one voice. The person on the other end is asked, not
 * told ("did you?"); the one who said it hears whether the other side
 * agreed. Push and inbox, no email, at chat speed like the messages
 * around it. Recorded under the trade kind the room's notices use.
 */
export async function notifyThreadTrade(
  threadId: string,
  tradeId: string,
  actorId: string,
  recipientId: string,
  moment: "proposed" | "confirmed" | "declined",
): Promise<void> {
  if (!isSupabaseConfigured() || actorId === recipientId) return;

  try {
    const admin = getSupabaseAdmin();
    const [{ data: actor }, { data: trade }] = await Promise.all([
      admin.from("players").select("display_name").eq("id", actorId).maybeSingle(),
      admin.from("trades").select("card_id").eq("id", tradeId).maybeSingle(),
    ]);
    const { data: card } = trade
      ? await admin
          .from("cards")
          .select("exact_name")
          .eq("id", trade.card_id)
          .maybeSingle()
      : { data: null };

    const name = actor?.display_name ?? "A player";
    const cardName = card?.exact_name ?? "a card";
    const title =
      moment === "proposed"
        ? `${name} says you traded ${cardName}. Did you?`
        : moment === "confirmed"
          ? `${name} confirmed your ${cardName} trade`
          : `${name} said that trade did not happen`;
    const body =
      moment === "proposed"
        ? "Tap Yes in the conversation to confirm it."
        : moment === "confirmed"
          ? null
          : "It will not count. Talk it over in the conversation.";
    /* The conversation itself, not the list, as a message's notice does. */
    const path = `/local?thread=${encodeURIComponent(threadId)}`;

    const id = await record({
      playerId: recipientId,
      kind: "trade-confirmed",
      title,
      body,
      url: path,
      dedupeKey: `thread-trade:${tradeId}:${moment}:${recipientId}`,
      actorId,
    });

    if (id)
      await deliverByPush(recipientId, title, body, path, "trade-confirmed", actorId);
  } catch (error) {
    console.error("Could not announce the conversation's trade", error);
  }
}

/**
 * "Did you and Maya trade?", the day after an offer was agreed in chat
 * and nobody confirmed it (trade-check.ts decides which). The trade only
 * counts, and the binders only move, once somebody says it happened, and
 * by the next day both have put the chat away. Asked of both sides, once
 * per offer each. Never says they did, or that they should have.
 */
export async function notifyTradeCheck(entry: {
  offerId: string;
  threadId: string;
  playerId: string;
  otherId: string;
  otherName: string;
}): Promise<boolean> {
  if (!isSupabaseConfigured()) return false;

  try {
    const title = `Did you and ${entry.otherName} trade?`;
    const body = "Confirm it in your chat.";
    const path = `/local?thread=${encodeURIComponent(entry.threadId)}`;

    const id = await record({
      playerId: entry.playerId,
      kind: "trade-confirmed",
      title,
      body,
      url: path,
      dedupeKey: `trade-check:${entry.offerId}:${entry.playerId}`,
      actorId: entry.otherId,
    });

    if (id)
      await deliverByPush(
        entry.playerId,
        title,
        body,
        path,
        "trade-confirmed",
        entry.otherId,
      );
    return id !== null;
  } catch (error) {
    console.error("Could not ask about an agreed trade", error);
    return false;
  }
}

/**
 * Somebody bought you a cosmetic. It used to arrive in silence, seen only
 * by opening the Shop, which is where a tap goes: the banner there offers
 * to put it on. Once per gift, by the key a gift is paid for under.
 */
export async function notifyGift(
  fromId: string,
  toId: string,
  item: { slug: string; name: string },
  note: string | null,
): Promise<void> {
  if (!isSupabaseConfigured() || fromId === toId) return;

  try {
    if (await blockedBetween(fromId, toId)) return;
    const { data: from } = await getSupabaseAdmin()
      .from("players")
      .select("display_name")
      .eq("id", fromId)
      .maybeSingle();

    const title = giftedLine(from?.display_name ?? "A player", item.name);
    const said = note?.trim();
    /* A lock screen is no place for a note a message would be refused for. */
    const body =
      said && !isObjectionable(said)
        ? `They said: “${truncatePreview(said)}”`
        : "It's yours. Tap to put it on.";
    const path = "/shop";

    const id = await record({
      playerId: toId,
      kind: "gift-received",
      title,
      body,
      url: path,
      dedupeKey: `gift:${fromId}:${toId}:${item.slug}`,
      actorId: fromId,
    });

    if (id) await deliverByPush(toId, title, body, path, "gift-received", fromId);
  } catch (error) {
    console.error("Could not announce the gift", error);
  }
}

/**
 * A store you follow posted an update.
 *
 * The founder: "a store announcing 'OP-12 prerelease Saturday, 20
 * seats' as a Flare-shaped post to its followers. This is the thing
 * that makes following worth it." So a follow earns a push: the
 * store's name in the title, the post's own title as the body, and
 * the store's page one tap away.
 *
 * Sent to every follower (a `player_locals` row) except the store's
 * own staff, who wrote it. Push and inbox only, no email - a shop that
 * posts on Tuesday and Thursday would train an inbox to ignore it.
 * And capped: after the second post of a day the rest post quietly,
 * so a store cannot buzz its followers ten times before lunch.
 *
 * Recorded under the board-open kind, the one notice that is already
 * "from the store, with nobody behind it" - the inbox leads it with
 * the storefront. The kinds are a check constraint in the database,
 * and this round ships no migration; a kind of its own is a one-line
 * migration when the founder wants the inbox to tell the two apart.
 */
export async function notifyStorePost(
  storeId: string,
  postId: string,
  postTitle: string,
): Promise<void> {
  if (!isSupabaseConfigured()) return;

  try {
    const admin = getSupabaseAdmin();
    const dayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

    const [{ data: store }, { count: today }, { data: locals }, { data: staff }] =
      await Promise.all([
        admin.from("stores").select("name").eq("id", storeId).maybeSingle(),
        admin
          .from("store_posts")
          .select("id", { count: "exact", head: true })
          .eq("store_id", storeId)
          .gte("published_at", dayAgo),
        admin.from("player_locals").select("player_id").eq("store_id", storeId),
        admin.from("store_members").select("user_id").eq("store_id", storeId),
      ]);

    if (!store) return;
    /* This post is already counted: the third of the day posts quietly. */
    if ((today ?? 0) > STORE_POST_NOTICES_PER_DAY) return;

    const followers = new Set((locals ?? []).map((row) => row.player_id));
    if (followers.size === 0) return;

    const staffUsers = (staff ?? []).map((row) => row.user_id);
    if (staffUsers.length > 0) {
      const { data: staffPlayers } = await admin
        .from("players")
        .select("id")
        .in("user_id", staffUsers);
      for (const row of staffPlayers ?? []) followers.delete(row.id);
    }
    if (followers.size === 0) return;

    const title = `${store.name} posted an update`;
    const body = truncatePreview(postTitle);
    const path = `/s/${storeId}`;

    await forEachInBatches([...followers], async (playerId) => {
      const id = await record({
        playerId,
        kind: "store-post",
        title,
        body,
        url: path,
        dedupeKey: `store-post:${postId}:${playerId}`,
        actorId: null,
      });

      if (id) await deliverByPush(playerId, title, body, path, "store-post");
    });
  } catch (error) {
    console.error("Could not tell the followers about the store post", error);
  }
}

/**
 * cardflare answered: "CardFlare Support" or "CardFlare Team", never the
 * person who wrote it (src/lib/support/support.ts). A tap opens the
 * conversation.
 */
export async function notifySupportReply(
  playerId: string,
  queue: "support" | "suggestions",
  body: string,
): Promise<void> {
  if (!isSupabaseConfigured()) return;
  try {
    const title = queue === "suggestions" ? "CardFlare Team" : "CardFlare Support";
    const preview = truncatePreview(body);
    const path = `/support/${queue}`;
    const id = await record({
      playerId,
      kind: "support-reply",
      title,
      body: preview,
      url: path,
      /* Every answer is its own notice. */
      dedupeKey: `support-reply:${playerId}:${Date.now()}`,
      actorId: null,
    });
    if (id) await deliverByPush(playerId, title, preview, path, "support-reply");
  } catch (error) {
    console.error("Could not announce the support reply", error);
  }
}

/**
 * A store answered the player (the store inbox, 2026-12-25). Titled with
 * the store's name, never the person who typed it; a tap opens the
 * conversation on the store's page. One notice per message.
 */
export async function notifyStoreReply(
  playerId: string,
  storeName: string,
  body: string,
  storeId: string,
  messageId?: string,
): Promise<void> {
  if (!isSupabaseConfigured()) return;
  try {
    const title = storeName;
    const preview = truncatePreview(body);
    const path = `/s/${storeId}/message`;
    const id = await record({
      playerId,
      kind: "store-reply",
      title,
      body: preview,
      url: path,
      /* Every answer is its own notice. */
      dedupeKey: `store-reply:${playerId}:${messageId ?? Date.now()}`,
      actorId: null,
    });
    if (id) await deliverByPush(playerId, title, preview, path, "store-reply");
  } catch (error) {
    console.error("Could not announce the store reply", error);
  }
}

/** Somebody wrote in: told to everyone with support access. */
export async function notifySupportNew(
  staffIds: string[],
  queue: "support" | "suggestions",
  playerName: string,
  body: string,
  threadId: string,
): Promise<void> {
  if (!isSupabaseConfigured() || staffIds.length === 0) return;
  const title = `${queue === "suggestions" ? "Suggestion" : "Support"}: ${playerName}`;
  const preview = truncatePreview(body);
  const path = `/support/t/${threadId}`;
  const stamp = Date.now();
  await Promise.all(
    staffIds.map(async (staffId) => {
      try {
        const id = await record({
          playerId: staffId,
          kind: "support-new",
          title,
          body: preview,
          url: path,
          dedupeKey: `support-new:${staffId}:${threadId}:${stamp}`,
          actorId: null,
        });
        if (id) await deliverByPush(staffId, title, preview, path, "support-new");
      } catch (error) {
        console.error("Could not tell staff about a message", error);
      }
    }),
  );
}

/**
 * A referral paid (referrals.ts): both players get the same notice, each
 * naming the other and wearing their face. Once per side, by the dedupe
 * key, however often the payout is checked. A tap opens Referrals.
 */
export async function notifyReferralReward(
  inviterId: string,
  inviteeId: string,
): Promise<void> {
  if (!isSupabaseConfigured()) return;
  try {
    const { data } = await getSupabaseAdmin()
      .from("players")
      .select("id, display_name")
      .in("id", [inviterId, inviteeId]);
    const name = (id: string) =>
      (data ?? []).find((row) => row.id === id)?.display_name ?? "your friend";
    const sides = [
      { to: inviterId, other: inviteeId, side: "inviter", body: REWARD_NOTICE_BODY },
      {
        to: inviteeId,
        other: inviterId,
        side: "invitee",
        body: REWARD_NOTICE_BODY_INVITEE,
      },
    ] as const;
    await Promise.all(
      sides.map(async ({ to, other, side, body }) => {
        const title = rewardNoticeTitle(name(other));
        const id = await record({
          playerId: to,
          kind: "referral-reward",
          title,
          body,
          url: REFERRALS_PATH,
          dedupeKey: `referral-reward:${inviteeId}:${side}`,
          actorId: other,
        });
        if (id) {
          await deliverByPush(
            to,
            title,
            body,
            REFERRALS_PATH,
            "referral-reward",
            other,
          );
        }
      }),
    );
  } catch (error) {
    console.error("Could not announce the referral reward", error);
  }
}
