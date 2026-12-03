import "server-only";

import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase/admin";
import type { EmberReason } from "@/lib/supabase/types";
import {
  EMBERS_ROOM_STARTED,
  SEASON_DAYS,
  WEEKLY_CEILING,
  ageInDays,
  checkInRef,
  mayGift,
  embersForCheckIn,
  embersForLateTrade,
  embersForTrade,
  roomStartedRef,
  tradeAwardRef,
  tradeReversalRef,
} from "./ember-rules";

/**
 * The Embers economy, everywhere it touches the database.
 *
 * Every movement goes through `award_embers` or `spend_embers`, the two
 * `security definer` functions in the migration, and never through a
 * plain UPDATE on `players`. That is not ceremony: the ledger row and
 * the balance have to move in one statement or a crash between them
 * leaves a player paid but unrecorded, and the affordability check has
 * to sit inside the UPDATE's WHERE or two taps on Buy both succeed.
 * Doing it here in TypeScript would reintroduce both bugs.
 */

/**
 * Hands a player some Embers, once.
 *
 * Returns false when the ref has been seen before, which is the whole
 * point of the ref: a retried trade confirmation is free.
 */
export async function awardEmbers(
  playerId: string,
  amount: number,
  reason: EmberReason,
  ref: string,
  note?: string,
): Promise<boolean> {
  if (!isSupabaseConfigured() || amount <= 0) return false;

  const { data, error } = await getSupabaseAdmin().rpc("award_embers", {
    target_player: playerId,
    amount,
    award_reason: reason,
    award_ref: ref,
    award_note: note ?? null,
  });

  if (error) {
    console.error("Could not award Embers", error);
    return false;
  }

  return data === true;
}

/**
 * Hands a player Embers WITHOUT crediting the badge.
 *
 * The founder's rule for admin grants: a gift must not show up on
 * somebody's profile as trading they did not do. So this moves the
 * spendable balance and writes `earned_delta = 0`, and the lifetime
 * total keeps meaning one thing.
 *
 * Its own function rather than a flag on `awardEmbers`, because the two
 * have different invariants and a boolean argument is how somebody
 * eventually passes the wrong one.
 */
export async function grantSpendableEmbers(
  playerId: string,
  amount: number,
  ref: string,
  note?: string,
): Promise<boolean> {
  if (!isSupabaseConfigured() || amount <= 0) return false;

  const { data, error } = await getSupabaseAdmin().rpc("grant_embers", {
    target_player: playerId,
    amount,
    grant_ref: ref,
    grant_note: note ?? null,
  });

  if (error) {
    console.error("Could not grant Embers", error);
    return false;
  }

  return data === true;
}

/**
 * Takes Embers for a purchase, once, and only if they are there.
 *
 * False means one of: not enough Embers, or this exact purchase already
 * happened. The caller cannot tell which apart, deliberately — both mean
 * "do not hand over the goods on the strength of this call".
 */
export async function spendEmbers(
  playerId: string,
  cost: number,
  ref: string,
  note?: string,
): Promise<boolean> {
  if (!isSupabaseConfigured()) return false;

  const { data, error } = await getSupabaseAdmin().rpc("spend_embers", {
    target_player: playerId,
    cost,
    spend_ref: ref,
    spend_note: note ?? null,
  });

  if (error) {
    console.error("Could not spend Embers", error);
    return false;
  }

  return data === true;
}

/** The player behind a room session, or null for a guest. */
async function playerBehindSession(sessionId: string): Promise<string | null> {
  const { data, error } = await getSupabaseAdmin()
    .from("player_sessions")
    .select("player_id")
    .eq("id", sessionId)
    .maybeSingle();

  if (error) {
    console.error("Could not resolve the account behind a session", error);
    return null;
  }

  return data?.player_id ?? null;
}

/** Every session id an account has ever used. */
async function sessionsForPlayer(playerId: string): Promise<string[]> {
  const { data, error } = await getSupabaseAdmin()
    .from("player_sessions")
    .select("id")
    .eq("player_id", playerId);

  if (error) {
    console.error("Could not list an account's sessions", error);
    return [];
  }

  return (data ?? []).map((row) => row.id);
}

/** Takes Embers back, once per ref. See reverse_embers in the migration. */
export async function reverseEmbers(
  playerId: string,
  amount: number,
  ref: string,
  note?: string,
): Promise<boolean> {
  if (!isSupabaseConfigured() || amount <= 0) return false;

  const { data, error } = await getSupabaseAdmin().rpc("reverse_embers", {
    target_player: playerId,
    amount,
    reversal_ref: ref,
    reversal_note: note ?? null,
  });

  if (error) {
    console.error("Could not reverse Embers", error);
    return false;
  }

  return data === true;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Paid trades between two accounts this season, before the one being
 * paid now.
 *
 * Asked through sessions rather than accounts because `trades` records
 * who was in the room, and a room identity is per-device and per-event.
 * One account can hold many over a season, so "how often have we met"
 * is a question about the union of both sets.
 */
async function pairTradesThisSeason(
  a: { id: string; sessions: string[] },
  b: { id: string; sessions: string[] },
  exceptTradeId: string,
): Promise<number> {
  const admin = getSupabaseAdmin();
  const since = new Date(Date.now() - SEASON_DAYS * DAY_MS).toISOString();

  const bySessions = (from: string[], to: string[]) =>
    from.length === 0 || to.length === 0
      ? Promise.resolve({ count: 0, error: null })
      : admin
          .from("trades")
          .select("id", { count: "exact", head: true })
          .in("requester_session_id", from)
          .in("holder_session_id", to)
          .not("paid_at", "is", null)
          .is("disputed_at", null)
          .gt("confirmed_at", since)
          .neq("id", exceptTradeId);

  /* Conversation trades name accounts, not sessions, and count the
     same: the ladder is about how often two PEOPLE have met. */
  const byAccounts = (from: string, to: string) =>
    admin
      .from("trades")
      .select("id", { count: "exact", head: true })
      .eq("requester_player_id", from)
      .eq("holder_player_id", to)
      .not("paid_at", "is", null)
      .is("disputed_at", null)
      .gt("confirmed_at", since)
      .neq("id", exceptTradeId);

  const results = await Promise.all([
    bySessions(a.sessions, b.sessions),
    bySessions(b.sessions, a.sessions),
    byAccounts(a.id, b.id),
    byAccounts(b.id, a.id),
  ]);

  const failed = results.find((result) => result.error);
  if (failed) {
    /*
     * Fail toward the smaller award. Paying the new-partner rate on a
     * failed lookup would make "make the history query fail" the way to
     * farm the badge; paying as if the ladder were spent costs an honest
     * player one night's Embers on a database blip, the cheaper mistake.
     */
    console.error("Could not count a pair's trades", failed.error);
    return 99;
  }

  return results.reduce((sum, result) => sum + (result.count ?? 0), 0);
}

/** This player's paid trades in one room, before the one being paid now. */
async function roomPaidTrades(
  sessions: string[],
  eventId: string | null,
  exceptTradeId: string,
): Promise<number> {
  /* A conversation is not a room: no room ceiling applies. */
  if (!eventId || sessions.length === 0) return 0;
  const list = sessions.join(",");

  const { count, error } = await getSupabaseAdmin()
    .from("trades")
    .select("id", { count: "exact", head: true })
    .eq("event_id", eventId)
    .or(`requester_session_id.in.(${list}),holder_session_id.in.(${list})`)
    .not("paid_at", "is", null)
    .is("disputed_at", null)
    .neq("id", exceptTradeId);

  if (error) {
    console.error("Could not count a room's trades", error);
    return 99;
  }
  return count ?? 0;
}

/** Embers this player earned from trades in the last seven days. */
async function weekEarned(playerId: string): Promise<number> {
  const { data, error } = await getSupabaseAdmin()
    .from("ember_ledger")
    .select("earned_delta")
    .eq("player_id", playerId)
    .eq("reason", "trade")
    .gt("created_at", new Date(Date.now() - 7 * DAY_MS).toISOString());

  if (error) {
    /*
     * Fail toward the smaller award, like the pair and room counts
     * above. Zero here would read as "nothing earned this week" and pay
     * the full rate, so a failing ledger read would lift the weekly
     * ceiling exactly when we cannot see it. Reporting the week as
     * full pays nothing extra; an honest player loses one trade's
     * Embers to a blip.
     */
    console.error("Could not sum the week's Embers", error);
    return WEEKLY_CEILING;
  }
  return (data ?? []).reduce((sum, row) => sum + row.earned_delta, 0);
}

async function accountAge(playerId: string): Promise<number> {
  const { data } = await getSupabaseAdmin()
    .from("players")
    .select("created_at")
    .eq("id", playerId)
    .maybeSingle();
  return data ? ageInDays(data.created_at) : 0;
}

/**
 * May this player send a gift (ember-rules.ts, mayGift): two weeks old
 * and a trade award that still stands. Any failed read is "no": a
 * gift waits a moment, a farm does not get through on a blip.
 */
export async function mayGiftNow(playerId: string): Promise<boolean> {
  if (!isSupabaseConfigured()) return false;
  try {
    const admin = getSupabaseAdmin();
    const [player, awards, reversals] = await Promise.all([
      admin.from("players").select("created_at").eq("id", playerId).maybeSingle(),
      admin
        .from("ember_ledger")
        .select("ref")
        .eq("player_id", playerId)
        .eq("reason", "trade")
        .gt("earned_delta", 0)
        .limit(200),
      admin
        .from("ember_ledger")
        .select("ref")
        .eq("player_id", playerId)
        .eq("reason", "reversal")
        .like("ref", "reversal:trade:%")
        .limit(200),
    ]);
    if (player.error || awards.error || reversals.error || !player.data) return false;
    return mayGift({
      accountAgeDays: ageInDays(player.data.created_at),
      tradeAwardRefs: (awards.data ?? []).map((row) => row.ref),
      reversalRefs: (reversals.data ?? []).map((row) => row.ref),
    });
  } catch (caught) {
    console.error("Could not check whether this player may gift", caught);
    return false;
  }
}

/**
 * Pays out a trade, to both sides, once both hands are on it.
 *
 * Called after the partner acknowledged, never before: a trade is
 * confirmed when the author says so and CORROBORATED when the partner
 * does, and only the second earns. Failure here is logged and
 * swallowed - a trade that happened and did not pay is a support
 * question, a confirm that rolled back because the reward system was
 * down is a player at a counter unable to finish. The trade is the
 * product; the Embers are the garnish.
 *
 * Guests earn nothing, because there is no account to hold it.
 *
 * `late` is the other door: the partner never answered inside the
 * window, so the author gets the unconfirmed rate and the partner
 * nothing. One tap from the partner before the window closes turns it
 * into the full amount instead.
 */
export async function awardTradeEmbers(
  tradeId: string,
  mode: "acknowledged" | "late",
): Promise<void> {
  if (!isSupabaseConfigured()) return;

  try {
    const admin = getSupabaseAdmin();
    const trade = await tradeForAward(tradeId);
    if (!trade || trade.paid_at || trade.disputed_at) return;

    /* A conversation trade names its accounts outright; a room trade
       names sessions, and the account behind each is looked up. */
    const [requester, holder] = await Promise.all([
      trade.requester_player_id
        ? Promise.resolve(trade.requester_player_id)
        : trade.requester_session_id
          ? playerBehindSession(trade.requester_session_id)
          : Promise.resolve(null),
      trade.holder_player_id
        ? Promise.resolve(trade.holder_player_id)
        : trade.holder_session_id
          ? playerBehindSession(trade.holder_session_id)
          : Promise.resolve(null),
    ]);

    const now = new Date().toISOString();
    const partnerKnown = Boolean(requester && holder && requester !== holder);

    if (mode === "late") {
      /* The one whose word went unanswered: the author in a room, and
         whichever side said "We traded" in a conversation. */
      const claimant = trade.proposed_by ?? requester;
      const amount = embersForLateTrade();
      if (claimant && partnerKnown && amount > 0) {
        await awardEmbers(
          claimant,
          amount,
          "trade",
          tradeAwardRef(tradeId, claimant),
          "Trade, partner did not confirm",
        );
      }
      await admin.from("trades").update({ paid_at: now }).eq("id", tradeId);
      return;
    }

    if (!partnerKnown || !requester || !holder) {
      /* Nobody named, or the same account on both ends: on the tally,
         off the badge. Marked paid so the sweep never revisits it. */
      await admin.from("trades").update({ paid_at: now }).eq("id", tradeId);
      return;
    }

    const [rSessions, hSessions, rAge, hAge] = await Promise.all([
      sessionsForPlayer(requester),
      sessionsForPlayer(holder),
      accountAge(requester),
      accountAge(holder),
    ]);
    const pair = await pairTradesThisSeason(
      { id: requester, sessions: rSessions },
      { id: holder, sessions: hSessions },
      tradeId,
    );

    const sides = [
      { id: requester, sessions: rSessions, age: rAge, partnerAge: hAge },
      { id: holder, sessions: hSessions, age: hAge, partnerAge: rAge },
    ];

    await Promise.all(
      sides.map(async (side) => {
        const [room, week] = await Promise.all([
          roomPaidTrades(side.sessions, trade.event_id, tradeId),
          weekEarned(side.id),
        ]);
        const amount = embersForTrade({
          partnerKnown: true,
          pairTradesThisSeason: pair,
          roomPaidTrades: room,
          weekEarned: week,
          accountAgeDays: side.age,
          partnerAgeDays: side.partnerAge,
          /* A conversation trade is face to face only when its code was
             scanned; a room trade's two sides were both let in by the
             store's counter code. */
          inPerson: trade.thread_id ? Boolean(trade.in_person_at) : true,
        });
        if (amount > 0) {
          await awardEmbers(
            side.id,
            amount,
            "trade",
            tradeAwardRef(tradeId, side.id),
            trade.in_person_at ? "Trade, confirmed in person" : "Confirmed trade",
          );
        }
      }),
    );

    await admin.from("trades").update({ paid_at: now }).eq("id", tradeId);
  } catch (error) {
    console.error("Could not award Embers for a trade", error);
  }
}

/**
 * Takes back what one trade paid, both sides, and marks it disputed.
 *
 * The award ledger rows say exactly what was paid, so the reversal is
 * their mirror and nothing is guessed. Idempotent through the reversal
 * refs; a second dispute of the same trade changes nothing.
 */
export async function reverseTradeEmbers(
  tradeId: string,
  note: string,
  disputedBy: string | null,
): Promise<boolean> {
  if (!isSupabaseConfigured()) return false;

  try {
    const admin = getSupabaseAdmin();
    const { data: awards } = await admin
      .from("ember_ledger")
      .select("player_id, earned_delta")
      .like("ref", `trade:${tradeId}:%`)
      .eq("reason", "trade");

    await Promise.all(
      (awards ?? []).map((award) =>
        reverseEmbers(
          award.player_id,
          award.earned_delta,
          tradeReversalRef(tradeId, award.player_id),
          note,
        ),
      ),
    );

    const { error } = await admin
      .from("trades")
      .update({
        disputed_at: new Date().toISOString(),
        disputed_by: disputedBy,
        dispute_note: note.slice(0, 200),
        paid_at: new Date().toISOString(),
      })
      .eq("id", tradeId)
      .is("disputed_at", null);

    if (error) {
      console.error("Could not mark the trade disputed", error);
      return false;
    }
    return true;
  } catch (error) {
    console.error("Could not reverse a trade", error);
    return false;
  }
}

/** What one check-in came to: the Embers, and why that many. */
export interface CheckInResult {
  /** Paid by this check-in: 0 when today's was already paid. */
  earned: number;
  /** Today's check-in had already been paid, here or at another store. */
  alreadyToday: boolean;
  /** The store is on CardFlare Ultra, which pays five. */
  ultra: boolean;
  /** Paid for starting the store's empty room, on top: 0 or 2. */
  started?: number;
  /** The check-in seated them in the store's room. */
  inRoom?: boolean;
}

/**
 * Checking in at a game store: 1 Ember, or 5 at a CardFlare Ultra
 * store, once a day (ember-rules.ts has the founder's words). The
 * proof is being there: a check-in from the app or the website is
 * only made when the phone's position falls inside the store's pin
 * (`storeHere`), and joining a store's room by its counter code is
 * one too. Paid under the ledger's "attendance" reason, which is what
 * the store-visits milestone already counts.
 */
export async function awardCheckIn(
  playerId: string,
  storeId: string,
): Promise<CheckInResult> {
  const none: CheckInResult = { earned: 0, alreadyToday: false, ultra: false };
  if (!isSupabaseConfigured()) return none;

  try {
    const admin = getSupabaseAdmin();
    const { data: store } = await admin
      .from("stores")
      .select("tier")
      .eq("id", storeId)
      .maybeSingle();
    if (!store) return none;

    const amount = embersForCheckIn(store.tier);
    const ultra = amount > 1;
    const day = new Date().toISOString().slice(0, 10);
    const paid = await awardEmbers(
      playerId,
      amount,
      "attendance",
      checkInRef(playerId, day),
      ultra ? "Checked in at an Ultra store" : "Checked in at a store",
    );
    return paid
      ? { earned: amount, alreadyToday: false, ultra }
      : { earned: 0, alreadyToday: true, ultra };
  } catch (error) {
    console.error("Could not award a check-in", error);
    return none;
  }
}

/**
 * Joining a store's room counts as checking in there, with the old
 * corroboration kept: a counter code can be typed from anywhere, so
 * the store must have been saved before today. A phone standing in the
 * store checks in by its position instead (awardCheckIn).
 */
export async function awardRoomCheckIn(
  playerId: string,
  storeId: string,
): Promise<void> {
  if (!isSupabaseConfigured()) return;
  try {
    const { data: local } = await getSupabaseAdmin()
      .from("player_locals")
      .select("created_at")
      .eq("player_id", playerId)
      .eq("store_id", storeId)
      .maybeSingle();
    const dayStart = new Date();
    dayStart.setUTCHours(0, 0, 0, 0);
    if (!local || Date.parse(local.created_at) >= dayStart.getTime()) return;
    await awardCheckIn(playerId, storeId);
  } catch (error) {
    console.error("Could not check in from a room", error);
  }
}

/**
 * A trade as the payout reads it. `in_person_at` came with the QR
 * handshake (20261129120000_trade_in_person.sql); until that migration
 * has run the column is missing, and the read falls back to the old
 * shape rather than paying nobody.
 */
async function tradeForAward(tradeId: string) {
  const admin = getSupabaseAdmin();
  const base =
    "id, event_id, thread_id, requester_session_id, holder_session_id, requester_player_id, holder_player_id, proposed_by, paid_at, disputed_at";
  const withColumn = await admin
    .from("trades")
    .select(`${base}, in_person_at`)
    .eq("id", tradeId)
    .maybeSingle();
  if (!withColumn.error) return withColumn.data;
  const without = await admin
    .from("trades")
    .select(base)
    .eq("id", tradeId)
    .maybeSingle();
  return without.data ? { ...without.data, in_person_at: null as string | null } : null;
}

/**
 * The first-in bonus: this check-in found the store's room empty and put
 * the player in it. Once a day wherever it is (roomStartedRef), under
 * attendance, which the store-visits milestone counts without it.
 */
export async function awardRoomStarted(
  playerId: string,
  storeName: string,
): Promise<number> {
  const day = new Date().toISOString().slice(0, 10);
  const paid = await awardEmbers(
    playerId,
    EMBERS_ROOM_STARTED,
    "attendance",
    roomStartedRef(playerId, day),
    `Started the room at ${storeName}`,
  ).catch(() => false);
  return paid ? EMBERS_ROOM_STARTED : 0;
}
