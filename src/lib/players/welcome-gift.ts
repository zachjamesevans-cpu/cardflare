import "server-only";

import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase/admin";
import { WELCOME_GIFT_EMBERS, welcomeGiftRef } from "./ember-rules";
import { grantSpendableEmbers } from "./embers";

/**
 * Every new account's 150 Embers, once (ember-rules.ts,
 * WELCOME_GIFT_EMBERS). Called where an account is made - open sign-up
 * and an accepted invitation - and nowhere else, so nobody who already
 * had an account is paid. The ledger ref is unique per player, so a
 * retried sign-up or a second call pays nothing.
 *
 * Never throws: a sign-up must not fail over a gift.
 */
export async function grantWelcomeGift(userId: string): Promise<void> {
  if (!isSupabaseConfigured()) return;
  try {
    const { data: player } = await getSupabaseAdmin()
      .from("players")
      .select("id")
      .eq("user_id", userId)
      .maybeSingle();
    if (!player) return;
    await grantSpendableEmbers(
      player.id,
      WELCOME_GIFT_EMBERS,
      welcomeGiftRef(player.id),
      "Welcome gift",
    );
  } catch (caught) {
    console.error("Could not grant the welcome gift", caught);
  }
}
