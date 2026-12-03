"use server";

import { offerLineInput } from "@/lib/trades/offer-lines";
import { z } from "zod";
import { revalidatePath } from "next/cache";

import { LIMITS } from "@/lib/api/throttle";
import { getViewer, type Viewer } from "@/lib/auth/session";
import { playerForUser } from "@/lib/players/accounts";
import { offerOnHunt, type HuntOfferLine, type HuntOfferOutcome } from "./hunt-offers";
import { checkRateLimit } from "@/lib/rate-limit";

/**
 * "I have these", from somebody's hunt on their profile: the website's
 * door to `offerOnHunt`. Cards are picked by request, so every open
 * card on the hunt can be answered, posted or not.
 */

async function viewerPlayer(
  viewer: Viewer,
): Promise<{ id: string; displayName: string } | null> {
  if (viewer.kind === "anonymous") return null;
  if (viewer.kind === "player") {
    return { id: viewer.playerId, displayName: viewer.playerName };
  }
  const player = await playerForUser(viewer.user.id);
  return player ? { id: player.id, displayName: player.display_name } : null;
}

export async function offerOnHuntAction(
  huntId: string,
  lines: HuntOfferLine[],
  message: string,
  /** Cards of yours from the review's "+" (2026-12-03): one offer. */
  give: unknown = [],
): Promise<HuntOfferOutcome> {
  const player = await viewerPlayer(await getViewer());
  if (!player) return { ok: false, message: "Sign in first.", refused: [] };
  if (!huntId || lines.length === 0) {
    return { ok: false, message: "Pick a card first.", refused: [] };
  }

  if (
    !checkRateLimit(
      `offer-feed:${player.id}`,
      LIMITS.offer.limit,
      LIMITS.offer.windowMs,
    ).allowed
  ) {
    return {
      ok: false,
      message: "That is a lot of offers. Give it a minute.",
      refused: [],
    };
  }

  const giveLines = z.array(offerLineInput).max(30).safeParse(give);
  if (!giveLines.success) {
    return {
      ok: false,
      message: "Only cards in your own binders can go on your offer.",
      refused: [],
    };
  }
  const outcome = await offerOnHunt(huntId, player, lines, message, giveLines.data);

  revalidatePath("/feed");
  revalidatePath("/local");
  revalidatePath(`/hunts/${huntId}`);

  return outcome;
}
