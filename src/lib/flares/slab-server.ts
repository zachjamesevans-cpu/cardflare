import "server-only";

import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase/admin";

import { validSlab, type Slab } from "./slab";

/**
 * Marks one card of the player's own showcase as a slab, changes its
 * grade, or clears it back to raw: "Graded?" under the card when its
 * owner opens it (lib/flares/slab.ts). The owner only, worked out the
 * way the note's is (card-note-server.ts): an area Flare names its
 * account, a board Flare names the session behind it.
 *
 * A want is refused: it asks for any copy, so a grade on it would say
 * something the matching never reads.
 */
export async function setCardSlab(
  playerId: string,
  flareId: string,
  input: { grader: string; grade: number | null } | null,
): Promise<
  | { ok: true; slab: Slab | null }
  | { ok: false; reason: "not-yours" | "not-showcase" | "invalid" | "unavailable" }
> {
  if (!isSupabaseConfigured()) return { ok: false, reason: "unavailable" };

  const slab = input ? validSlab(input.grader, input.grade) : null;
  if (input && !slab) return { ok: false, reason: "invalid" };

  const admin = getSupabaseAdmin();
  const { data: flare } = await admin
    .from("flares")
    .select("id, player_id, player_session_id, intent")
    .eq("id", flareId)
    .maybeSingle();
  if (!flare) return { ok: false, reason: "not-yours" };

  let owner = flare.player_id;
  if (!owner && flare.player_session_id) {
    const { data: session } = await admin
      .from("player_sessions")
      .select("player_id")
      .eq("id", flare.player_session_id)
      .maybeSingle();
    owner = session?.player_id ?? null;
  }
  if (owner !== playerId) return { ok: false, reason: "not-yours" };
  if (flare.intent !== "showcase") return { ok: false, reason: "not-showcase" };

  const { error } = await admin
    .from("flares")
    .update({
      grader: slab?.grader ?? null,
      grade: slab?.grade ?? null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", flareId);
  if (error) {
    console.error("Could not save the card's grade", error);
    return { ok: false, reason: "unavailable" };
  }
  return { ok: true, slab };
}
