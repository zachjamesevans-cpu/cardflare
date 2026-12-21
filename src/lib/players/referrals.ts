import "server-only";

import { afterResponse } from "@/lib/after-response";
import { notifyReferralReward } from "@/lib/notifications/notify";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase/admin";
import type { ReferralRow } from "@/lib/supabase/types";

import { avatarSrc } from "./profile-image";
import {
  MONTHLY_REFERRAL_CAP,
  REFERRAL_EMBERS,
  daysLeftToAddInviter,
  inviteHandle,
  inviterRefusal,
  inviteLink,
  referralPopupOwed,
  referralProgress,
  utcDay,
  type InviterRefusal,
  type InviteView,
  type ReferralFacts,
  type ReferralFriend,
  type ReferralPerson,
  type ReferralProgress,
  type ReferralsPage,
} from "./referral-rules";

/**
 * Referrals, the database side. The rules are referral-rules.ts; the
 * tables are 20261208090000_referrals.sql.
 *
 * Evaluated lazily and idempotently. Nothing runs on a timer: a
 * referral is checked when either side opens Referrals, when the
 * invitee opens the app or the Feed (touchReferrals, at most every few
 * minutes per player), and the payout itself is one database function
 * whose ledger refs can only ever land once. Checking a hundred times
 * pays once.
 *
 * Every read fails toward "nothing": before the migration has run the
 * tables are missing, and the screens show no referral rather than one
 * that cannot be finished.
 */

/* The shapes both platforms read live with the rules (referral-rules.ts). */
export type { InviteView, ReferralFriend, ReferralPerson, ReferralsPage };

/* How many friends the page checks and lists, newest first. */
const LIST_LIMIT = 50;
/** Referrals checked side by side when the page opens. */
const CHECKS_AT_ONCE = 8;

type PlayerBits = {
  id: string;
  display_name: string;
  handle: string;
  avatar_url: string | null;
  created_at: string;
};

function person(row: PlayerBits): ReferralPerson {
  return {
    playerId: row.id,
    displayName: row.display_name,
    handle: row.handle,
    avatarUrl: avatarSrc(row.avatar_url),
  };
}

/** A player by @handle, or null. */
export async function playerByHandle(
  input: string | null | undefined,
): Promise<(ReferralPerson & { createdAt: string }) | null> {
  const handle = inviteHandle(input);
  if (!handle || !isSupabaseConfigured()) return null;
  try {
    const { data, error } = await getSupabaseAdmin()
      .from("players")
      .select("id, display_name, handle, avatar_url, created_at")
      .eq("handle", handle)
      .maybeSingle();
    if (error || !data) return null;
    return { ...person(data), createdAt: data.created_at };
  } catch {
    return null;
  }
}

async function playerBits(playerId: string): Promise<PlayerBits | null> {
  const { data, error } = await getSupabaseAdmin()
    .from("players")
    .select("id, display_name, handle, avatar_url, created_at")
    .eq("id", playerId)
    .maybeSingle();
  if (error || !data) return null;
  return data;
}

/* --- Active days -------------------------------------------------- */

/* Days already written by this instance, so a busy player costs one
   insert a day rather than one a request. Capped so it cannot grow. */
const written = new Set<string>();
const WRITTEN_CAP = 5000;

/**
 * Files today as a day this player used cardflare. Idempotent: the
 * primary key takes one row per player per day. True when today is new.
 */
export async function recordActiveDay(
  playerId: string,
  now: Date = new Date(),
): Promise<boolean> {
  if (!isSupabaseConfigured()) return false;
  const day = utcDay(now);
  const key = `${playerId}:${day}`;
  if (written.has(key)) return false;
  try {
    const { error } = await getSupabaseAdmin()
      .from("player_active_days")
      .insert({ player_id: playerId, day });
    if (written.size >= WRITTEN_CAP) written.clear();
    written.add(key);
    if (error) {
      if (error.code !== "23505")
        console.error("Could not record an active day", error);
      return false;
    }
    return true;
  } catch (caught) {
    console.error("Could not record an active day", caught);
    return false;
  }
}

async function activeDaysOf(playerId: string): Promise<string[]> {
  const { data, error } = await getSupabaseAdmin()
    .from("player_active_days")
    .select("day")
    .eq("player_id", playerId)
    .order("day", { ascending: true })
    .limit(400);
  if (error) return [];
  return (data ?? []).map((row) => row.day);
}

/* Per instance: when each player's referral was last checked by a touch. */
const touched = new Map<string, number>();
const TOUCH_EVERY_MS = 5 * 60 * 1000;

/**
 * A signed-in player opened the app or the Feed: file the day, and check
 * their own referral (as the invitee) so a reward pays the moment it is
 * earned. After the response, never in its way, and at most every few
 * minutes per player on one instance.
 */
export function touchReferrals(playerId: string): void {
  if (!isSupabaseConfigured()) return;
  const last = touched.get(playerId) ?? 0;
  if (Date.now() - last < TOUCH_EVERY_MS) return;
  if (touched.size >= WRITTEN_CAP) touched.clear();
  touched.set(playerId, Date.now());
  afterResponse(async () => {
    await recordActiveDay(playerId);
    await checkOwnReferral(playerId);
  });
}

/** The forgetful half, for tests. */
export function resetReferralMemory(): void {
  written.clear();
  touched.clear();
}

/* --- Facts -------------------------------------------------------- */

/**
 * Confirmed trades with an ACCOUNT other than the inviter. A trade
 * counts once the partner said yes (acknowledged) and nobody disputed
 * it. A guest partner has no account and does not count: it could be
 * anybody, the inviter included.
 */
export async function tradesWithOthers(
  playerId: string,
  inviterId: string,
): Promise<number> {
  const admin = getSupabaseAdmin();
  const { data: sessions } = await admin
    .from("player_sessions")
    .select("id")
    .eq("player_id", playerId);
  const mine = new Set((sessions ?? []).map((row) => row.id));
  const columns =
    "id, requester_player_id, holder_player_id, requester_session_id, holder_session_id, acknowledged_at, disputed_at";
  const list = [...mine].join(",");
  const [byAccount, bySession] = await Promise.all([
    admin
      .from("trades")
      .select(columns)
      .or(`requester_player_id.eq.${playerId},holder_player_id.eq.${playerId}`)
      .limit(200),
    mine.size > 0
      ? admin
          .from("trades")
          .select(columns)
          .or(`requester_session_id.in.(${list}),holder_session_id.in.(${list})`)
          .limit(200)
      : Promise.resolve({ data: [] as never[], error: null }),
  ]);

  type Trade = NonNullable<typeof byAccount.data>[number];
  const trades = new Map<string, Trade>();
  for (const trade of [...(byAccount.data ?? []), ...(bySession.data ?? [])]) {
    if (trade.acknowledged_at && !trade.disputed_at) trades.set(trade.id, trade);
  }

  /* The other side of each: an account, or a session to look up. */
  const others: { player: string | null; session: string | null }[] = [];
  for (const trade of trades.values()) {
    const iAmRequester =
      trade.requester_player_id === playerId ||
      (trade.requester_session_id !== null && mine.has(trade.requester_session_id));
    others.push({
      player: iAmRequester ? trade.holder_player_id : trade.requester_player_id,
      session: iAmRequester ? trade.holder_session_id : trade.requester_session_id,
    });
  }
  const lookups = [
    ...new Set(
      others
        .filter((other) => !other.player && other.session && !mine.has(other.session))
        .map((other) => other.session as string),
    ),
  ];
  const owners = new Map<string, string | null>();
  if (lookups.length > 0) {
    const { data } = await admin
      .from("player_sessions")
      .select("id, player_id")
      .in("id", lookups);
    for (const row of data ?? []) owners.set(row.id, row.player_id);
  }

  return others.filter((other) => {
    const account =
      other.player ?? (other.session ? (owners.get(other.session) ?? null) : null);
    return account !== null && account !== playerId && account !== inviterId;
  }).length;
}

/** Cards in every binder of theirs, copies counted. */
async function binderCardsOf(playerId: string): Promise<number> {
  const admin = getSupabaseAdmin();
  const { data: binders } = await admin
    .from("binders")
    .select("id")
    .eq("player_id", playerId);
  const ids = (binders ?? []).map((row) => row.id);
  if (ids.length === 0) return 0;
  const { data: cards } = await admin
    .from("binder_cards")
    .select("quantity")
    .in("binder_id", ids)
    .limit(1000);
  return (cards ?? []).reduce((sum, row) => sum + Math.max(1, row.quantity ?? 1), 0);
}

async function gamesOf(playerId: string): Promise<number> {
  const { count } = await getSupabaseAdmin()
    .from("player_games")
    .select("player_id", { count: "exact", head: true })
    .eq("player_id", playerId);
  return count ?? 0;
}

/** Everything the rules need about one invitee. */
export async function referralFacts(
  row: ReferralRow,
  invitee: PlayerBits,
): Promise<ReferralFacts> {
  if (row.rewarded_at) {
    /* Paid: nothing left to count. */
    return {
      inviteeCreatedAt: invitee.created_at,
      hasPicture: Boolean(invitee.avatar_url),
      games: 0,
      tradesWithOthers: 0,
      binderCards: 0,
      activeDays: [],
      qualifiedAt: row.qualified_at,
      rewardedAt: row.rewarded_at,
    };
  }
  const [games, trades, binderCards, activeDays] = await Promise.all([
    gamesOf(invitee.id),
    tradesWithOthers(invitee.id, row.inviter_id),
    binderCardsOf(invitee.id),
    activeDaysOf(invitee.id),
  ]);
  return {
    inviteeCreatedAt: invitee.created_at,
    hasPicture: Boolean(invitee.avatar_url),
    games,
    tradesWithOthers: trades,
    binderCards,
    activeDays,
    qualifiedAt: row.qualified_at,
    rewardedAt: row.rewarded_at,
  };
}

/* --- Paying ------------------------------------------------------- */

/**
 * Checks one referral and pays it if every rule is met. Idempotent: the
 * qualified stamp is written once, and pay_referral answers "already"
 * after the first payout. A payout over the inviter's monthly limit
 * stays qualified and pays on a check in a later month.
 */
export async function evaluateReferral(
  row: ReferralRow,
  invitee: PlayerBits,
  now: Date = new Date(),
): Promise<ReferralProgress> {
  const facts = await referralFacts(row, invitee);
  const progress = referralProgress(facts, now);
  if (row.rewarded_at || !progress.qualifies) return progress;

  const admin = getSupabaseAdmin();
  if (!row.qualified_at) {
    const at = now.toISOString();
    const { error } = await admin
      .from("referrals")
      .update({ qualified_at: at })
      .eq("id", row.id)
      .is("qualified_at", null);
    if (error) {
      console.error("Could not mark a referral qualified", error);
      return progress;
    }
  }

  const { data, error } = await admin.rpc("pay_referral", {
    target_referral: row.id,
    amount: REFERRAL_EMBERS,
    monthly_cap: MONTHLY_REFERRAL_CAP,
  });
  if (error) {
    console.error("Could not pay a referral", error);
    return progress;
  }
  if (data === "paid" || data === "already") {
    if (data === "paid") await notifyReferralReward(row.inviter_id, row.invitee_id);
    return referralProgress(
      {
        ...facts,
        qualifiedAt: facts.qualifiedAt ?? now.toISOString(),
        rewardedAt: now.toISOString(),
      },
      now,
    );
  }
  /* "capped": shown as counting next month. */
  return progress;
}

async function invitedRow(inviteeId: string): Promise<ReferralRow | null> {
  const { data, error } = await getSupabaseAdmin()
    .from("referrals")
    .select("*")
    .eq("invitee_id", inviteeId)
    .maybeSingle();
  if (error || !data) return null;
  return data;
}

/** The invitee's own referral, checked and paid if due. Never throws. */
export async function checkOwnReferral(playerId: string): Promise<void> {
  if (!isSupabaseConfigured()) return;
  try {
    const row = await invitedRow(playerId);
    if (!row || row.rewarded_at) return;
    const invitee = await playerBits(playerId);
    if (invitee) await evaluateReferral(row, invitee);
  } catch (caught) {
    console.error("Could not check a referral", caught);
  }
}

/* --- Adding an inviter -------------------------------------------- */

export type AddInviterOutcome =
  | { ok: true; inviter: ReferralPerson }
  | { ok: false; refusal: InviterRefusal | "failed" };

/**
 * Names this player's inviter, once. Every rule is checked here, on the
 * server: the handle exists, it is not them, they have no inviter yet,
 * the inviter is not somebody they invited, and the account is inside
 * its first ADD_INVITER_DAYS days. The unique index on invitee_id is
 * the last word on "only one inviter ever".
 */
export async function addInviter(
  inviteeId: string,
  handleInput: string,
  source: "signup" | "later",
  now: Date = new Date(),
): Promise<AddInviterOutcome> {
  if (!isSupabaseConfigured()) return { ok: false, refusal: "failed" };
  try {
    const [inviter, invitee, existing] = await Promise.all([
      playerByHandle(handleInput),
      playerBits(inviteeId),
      invitedRow(inviteeId),
    ]);
    if (!invitee) return { ok: false, refusal: "failed" };
    const invitedThem = inviter
      ? (await invitedRow(inviter.playerId))?.inviter_id === inviteeId
      : false;
    const refusal = inviterRefusal({
      inviteeId,
      inviteeCreatedAt: invitee.created_at,
      inviterId: inviter?.playerId ?? null,
      hasInviter: Boolean(existing),
      invitedThem,
      now,
    });
    if (refusal || !inviter) return { ok: false, refusal: refusal ?? "not-found" };

    const { error } = await getSupabaseAdmin()
      .from("referrals")
      .insert({ inviter_id: inviter.playerId, invitee_id: inviteeId, source });
    if (error) {
      if (error.code === "23505") return { ok: false, refusal: "has-inviter" };
      console.error("Could not add an inviter", error);
      return { ok: false, refusal: "failed" };
    }
    return {
      ok: true,
      inviter: {
        playerId: inviter.playerId,
        displayName: inviter.displayName,
        handle: inviter.handle,
        avatarUrl: inviter.avatarUrl,
      },
    };
  } catch (caught) {
    console.error("Could not add an inviter", caught);
    return { ok: false, refusal: "failed" };
  }
}

/**
 * Names the inviter for an account sign-up just made. Never throws and
 * never fails the sign-up: the handle was checked before the account
 * existed, and a later refusal (a race) only costs the referral.
 */
export async function inviterAtSignup(userId: string, handle: string): Promise<void> {
  if (!isSupabaseConfigured() || !inviteHandle(handle)) return;
  try {
    const { data } = await getSupabaseAdmin()
      .from("players")
      .select("id")
      .eq("user_id", userId)
      .maybeSingle();
    if (data) await addInviter(data.id, handle, "signup");
  } catch (caught) {
    console.error("Could not name the inviter at sign-up", caught);
  }
}

/* --- The invite link ---------------------------------------------- */

/** What /i/<handle> shows, on the website and in the app. */
export async function inviteView(
  handleInput: string,
  viewerId: string | null,
  now: Date = new Date(),
): Promise<InviteView> {
  const inviter = await playerByHandle(handleInput);
  if (!inviter) return { inviter: null, viewer: null };
  const shown: ReferralPerson = {
    playerId: inviter.playerId,
    displayName: inviter.displayName,
    handle: inviter.handle,
    avatarUrl: inviter.avatarUrl,
  };
  if (!viewerId) return { inviter: shown, viewer: null };
  try {
    const [viewer, existing, theirs] = await Promise.all([
      playerBits(viewerId),
      invitedRow(viewerId),
      invitedRow(inviter.playerId),
    ]);
    if (!viewer) return { inviter: shown, viewer: null };
    return {
      inviter: shown,
      viewer: {
        refusal: inviterRefusal({
          inviteeId: viewerId,
          inviteeCreatedAt: viewer.created_at,
          inviterId: inviter.playerId,
          hasInviter: Boolean(existing),
          invitedThem: theirs?.inviter_id === viewerId,
          now,
        }),
        alreadyTheirs: existing?.inviter_id === inviter.playerId,
      },
    };
  } catch {
    return { inviter: shown, viewer: null };
  }
}

/* --- Settings -> Referrals ---------------------------------------- */

/**
 * Everything the Referrals page shows, with every unpaid referral of
 * theirs (both directions) checked and paid on the way.
 */
export async function referralsPage(
  playerId: string,
  now: Date = new Date(),
): Promise<ReferralsPage | null> {
  if (!isSupabaseConfigured()) return null;
  try {
    const admin = getSupabaseAdmin();
    const me = await playerBits(playerId);
    if (!me) return null;

    const [rows, own] = await Promise.all([
      admin
        .from("referrals")
        .select("*")
        .eq("inviter_id", playerId)
        .order("created_at", { ascending: false })
        .limit(LIST_LIMIT),
      invitedRow(playerId),
    ]);

    const list = rows.data ?? [];
    const ids = [
      ...list.map((row) => row.invitee_id),
      ...(own ? [own.inviter_id] : []),
    ];
    const { data: people } =
      ids.length > 0
        ? await admin
            .from("players")
            .select("id, display_name, handle, avatar_url, created_at")
            .in("id", ids)
        : { data: [] as PlayerBits[] };
    const byId = new Map((people ?? []).map((row) => [row.id, row]));

    /* A few at a time: each is half a dozen reads, and fifty friends one
       after another was most of the page's wait. Paying side by side is
       safe: pay_referral locks the inviter's row, so the monthly limit is
       counted one payout at a time whatever order they arrive in. */
    const invited = list.flatMap((row) => {
      const invitee = byId.get(row.invitee_id);
      return invitee ? [{ row, invitee }] : [];
    });
    const friends: ReferralFriend[] = [];
    for (let at = 0; at < invited.length; at += CHECKS_AT_ONCE) {
      friends.push(
        ...(await Promise.all(
          invited.slice(at, at + CHECKS_AT_ONCE).map(async ({ row, invitee }) => {
            const progress = await evaluateReferral(row, invitee, now);
            return {
              ...person(invitee),
              joinedAt: row.created_at,
              status: progress.status,
              left: progress.left,
            };
          }),
        )),
      );
    }

    let inviter: ReferralsPage["inviter"] = null;
    if (own) {
      const them = byId.get(own.inviter_id);
      const progress = await evaluateReferral(own, me, now);
      if (them)
        inviter = { ...person(them), status: progress.status, left: progress.left };
    }

    /* Counted after the checks above, so a payout they just made shows. */
    const [total, rewarded, ledger] = await Promise.all([
      admin
        .from("referrals")
        .select("id", { count: "exact", head: true })
        .eq("inviter_id", playerId),
      admin
        .from("referrals")
        .select("id", { count: "exact", head: true })
        .eq("inviter_id", playerId)
        .not("rewarded_at", "is", null),
      admin
        .from("ember_ledger")
        .select("balance_delta")
        .eq("player_id", playerId)
        .like("ref", "referral:%"),
    ]);

    return {
      handle: me.handle,
      link: inviteLink(me.handle),
      totals: {
        invited: total.count ?? friends.length,
        rewarded: rewarded.count ?? 0,
        embers: (ledger.data ?? []).reduce((sum, row) => sum + row.balance_delta, 0),
      },
      friends,
      inviter,
      addInviterDays: own ? 0 : daysLeftToAddInviter(me.created_at, now),
    };
  } catch (caught) {
    console.error("Could not read the referrals page", caught);
    return null;
  }
}

/* --- The Feed's card ---------------------------------------------- */

/** "Know other collectors?" is owed: 3 active days, never closed. */
export async function referralPopupFor(playerId: string): Promise<boolean> {
  if (!isSupabaseConfigured()) return false;
  try {
    const admin = getSupabaseAdmin();
    const [days, player] = await Promise.all([
      admin
        .from("player_active_days")
        .select("day", { count: "exact", head: true })
        .eq("player_id", playerId),
      admin
        .from("players")
        .select("referral_popup_seen_at")
        .eq("id", playerId)
        .maybeSingle(),
    ]);
    if (days.error || player.error || !player.data) return false;
    return referralPopupOwed({
      activeDays: days.count ?? 0,
      seenAt: player.data.referral_popup_seen_at ?? null,
    });
  } catch {
    return false;
  }
}

/** The Feed's card, closed for good. Idempotent: the first time is kept. */
export async function markReferralPopupSeen(playerId: string): Promise<void> {
  if (!isSupabaseConfigured()) return;
  const { error } = await getSupabaseAdmin()
    .from("players")
    .update({ referral_popup_seen_at: new Date().toISOString() })
    .eq("id", playerId)
    .is("referral_popup_seen_at", null);
  if (error) console.error("Could not close the referral card", error);
}
