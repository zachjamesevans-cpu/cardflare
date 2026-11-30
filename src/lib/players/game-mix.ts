import "server-only";

import { yourGamesFrom } from "@/lib/events/room-games";
import { listPlayerGames } from "@/lib/players/games";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase/admin";

/** How far back the mix looks: enough to know a player, cheap to read. */
const RECENT_FLARES = 200;

/**
 * A player's games, read off what they actually post (room-games.ts
 * says the rule): every Flare their account's seats have put up, by the
 * card's game. A player with no Flares yet falls back to the games they
 * picked on their profile.
 */
export async function yourGames(playerId: string): Promise<string[]> {
  if (!isSupabaseConfigured()) return [];
  try {
    const admin = getSupabaseAdmin();
    const { data: seats } = await admin
      .from("player_sessions")
      .select("id")
      .eq("player_id", playerId);
    const sessionIds = (seats ?? []).map((row) => row.id);
    if (sessionIds.length > 0) {
      const { data: flares } = await admin
        .from("flares")
        .select("card_id")
        .in("player_session_id", sessionIds)
        .order("created_at", { ascending: false })
        .limit(RECENT_FLARES);
      const cardIds = [...new Set((flares ?? []).map((row) => row.card_id))];
      if (cardIds.length > 0) {
        const { data: cards } = await admin
          .from("cards")
          .select("id, game")
          .in("id", cardIds);
        const gameOf = new Map((cards ?? []).map((row) => [row.id, row.game]));
        const counts: Record<string, number> = {};
        for (const flare of flares ?? []) {
          const game = gameOf.get(flare.card_id);
          if (game) counts[game] = (counts[game] ?? 0) + 1;
        }
        const mine = yourGamesFrom(counts);
        if (mine.length > 0) return mine;
      }
    }
    return [...(await listPlayerGames(playerId))];
  } catch (error) {
    console.error("Could not read the player's games", error);
    return [];
  }
}
