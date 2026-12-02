"use server";

import { z } from "zod";

import { accountIdentity } from "@/lib/players/account-identity";
import { getViewer } from "@/lib/auth/session";
import { cardPage } from "@/lib/cards/card-page";

/**
 * Who answers a Flare being written, by face (2026-12-01): for a want,
 * the players with the card in a binder up for trade; for a have, the
 * players after it. The card page's own lists, the first three cards'
 * worth. The app's composer reads the same through getCardPage.
 */

const input = z.object({
  cardIds: z.array(z.string().min(1).max(80)).min(1).max(20),
  intent: z.enum(["want", "showcase"]),
});

export interface WhoHasIt {
  people: { playerId: string; displayName: string; avatarUrl: string | null }[];
  near: boolean;
}

export async function whoHasItAction(raw: unknown): Promise<WhoHasIt> {
  const parsed = input.safeParse(raw);
  if (!parsed.success) return { people: [], near: false };
  const account = await accountIdentity(await getViewer());
  if (!account) return { people: [], near: false };
  const ids = [...new Set(parsed.data.cardIds)].slice(0, 3);
  const pages = await Promise.allSettled(
    ids.map((id) => cardPage(id, account.playerId)),
  );
  const seen = new Map<string, WhoHasIt["people"][number]>();
  let near = false;
  for (const result of pages) {
    if (result.status !== "fulfilled" || !result.value) continue;
    const page = result.value;
    near = near || page.located;
    const list = parsed.data.intent === "want" ? page.holders : page.hunters;
    for (const entry of list) {
      if (entry.player.playerId === account.playerId) continue;
      seen.set(entry.player.playerId, {
        playerId: entry.player.playerId,
        displayName: entry.player.displayName,
        avatarUrl: entry.player.avatarUrl,
      });
    }
  }
  return { people: [...seen.values()], near };
}
