import "server-only";

import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase/admin";
import { welcomeGiftRef } from "./ember-rules";

/**
 * The two notes a NEW player is shown once each (2026-12-05): the
 * shop's welcome popup ("+150 Embers") the first time they open the
 * shop, and the founder's note the first time they open the Feed after
 * the intro. "New" is the welcome gift's ledger row (welcome-gift.ts):
 * paid only where an account is made, so nobody who signed up before
 * the gift existed is ever shown either.
 *
 * Seen is kept on the account (players.welcome_shop_seen_at and
 * players.founder_note_seen_at, 20261205150000_welcome_notes.sql), so
 * a note dismissed on the website is not shown again in the app.
 *
 * Read on their own and failing to "nothing owed": before that
 * migration has run, the columns are missing and no note shows, rather
 * than one that could never be dismissed.
 */

export type WelcomeNote = "shop" | "founder-note";

export interface WelcomeNotes {
  /** The welcome gift's Embers, while the shop's popup is owed; else null. */
  shop: number | null;
  /** The founder's note is owed on the Feed. */
  founderNote: boolean;
}

const NONE: WelcomeNotes = { shop: null, founderNote: false };

export async function welcomeNotesFor(playerId: string): Promise<WelcomeNotes> {
  if (!isSupabaseConfigured()) return NONE;
  try {
    const admin = getSupabaseAdmin();
    const [gift, player] = await Promise.all([
      admin
        .from("ember_ledger")
        .select("balance_delta")
        .eq("ref", welcomeGiftRef(playerId))
        .maybeSingle(),
      admin
        .from("players")
        .select("welcome_shop_seen_at, founder_note_seen_at")
        .eq("id", playerId)
        .maybeSingle(),
    ]);
    if (gift.error || player.error || !gift.data || !player.data) return NONE;
    return {
      shop: player.data.welcome_shop_seen_at ? null : gift.data.balance_delta,
      founderNote: !player.data.founder_note_seen_at,
    };
  } catch (caught) {
    console.error("Could not read the welcome notes", caught);
    return NONE;
  }
}

const COLUMN: Record<WelcomeNote, "welcome_shop_seen_at" | "founder_note_seen_at"> = {
  shop: "welcome_shop_seen_at",
  "founder-note": "founder_note_seen_at",
};

/** One note, dismissed for good. Idempotent: the first time is kept. */
export async function markWelcomeNoteSeen(
  playerId: string,
  note: WelcomeNote,
): Promise<void> {
  if (!isSupabaseConfigured()) return;
  const column = COLUMN[note];
  const at = new Date().toISOString();
  const { error } = await getSupabaseAdmin()
    .from("players")
    .update(
      note === "shop" ? { welcome_shop_seen_at: at } : { founder_note_seen_at: at },
    )
    .eq("id", playerId)
    .is(column, null);
  if (error) console.error("Could not mark a welcome note seen", error);
}
