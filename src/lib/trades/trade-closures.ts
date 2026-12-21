import "server-only";

import { sessionsForPlayers } from "@/lib/players/accounts";
import { splitFound } from "@/lib/players/found-split";
import { doneWantKeys, wantKey } from "@/lib/players/wants";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase/admin";
import type { TradeClosureEffects, TradeClosureRow } from "@/lib/supabase/types";
import { planClosures, type NeedClosure, type ReceivedCard } from "./closure-plan";

/**
 * A card you got in a trade is a card you are not looking for any more.
 *
 * A room trade has always closed the Flare it answered. A trade confirmed
 * in a conversation moved the binders and left every Flare up, so people
 * kept being offered a card already in their hand and the next room they
 * joined posted it again. This does for a chat trade what the room does,
 * for every card each side received, and keeps what it did so Undo can
 * put exactly that back.
 *
 * Before the migration (20261221110000) has run it says so by answering
 * false, and the trade carries on as it did before.
 */

const notYet = (error: { code?: string } | null) =>
  error?.code === "42P01" ||
  error?.code === "42703" ||
  error?.code === "PGRST204" ||
  error?.code === "PGRST205";

const UNIQUE_VIOLATION = "23505";

/** How often a count that moved under us is read and written again. */
const TRIES = 5;

type Admin = ReturnType<typeof getSupabaseAdmin>;

/**
 * Adds copies to a hunt line's found count, or takes them off. The write
 * only lands on the count it read, so two trades at once both count.
 * Answers how many copies it really moved.
 */
async function moveRequest(admin: Admin, id: string, delta: number): Promise<number> {
  for (let tried = 0; tried < TRIES; tried += 1) {
    const { data: request } = await admin
      .from("hunt_requests")
      .select("id, hunt_id, quantity_needed, quantity_found")
      .eq("id", id)
      .maybeSingle();
    if (!request) return 0;
    const next = Math.max(
      0,
      Math.min(request.quantity_needed, request.quantity_found + delta),
    );
    if (next === request.quantity_found) return 0;
    const now = new Date().toISOString();
    const { data: moved, error } = await admin
      .from("hunt_requests")
      .update({ quantity_found: next, updated_at: now })
      .eq("id", id)
      .eq("quantity_found", request.quantity_found)
      .select("id")
      .maybeSingle();
    if (error) {
      console.error("Could not move a hunt line's count", error);
      return 0;
    }
    if (moved) {
      await admin.from("hunts").update({ updated_at: now }).eq("id", request.hunt_id);
      return next - request.quantity_found;
    }
  }
  return 0;
}

/**
 * A hunt line's Flares follow its count, shared out the way every other
 * door shares them (found-split.ts). With `close`, the ones that are now
 * complete are closed as traded; answers which.
 */
async function followRequest(
  admin: Admin,
  requestId: string,
  close: boolean,
): Promise<string[]> {
  const [{ data: request }, { data: linked }] = await Promise.all([
    admin
      .from("hunt_requests")
      .select("quantity_found")
      .eq("id", requestId)
      .maybeSingle(),
    admin
      .from("flares")
      .select("id, quantity, status, created_at")
      .eq("hunt_request_id", requestId)
      .in("status", ["open", "traded"]),
  ]);
  if (!request || !linked) return [];
  const now = new Date().toISOString();
  const split = splitFound(request.quantity_found, linked);
  const closed: string[] = [];
  for (const flare of linked) {
    const share = split.get(flare.id);
    if (share === undefined) continue;
    const done = share >= flare.quantity;
    const { data: written } = await admin
      .from("flares")
      .update({
        found_quantity: share,
        found_at: done ? now : null,
        updated_at: now,
        ...(done && close ? { status: "traded" as const } : {}),
      })
      .eq("id", flare.id)
      .eq("status", "open")
      .select("id")
      .maybeSingle();
    if (written && done && close) closed.push(flare.id);
  }
  return closed;
}

/** Counts copies on one loose Flare, and closes it once it has them all. */
async function countOnFlare(
  admin: Admin,
  id: string,
  copies: number,
): Promise<{ copies: number; closed: boolean }> {
  for (let tried = 0; tried < TRIES; tried += 1) {
    const { data: flare } = await admin
      .from("flares")
      .select("id, quantity, found_quantity")
      .eq("id", id)
      .eq("status", "open")
      .maybeSingle();
    if (!flare) return { copies: 0, closed: false };
    const next = Math.min(flare.quantity, flare.found_quantity + copies);
    if (next === flare.found_quantity) return { copies: 0, closed: false };
    const now = new Date().toISOString();
    const done = next >= flare.quantity;
    const { data: written, error } = await admin
      .from("flares")
      .update({
        found_quantity: next,
        found_at: done ? now : null,
        updated_at: now,
        ...(done ? { status: "traded" as const } : {}),
      })
      .eq("id", id)
      .eq("status", "open")
      .eq("found_quantity", flare.found_quantity)
      .select("id")
      .maybeSingle();
    if (error) {
      console.error("Could not count a traded card on its Flare", error);
      return { copies: 0, closed: false };
    }
    if (written) return { copies: next - flare.found_quantity, closed: done };
  }
  return { copies: 0, closed: false };
}

/** Clears a saved want, or takes copies off one that still wants more. */
async function settleWant(
  admin: Admin,
  playerId: string,
  plan: NonNullable<NeedClosure["want"]>,
): Promise<Pick<TradeClosureEffects, "want" | "cleared">> {
  if (plan.clear) {
    const { data: gone } = await admin
      .from("player_wants")
      .delete()
      .eq("id", plan.id)
      .eq("player_id", playerId)
      .select("quantity, note, deck_label")
      .maybeSingle();
    return gone ? { cleared: gone } : {};
  }
  const moved = await moveWant(admin, playerId, plan.id, -plan.copies);
  return moved ? { want: { id: plan.id, copies: -moved } } : {};
}

async function moveWant(
  admin: Admin,
  playerId: string,
  id: string,
  delta: number,
): Promise<number> {
  for (let tried = 0; tried < TRIES; tried += 1) {
    const { data: want } = await admin
      .from("player_wants")
      .select("quantity")
      .eq("id", id)
      .eq("player_id", playerId)
      .maybeSingle();
    if (!want) return 0;
    const next = Math.max(1, Math.min(99, want.quantity + delta));
    if (next === want.quantity) return 0;
    const { data: written } = await admin
      .from("player_wants")
      .update({ quantity: next })
      .eq("id", id)
      .eq("player_id", playerId)
      .eq("quantity", want.quantity)
      .select("id")
      .maybeSingle();
    if (written) return next - want.quantity;
  }
  return 0;
}

/** What one player still has up for these cards, on Flares, hunts and wants. */
async function lookingFor(admin: Admin, playerId: string, cardIds: string[]) {
  const sessions = [...(await sessionsForPlayers([playerId])).keys()];
  const owned =
    sessions.length > 0
      ? `player_id.eq.${playerId},player_session_id.in.(${sessions
          .map((id) => `"${id}"`)
          .join(",")})`
      : `player_id.eq.${playerId}`;
  const [{ data: flares }, { data: wants }, done] = await Promise.all([
    admin
      .from("flares")
      .select(
        "id, card_id, printing_id, quantity, found_quantity, hunt_request_id, created_at",
      )
      .eq("status", "open")
      .eq("intent", "want")
      .in("card_id", cardIds)
      .or(owned)
      .order("created_at", { ascending: true }),
    admin
      .from("player_wants")
      .select("id, card_id, printing_id, quantity")
      .eq("player_id", playerId)
      .in("card_id", cardIds),
    doneWantKeys(playerId),
  ]);
  const requestIds = [
    ...new Set(
      (flares ?? []).flatMap((row) =>
        row.hunt_request_id ? [row.hunt_request_id] : [],
      ),
    ),
  ];
  const { data: requests } =
    requestIds.length > 0
      ? await admin
          .from("hunt_requests")
          .select("id, card_id, printing_id, quantity_needed, quantity_found")
          .in("id", requestIds)
          .is("removed_at", null)
          .order("created_at", { ascending: true })
      : { data: [] };
  return {
    flares: (flares ?? []).map((row) => ({
      id: row.id,
      cardId: row.card_id,
      printingId: row.printing_id,
      quantity: row.quantity,
      found: row.found_quantity,
      requestId: row.hunt_request_id,
    })),
    requests: (requests ?? []).map((row) => ({
      id: row.id,
      cardId: row.card_id,
      printingId: row.printing_id,
      needed: row.quantity_needed,
      found: row.quantity_found,
    })),
    /* One already ticked off elsewhere is not still being looked for. */
    wants: (wants ?? [])
      .filter((row) => !done.has(wantKey(row.card_id, row.printing_id)))
      .map((row) => ({
        id: row.id,
        cardId: row.card_id,
        printingId: row.printing_id,
        quantity: row.quantity,
      })),
  };
}

/**
 * Takes everything a confirmed trade brought each side off what they are
 * looking for. Exactly one caller gets past the claim on
 * `wants_settled_at`, so a retry changes nothing twice. Best effort after
 * that: the trade stands whatever happens here.
 *
 * False only when the migration has not run, so the caller can fall back
 * to closing the one Flare the trade names.
 */
export async function closeReceivedWants(
  tradeId: string,
  received: () => Promise<(ReceivedCard & { playerId: string })[]>,
): Promise<boolean> {
  if (!isSupabaseConfigured()) return false;
  const admin = getSupabaseAdmin();

  const { data: claimed, error } = await admin
    .from("trades")
    .update({ wants_settled_at: new Date().toISOString() })
    .eq("id", tradeId)
    .is("wants_settled_at", null)
    .not("acknowledged_at", "is", null)
    .is("disputed_at", null)
    .select("id")
    .maybeSingle();
  if (error) {
    if (notYet(error)) return false;
    console.error("Could not claim the trade's Flares", error);
    return true;
  }
  if (!claimed) return true;

  try {
    const byPlayer = new Map<string, ReceivedCard[]>();
    for (const { playerId, ...card } of await received()) {
      byPlayer.set(playerId, [...(byPlayer.get(playerId) ?? []), card]);
    }
    for (const [playerId, cards] of byPlayer) {
      const cardIds = [...new Set(cards.map((card) => card.cardId))];
      const plans = planClosures(cards, await lookingFor(admin, playerId, cardIds));
      for (const plan of plans) await applyClosure(admin, tradeId, playerId, plan);
    }
  } catch (caught) {
    console.error("Could not take a trade's cards off the Flares", caught);
  }
  return true;
}

async function applyClosure(
  admin: Admin,
  tradeId: string,
  playerId: string,
  plan: NeedClosure,
): Promise<void> {
  const effects: TradeClosureEffects = {};
  for (const request of plan.requests) {
    const copies = await moveRequest(admin, request.id, request.copies);
    if (copies <= 0) continue;
    (effects.requests ??= []).push({ id: request.id, copies });
    const closed = await followRequest(admin, request.id, true);
    if (closed.length > 0) (effects.closed ??= []).push(...closed);
  }
  for (const flare of plan.flares) {
    const counted = await countOnFlare(admin, flare.id, flare.copies);
    if (counted.copies <= 0) continue;
    (effects.flares ??= []).push({ id: flare.id, copies: counted.copies });
    if (counted.closed) (effects.closed ??= []).push(flare.id);
  }
  if (plan.want) Object.assign(effects, await settleWant(admin, playerId, plan.want));
  if (Object.keys(effects).length === 0) return;

  const { error } = await admin.from("trade_closures").insert({
    trade_id: tradeId,
    player_id: playerId,
    card_id: plan.cardId,
    printing_id: plan.printingId,
    copies: plan.copies,
    effects,
  });
  if (error) console.error("Could not note what a trade closed", error);
}

/** The cards one trade took off the viewer's Flares, not yet answered. */
export async function openClosures(
  tradeId: string,
  viewerId: string,
): Promise<{ cardId: string; copies: number }[]> {
  if (!isSupabaseConfigured()) return [];
  const { data, error } = await getSupabaseAdmin()
    .from("trade_closures")
    .select("card_id, copies")
    .eq("trade_id", tradeId)
    .eq("player_id", viewerId)
    .is("closed_at", null);
  if (error) {
    if (!notYet(error)) console.error("Could not read what a trade closed", error);
    return [];
  }
  return (data ?? []).map((row) => ({ cardId: row.card_id, copies: row.copies }));
}

/** "Done" on the line: it stays as it is and the line goes. */
export async function keepClosures(tradeId: string, viewerId: string): Promise<void> {
  if (!isSupabaseConfigured()) return;
  const { error } = await getSupabaseAdmin()
    .from("trade_closures")
    .update({ closed_at: new Date().toISOString() })
    .eq("trade_id", tradeId)
    .eq("player_id", viewerId)
    .is("closed_at", null);
  if (error && !notYet(error)) console.error("Could not keep a trade's changes", error);
}

/**
 * Puts back what a trade took off the Flares: one player's Undo (only
 * while their line is still up), or both sides' when the trade itself is
 * taken back. Each row is claimed before it is acted on.
 */
export async function undoClosures(
  tradeId: string,
  viewerId: string | null,
): Promise<void> {
  if (!isSupabaseConfigured()) return;
  const admin = getSupabaseAdmin();
  const now = new Date().toISOString();
  let claim = admin
    .from("trade_closures")
    .update({ undone_at: now, closed_at: now })
    .eq("trade_id", tradeId)
    .is("undone_at", null);
  if (viewerId) claim = claim.eq("player_id", viewerId).is("closed_at", null);
  const { data: rows, error } = await claim.select(
    "id, player_id, card_id, printing_id, effects",
  );
  if (error) {
    if (!notYet(error)) console.error("Could not undo what a trade closed", error);
    return;
  }
  for (const row of rows ?? []) {
    await putBack(admin, row).catch((caught) =>
      console.error("Could not put a traded card back on the Flares", caught),
    );
  }
}

async function putBack(
  admin: Admin,
  row: Pick<TradeClosureRow, "player_id" | "card_id" | "printing_id" | "effects">,
): Promise<void> {
  const effects = row.effects ?? {};
  const now = new Date().toISOString();

  for (const id of effects.closed ?? []) {
    const { error } = await admin
      .from("flares")
      .update({ status: "open", found_at: null, updated_at: now })
      .eq("id", id)
      .eq("status", "traded");
    /* They posted the same card again since: that one is the live ask. */
    if (error && error.code !== UNIQUE_VIOLATION)
      console.error("Could not reopen a Flare", error);
  }
  for (const flare of effects.flares ?? []) {
    for (let tried = 0; tried < TRIES; tried += 1) {
      const { data: current } = await admin
        .from("flares")
        .select("found_quantity")
        .eq("id", flare.id)
        .eq("status", "open")
        .maybeSingle();
      if (!current) break;
      const { data: written } = await admin
        .from("flares")
        .update({
          found_quantity: Math.max(0, current.found_quantity - flare.copies),
          found_at: null,
          updated_at: now,
        })
        .eq("id", flare.id)
        .eq("found_quantity", current.found_quantity)
        .select("id")
        .maybeSingle();
      if (written) break;
    }
  }
  for (const request of effects.requests ?? []) {
    await moveRequest(admin, request.id, -request.copies);
    await followRequest(admin, request.id, false);
  }
  if (effects.want) {
    await moveWant(admin, row.player_id, effects.want.id, effects.want.copies);
  }
  if (effects.cleared) {
    const { error } = await admin.from("player_wants").insert({
      player_id: row.player_id,
      card_id: row.card_id,
      printing_id: row.printing_id,
      ...effects.cleared,
    });
    /* Asked for again since: theirs stands. */
    if (error && error.code !== UNIQUE_VIOLATION)
      console.error("Could not put a saved want back", error);
  }
}
