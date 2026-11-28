import "server-only";

import {
  SCRYDEX_BASE_URL,
  SCRYDEX_GAMES,
  SCRYDEX_KEY,
} from "@/lib/cards/providers/scrydex/adapter";
import type { ScanMatch } from "@/lib/cards/scan";
import { SCAN_GAMES, type ScanGame, type ScanRead } from "@/lib/cards/scan-rules";
import { cardResultsByIds } from "@/lib/cards/search";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase/admin";

import { judgeVision, readVisionBody } from "./vision-rules";

/**
 * Scrydex Vision: a photo of a card in, the card it shows out, matched
 * against Scrydex's own pictures in a second or two. Five credits a
 * photo. The scanner asks it first (scan.ts, page-reader.ts) and keeps
 * its answer only when it is sure (vision-rules.ts); otherwise the AI
 * reader looks as it always has.
 *
 * The photo is sent and dropped, as with the AI reader. Nothing about
 * it is stored, and nothing logged here carries a key or a picture.
 */

/** Our games Scrydex can recognise, by its segment. Gundam is not scanned yet. */
const SEGMENT_TO_GAME = new Map<string, ScanGame>(
  Object.entries(SCRYDEX_GAMES).flatMap(([game, segment]) =>
    (SCAN_GAMES as readonly string[]).includes(game) && segment
      ? [[segment, game as ScanGame] as const]
      : [],
  ),
);

export function visionConfigured(): boolean {
  return (
    isSupabaseConfigured() &&
    Boolean(process.env.SCRYDEX_API_KEY?.trim()) &&
    Boolean(process.env.SCRYDEX_TEAM_ID?.trim()) &&
    process.env.SCRYDEX_VISION !== "off"
  );
}

export interface VisionResult {
  /** Our cards, best first, each with the printing Scrydex saw. */
  matches: ScanMatch[];
  /** The top card is Scrydex's sure answer. */
  sure: boolean;
  /** Scrydex was sure of the top card's printing too. */
  printingSettled: boolean;
  /** What the scanner shows as "read": the top card's own name and number. */
  read: ScanRead;
}

/** Scrydex's matches for one photo, in our catalogue; null when it could not help. */
export async function recogniseCard(
  bytes: Uint8Array,
  mediaType: "image/jpeg" | "image/png" | "image/webp",
): Promise<VisionResult | null> {
  if (!visionConfigured()) return null;
  const key = process.env.SCRYDEX_API_KEY!.trim();
  const team = process.env.SCRYDEX_TEAM_ID!.trim();

  let body: unknown;
  try {
    const form = new FormData();
    const extension = mediaType.split("/")[1];
    form.append(
      "image",
      new Blob([new Uint8Array(bytes)], { type: mediaType }),
      `card.${extension}`,
    );
    /* No "games": Scrydex looks in every game by default, and a list of
       several (comma-separated, as its docs show) matched nothing at all
       when tried on 2026-11-28. A game we do not scan is dropped below. */
    const response = await fetch(`${SCRYDEX_BASE_URL}/vision/v1/cards/identify`, {
      method: "POST",
      headers: { "x-api-key": key, "x-team-id": team, accept: "application/json" },
      body: form,
      cache: "no-store",
      /* A person is holding a card up to a camera: past this, the AI reader. */
      signal: AbortSignal.timeout(8_000),
    });
    if (!response.ok) {
      console.error("Scrydex Vision failed", response.status);
      return null;
    }
    body = await response.json();
  } catch (error) {
    console.error(
      "Scrydex Vision failed",
      error instanceof Error ? error.name : "Error",
    );
    return null;
  }

  const answer = readVisionBody(body);
  if (!answer) return null;
  const game = answer.game ? SEGMENT_TO_GAME.get(answer.game) : undefined;
  if (!game) return null;
  const judged = judgeVision(answer.matches);
  if (judged.picks.length === 0) return null;

  const { data, error } = await getSupabaseAdmin()
    .from("cards")
    .select("id, provider_external_id")
    .eq("game", game)
    .eq("provider_key", SCRYDEX_KEY)
    .in(
      "provider_external_id",
      judged.picks.map((pick) => pick.externalId),
    );
  if (error || !data) return null;
  const ours = new Map(
    data.map((row) => [row.provider_external_id as string, row.id as string]),
  );
  const cards = new Map(
    (await cardResultsByIds([...new Set(ours.values())])).map((card) => [
      card.id,
      card,
    ]),
  );

  const matches: ScanMatch[] = [];
  for (const pick of judged.picks) {
    const id = ours.get(pick.externalId);
    const card = id ? cards.get(id) : undefined;
    if (!card || matches.some((match) => match.card.id === card.id)) continue;
    const printing =
      (pick.variant && card.printings.find((p) => p.variantType === pick.variant)) ||
      (card.printings.length === 1 ? card.printings[0] : null);
    matches.push({ card, printingId: printing ? printing.id : null });
  }
  if (matches.length === 0) return null;

  /* Sure only when the card Scrydex was sure of is the one we hold. */
  const topIsOurs = ours.get(judged.picks[0].externalId) === matches[0].card.id;
  const top = matches[0].card;
  return {
    matches,
    sure: judged.sure && topIsOurs,
    printingSettled:
      judged.printingSettled && topIsOurs && matches[0].printingId !== null,
    read: {
      found: true,
      game,
      name: top.exactName,
      englishName: top.exactName,
      number: top.canonicalCardNumber,
      setCode: "",
    },
  };
}
