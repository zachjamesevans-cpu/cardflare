import "server-only";

import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase/admin";
import type { EmberReason } from "@/lib/supabase/types";
import {
  EMBERS_ROOM_STARTED,
  ageInDays,
  checkInRef,
  mayGift,
  embersForCheckIn,
  roomStartedRef,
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

/**
 * May this player send a gift (ember-rules.ts, mayGift): two weeks old
 * and a store check-in, or a trade award from before 2026-12-03 that
 * still stands. Any failed read is "no": a
 * gift waits a moment, a farm does not get through on a blip.
 */
export async function mayGiftNow(playerId: string): Promise<boolean> {
  if (!isSupabaseConfigured()) return false;
  try {
    const admin = getSupabaseAdmin();
    const [player, awards, reversals, checkIns] = await Promise.all([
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
      admin
        .from("ember_ledger")
        .select("id", { count: "exact", head: true })
        .eq("player_id", playerId)
        .like("ref", "checkin:%"),
    ]);
    if (
      player.error ||
      awards.error ||
      reversals.error ||
      checkIns.error ||
      !player.data
    )
      return false;
    return mayGift({
      accountAgeDays: ageInDays(player.data.created_at),
      tradeAwardRefs: (awards.data ?? []).map((row) => row.ref),
      reversalRefs: (reversals.data ?? []).map((row) => row.ref),
      checkIns: checkIns.count ?? 0,
    });
  } catch (caught) {
    console.error("Could not check whether this player may gift", caught);
    return false;
  }
}

/**
 * Trades pay nothing (founder, 2026-12-03): "taking out embers from
 * trades altogether... ppl will find some way to abuse it, vs the other
 * way which is pulling up to card stores". Any reward for "we traded"
 * can be farmed by two accounts logging swaps that never happened, and
 * every guard against that is what made confirming a trade confusing.
 * Embers come from showing up at stores instead.
 *
 * Kept as the one door every confirmation path still calls, so a trade
 * is marked settled (paid_at, with nothing paid) and the late sweep
 * never revisits it. Embers already earned from trades stay earned.
 */
export async function awardTradeEmbers(
  tradeId: string,
  mode: "acknowledged" | "late",
): Promise<void> {
  void mode;
  if (!isSupabaseConfigured()) return;
  try {
    await getSupabaseAdmin()
      .from("trades")
      .update({ paid_at: new Date().toISOString() })
      .eq("id", tradeId)
      .is("paid_at", null);
  } catch (caught) {
    console.error("Could not settle the trade", caught);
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
