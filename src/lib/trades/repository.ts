import "server-only";

import { awardTradeEmbers, reverseTradeEmbers } from "@/lib/players/embers";
import { recordTradeFound, reverseTradeFound } from "@/lib/players/hunts";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase/admin";
import type { TradeRecord } from "./schema";
import { settleTradeBinders, tradeBinderState } from "./trade-binders";
import { undoClosures } from "./trade-closures";

/**
 * Writes and reads for trades, service-role behind a proved session or an
 * authorised store viewer — the same stance as every guest table.
 */

/** Postgres unique violation: this Flare already has its trade. */
const UNIQUE_VIOLATION = "23505";

export type ConfirmOutcome =
  | { ok: true; tradeId?: string }
  | { ok: false; reason: "not-found" | "no-offer" | "unavailable" };

/**
 * Records that a Flare's trade happened, and closes the Flare.
 *
 * Only the Flare's author can confirm — a Flare that is not yours reads as
 * not found, so the action cannot be used to probe which ids exist. When a
 * partner is named they must have a standing offer on that Flare: the offer
 * row is the proof they said "I have this", and without that requirement
 * confirming would let one player write another's name into history
 * arbitrarily. A trade with somebody who never tapped "offer" is recorded
 * with no partner — still a tally mark, just an anonymous one.
 *
 * Two writes, deliberately ordered: the trade row first, the Flare's close
 * second. If the close fails the retry re-runs both, and the one-trade-per-
 * Flare index turns the duplicate insert into "already recorded" — so a
 * half-completed confirm can only ever under-close, never double-count.
 */
export async function confirmTrade(
  flareId: string,
  eventId: string,
  requesterSessionId: string,
  partnerSessionId: string | null,
): Promise<ConfirmOutcome> {
  if (!isSupabaseConfigured()) return { ok: false, reason: "unavailable" };

  const admin = getSupabaseAdmin();

  const { data: flare, error: flareError } = await admin
    .from("flares")
    .select("id, event_id, player_session_id, card_id, printing_id, quantity, status")
    .eq("id", flareId)
    .maybeSingle();

  if (flareError) {
    console.error("Could not read the Flare for a trade", flareError);
    return { ok: false, reason: "unavailable" };
  }

  if (
    !flare ||
    flare.event_id !== eventId ||
    flare.status !== "open" ||
    flare.player_session_id !== requesterSessionId
  ) {
    return { ok: false, reason: "not-found" };
  }

  if (partnerSessionId) {
    if (partnerSessionId === requesterSessionId) {
      return { ok: false, reason: "no-offer" };
    }

    const { data: offer, error: offerError } = await admin
      .from("flare_responses")
      .select("flare_id")
      .eq("flare_id", flareId)
      .eq("responder_session_id", partnerSessionId)
      .maybeSingle();

    if (offerError) {
      console.error("Could not check the partner's offer", offerError);
      return { ok: false, reason: "unavailable" };
    }

    if (!offer) return { ok: false, reason: "no-offer" };
  }

  const { data: inserted, error: insertError } = await admin
    .from("trades")
    .insert({
      event_id: eventId,
      flare_id: flareId,
      requester_session_id: requesterSessionId,
      holder_session_id: partnerSessionId,
      card_id: flare.card_id,
      printing_id: flare.printing_id,
      quantity: flare.quantity,
      /* One tap and it is done (founder, 2026-12-03), in a room as in a
         chat: trades pay nothing, so the partner has nothing to
         corroborate and is told rather than asked. */
      acknowledged_at: new Date().toISOString(),
    })
    .select("id")
    .maybeSingle();

  /*
   * A duplicate is a retry of a confirm whose close never landed — the
   * partial unique index cannot be named through supabase-js's `onConflict`,
   * so idempotency is the error code instead. Fall through to the close.
   */
  if (insertError && insertError.code !== UNIQUE_VIOLATION) {
    console.error("Could not record the trade", insertError);
    return { ok: false, reason: "unavailable" };
  }

  /*
   * The trade's id, which is what the Embers award is keyed to. On a
   * retry the insert wrote nothing, so it is read back — and it has to
   * be, or the retry pays nothing on a first attempt that recorded the
   * trade and then failed to close the Flare.
   */
  let tradeId = inserted?.id ?? null;
  let acknowledgedNow = false;

  if (!tradeId) {
    const { data: existing, error: readError } = await admin
      .from("trades")
      .select(
        "id, thread_id, proposed_by, requester_player_id, acknowledged_at, disputed_at",
      )
      .eq("flare_id", flareId)
      .maybeSingle();

    if (readError) console.error("Could not read back the trade", readError);
    tradeId = existing?.id ?? null;

    /*
     * The Flare's trade was already said in a conversation, by the other
     * side, and is waiting on the author's word. The author confirming it
     * here IS that word: the trade is acknowledged and pays, exactly as
     * the "Yes" in the conversation would have.
     */
    if (
      existing &&
      existing.thread_id &&
      !existing.acknowledged_at &&
      !existing.disputed_at &&
      existing.proposed_by &&
      existing.proposed_by !== existing.requester_player_id
    ) {
      const { data: acked } = await admin
        .from("trades")
        .update({ acknowledged_at: new Date().toISOString() })
        .eq("id", existing.id)
        .is("acknowledged_at", null)
        .is("disputed_at", null)
        .select("id")
        .maybeSingle();
      acknowledgedNow = Boolean(acked);
    }
  }

  /*
   * The binders move, as they do for a trade said in a chat. The founder:
   * "once i log and complete a trade with someone, that card gets removed
   * from my binder right?" The trade remembers that it moved them, so
   * this runs on every pass and moves cards on one: a first try that died
   * before here is finished by the retry, and a guest's side is skipped.
   */
  if (tradeId) await settleTradeBinders(tradeId);

  /*
   * Closed only while still open, so of two confirms racing each other
   * exactly one closes the Flare, and only that one counts the copies
   * and settles the trade. The other reads as done.
   */
  const { data: closed, error: closeError } = await admin
    .from("flares")
    .update({ status: "traded", updated_at: new Date().toISOString() })
    .eq("id", flareId)
    .eq("player_session_id", requesterSessionId)
    .eq("status", "open")
    .select("id")
    .maybeSingle();

  if (closeError) {
    // The tally exists; the board still shows the Flare. A retry closes it.
    console.error("Could not close the traded Flare", closeError);
    return { ok: false, reason: "unavailable" };
  }

  if (acknowledgedNow && tradeId) await awardTradeEmbers(tradeId, "acknowledged");

  if (!closed) return { ok: true, tradeId: tradeId ?? undefined };

  /* The card is in hand now: its hunt request moves, or its own count
     does. Once per trade, which the trade itself remembers. */
  if (tradeId) await recordTradeFound(tradeId);

  /*
   * The payout waits for the second hand.
   *
   * A named partner is asked "did you?" and the trade pays when they
   * say yes (acknowledgeTrade), or the author alone after the window
   * (payLateTrades). A trade with nobody named has nobody to ask and
   * nothing to pay: it is settled here, at zero, so the sweep never
   * revisits it. Keyed and survivable either way: the trade is the
   * product and the Embers are the garnish.
   */
  /* Settled at once: nothing is paid (2026-12-03), and marking it so
     keeps the late sweep from ever revisiting it. */
  if (tradeId && !acknowledgedNow) await awardTradeEmbers(tradeId, "acknowledged");

  return { ok: true, tradeId: tradeId ?? undefined };
}

/**
 * The partner's tap: "yes, we traded". The second hand on the trade,
 * and the moment it settles. Scoped to the holder's own
 * session so nobody can acknowledge a trade for somebody else.
 */
export async function acknowledgeTrade(
  tradeId: string,
  holderSessionId: string,
): Promise<
  | { ok: true; flareId: string | null; requesterSessionId: string | null }
  | { ok: false; reason: "not-found" | "unavailable" }
> {
  if (!isSupabaseConfigured()) return { ok: false, reason: "unavailable" };

  /* The Flare and author come back from the stored trade, so the push
     that follows goes to the trade's real author and nobody a request
     body names. */
  const { data, error } = await getSupabaseAdmin()
    .from("trades")
    .update({ acknowledged_at: new Date().toISOString() })
    .eq("id", tradeId)
    .eq("holder_session_id", holderSessionId)
    .is("acknowledged_at", null)
    .is("disputed_at", null)
    .select("id, flare_id, requester_session_id")
    .maybeSingle();

  if (error) {
    console.error("Could not acknowledge the trade", error);
    return { ok: false, reason: "unavailable" };
  }
  if (!data) return { ok: false, reason: "not-found" };

  await awardTradeEmbers(tradeId, "acknowledged");
  await settleTradeBinders(tradeId);
  return {
    ok: true,
    flareId: data.flare_id,
    requesterSessionId: data.requester_session_id,
  };
}

/**
 * Trades whose window closed with no answer from the partner: marked
 * settled with nothing paid, so the sweep never revisits them. Run by
 * the cron.
 */
export async function payLateTrades(windowHours: number): Promise<number> {
  if (!isSupabaseConfigured()) return 0;

  const { data, error } = await getSupabaseAdmin()
    .from("trades")
    .select("id")
    .is("paid_at", null)
    .is("acknowledged_at", null)
    .is("disputed_at", null)
    .lt(
      "confirmed_at",
      new Date(Date.now() - windowHours * 60 * 60 * 1000).toISOString(),
    )
    .limit(500);

  if (error) {
    console.error("Could not list the late trades", error);
    return 0;
  }

  for (const row of data ?? []) {
    await awardTradeEmbers(row.id, "late");
  }
  return (data ?? []).length;
}

/**
 * An admin, or a deletion, says this trade should not have paid: its
 * Embers come back from both sides and it stops counting.
 */
export async function disputeTrade(
  tradeId: string,
  note: string,
  disputedBy: string | null,
): Promise<boolean> {
  /* Only the copies this trade itself counted come off, if it counted
     any: a claim declined before its Flare closed never did. */
  await reverseTradeFound(tradeId);
  await undoClosures(tradeId, null);
  return reverseTradeEmbers(tradeId, note, disputedBy);
}

/**
 * The viewer's trades at one event, both sides, newest first.
 *
 * Card names and partner names resolved in separate queries, same reason as
 * everywhere else: the hand-written schema mirror has no relationship
 * metadata for PostgREST embeds.
 */
export async function listMyTrades(
  eventId: string,
  sessionId: string,
): Promise<TradeRecord[]> {
  if (!isSupabaseConfigured()) return [];

  const admin = getSupabaseAdmin();

  const { data, error } = await admin
    .from("trades")
    .select(
      "id, flare_id, requester_session_id, holder_session_id, card_id, quantity, confirmed_at, acknowledged_at, paid_at, disputed_at",
    )
    .eq("event_id", eventId)
    .or(`requester_session_id.eq.${sessionId},holder_session_id.eq.${sessionId}`)
    .order("confirmed_at", { ascending: false });

  if (error) {
    console.error("Could not read the viewer's trades", error);
    return [];
  }

  const rows = data ?? [];
  if (rows.length === 0) return [];

  /* The account behind this room name, if there is one: a guest has no
     binders to say anything about. */
  const { data: session } = await admin
    .from("player_sessions")
    .select("player_id")
    .eq("id", sessionId)
    .maybeSingle();
  const playerId = session?.player_id ?? null;

  const cardIds = [...new Set(rows.map((row) => row.card_id))];
  const partnerIds = [
    ...new Set(
      rows
        .map((row) =>
          row.requester_session_id === sessionId
            ? row.holder_session_id
            : row.requester_session_id,
        )
        .filter((id): id is string => !!id),
    ),
  ];

  const [cards, partners, binders] = await Promise.all([
    admin
      .from("cards")
      .select("id, exact_name, canonical_card_number")
      .in("id", cardIds),
    partnerIds.length > 0
      ? admin.from("player_sessions").select("id, display_name").in("id", partnerIds)
      : Promise.resolve({ data: [], error: null }),
    Promise.all(
      rows.map((row) =>
        playerId && row.acknowledged_at && !row.disputed_at
          ? tradeBinderState(row.id, playerId).catch(() => null)
          : null,
      ),
    ),
  ]);

  if (cards.error || partners.error) {
    console.error("Could not resolve trade history", cards.error ?? partners.error);
    return [];
  }

  const cardsById = new Map(
    (cards.data ?? []).map((row) => [
      row.id,
      { name: row.exact_name, number: row.canonical_card_number },
    ]),
  );
  const names = new Map((partners.data ?? []).map((row) => [row.id, row.display_name]));

  return rows.map((row, index) => {
    const youWere = row.requester_session_id === sessionId ? "requester" : "holder";
    const status: TradeRecord["status"] = row.disputed_at
      ? "disputed"
      : !row.holder_session_id
        ? "unnamed"
        : row.acknowledged_at
          ? "confirmed"
          : row.paid_at
            ? "late"
            : "pending";
    const partnerId =
      youWere === "requester" ? row.holder_session_id : row.requester_session_id;
    const card = cardsById.get(row.card_id);

    return {
      id: row.id,
      cardId: row.card_id,
      cardName: card?.name ?? "Unknown card",
      cardNumber: card?.number ?? "",
      quantity: row.quantity,
      youWere,
      partnerName: partnerId ? (names.get(partnerId) ?? null) : null,
      confirmedAt: row.confirmed_at,
      status,
      awaitingYou: youWere === "holder" && status === "pending",
      flareId: row.flare_id,
      requesterSessionId: row.requester_session_id,
      binder: binders[index],
    };
  });
}

/** The numbers a store reads after a night. Counts only — no prices, ever. */
export interface EventStats {
  players: number;
  flaresOpen: number;
  flaresTotal: number;
  offers: number;
  trades: number;
}

export async function eventStats(eventId: string): Promise<EventStats | null> {
  if (!isSupabaseConfigured()) return null;

  const admin = getSupabaseAdmin();

  const { data: flares, error: flareError } = await admin
    .from("flares")
    .select("id, status")
    .eq("event_id", eventId);

  if (flareError) {
    console.error("Could not count an event's Flares", flareError);
    return null;
  }

  const flareRows = flares ?? [];
  const flareIds = flareRows.map((row) => row.id);

  const [players, offers, trades] = await Promise.all([
    admin
      .from("event_participants")
      .select("event_id", { count: "exact", head: true })
      .eq("event_id", eventId),
    flareIds.length > 0
      ? admin
          .from("flare_responses")
          .select("id", { count: "exact", head: true })
          .in("flare_id", flareIds)
      : Promise.resolve({ count: 0, error: null }),
    admin
      .from("trades")
      .select("id", { count: "exact", head: true })
      .eq("event_id", eventId),
  ]);

  if (players.error || offers.error || trades.error) {
    console.error(
      "Could not count an event's activity",
      players.error ?? offers.error ?? trades.error,
    );
    return null;
  }

  return {
    players: players.count ?? 0,
    flaresOpen: flareRows.filter((row) => row.status === "open").length,
    flaresTotal: flareRows.length,
    offers: offers.count ?? 0,
    trades: trades.count ?? 0,
  };
}
