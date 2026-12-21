import "server-only";

import { createHash } from "node:crypto";

import {
  SCRYDEX_BASE_URL,
  SCRYDEX_GAMES,
  SCRYDEX_KEY,
} from "@/lib/cards/providers/scrydex/adapter";
import type { ScanMatch } from "@/lib/cards/scan";
import { SCAN_GAMES, type ScanGame, type ScanRead } from "@/lib/cards/scan-rules";
import { cardResultsByIds } from "@/lib/cards/search";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase/admin";

import { SCAN_CREDITS } from "./price-store-rules";
import { countSpend } from "./scrydex-spend";
import { judgeVision, readVisionBody, type VisionAnswer } from "./vision-rules";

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
  /** Our cards, best first, each with the printing Scrydex saw. Empty when it saw none. */
  matches: ScanMatch[];
  /** The top card is Scrydex's sure answer. */
  sure: boolean;
  /** Scrydex was sure of the top card's printing too. */
  printingSettled: boolean;
  /** What the scanner shows as "read": the top card's own name and number. */
  read: ScanRead;
  /** A new request to Scrydex (5 credits), not an answer kept from before. */
  paid: boolean;
}

/** Kept with scan_recognitions' key: the picture's hash, and who answered. */
const CACHE = { provider: "scrydex", model: "vision", prompt_version: 1 } as const;

const hashOf = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");

/**
 * Scrydex's answer for a picture: from scan_recognitions when the same
 * picture was sent before (a retry, a pocket read again, the sample
 * page), otherwise one request, kept a month. "failed" when Scrydex
 * could not be reached or refused.
 */
async function identify(
  bytes: Uint8Array,
  mediaType: "image/jpeg" | "image/png" | "image/webp",
): Promise<{ answer: VisionAnswer; paid: boolean } | "failed"> {
  const admin = getSupabaseAdmin();
  const hash = hashOf(bytes);
  const { data: kept } = await admin
    .from("scan_recognitions")
    .select("read")
    .eq("hash", hash)
    .eq("provider", CACHE.provider)
    .eq("model", CACHE.model)
    .eq("prompt_version", CACHE.prompt_version)
    .maybeSingle();
  const cached = kept ? readVisionBody({ data: kept.read }) : null;
  if (cached) return { answer: cached, paid: false };

  const key = process.env.SCRYDEX_API_KEY!.trim();
  const team = process.env.SCRYDEX_TEAM_ID!.trim();
  let body: unknown;
  try {
    const form = new FormData();
    form.append(
      "image",
      new Blob([new Uint8Array(bytes)], { type: mediaType }),
      `card.${mediaType.split("/")[1]}`,
    );
    /* No "games": Scrydex looks in every game by default, and a list of
       several (comma-separated, as its docs show) matched nothing at all
       when tried on 2026-11-28. A game we do not scan is dropped below. */
    const response = await fetch(`${SCRYDEX_BASE_URL}/vision/v1/cards/identify`, {
      method: "POST",
      headers: { "x-api-key": key, "x-team-id": team, accept: "application/json" },
      body: form,
      cache: "no-store",
      /* A person is holding a card up to a camera. */
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) {
      console.error("Scrydex Vision failed", response.status);
      return "failed";
    }
    body = await response.json();
  } catch (error) {
    console.error(
      "Scrydex Vision failed",
      error instanceof Error ? error.name : "Error",
    );
    return "failed";
  }
  countSpend("scan", SCAN_CREDITS);
  const answer = readVisionBody(body);
  if (!answer) return "failed";

  /* Only what judging needs is kept: the analysis and the ranked ids. */
  const { error } = await admin.from("scan_recognitions").upsert({
    hash,
    ...CACHE,
    read: {
      analysis: { game: answer.game, type: answer.graded ? "graded" : "raw" },
      matches: answer.matches.map((match) => ({
        score: match.score,
        variant: match.variant,
        card: { id: match.externalId },
      })),
    },
  });
  if (error) console.error("Could not keep a Scrydex answer", error.code);
  return { answer, paid: true };
}

/**
 * Scrydex's matches for one picture, in our catalogue. "failed" when
 * Scrydex could not answer; an empty `matches` when it answered and saw
 * nothing we carry (a game we do not scan, a blank pocket, a blur).
 */
export async function recogniseCard(
  bytes: Uint8Array,
  mediaType: "image/jpeg" | "image/png" | "image/webp",
): Promise<VisionResult | "failed"> {
  if (!visionConfigured()) return "failed";
  const identified = await identify(bytes, mediaType);
  if (identified === "failed") return "failed";
  const { answer, paid } = identified;

  const nothing: VisionResult = {
    matches: [],
    sure: false,
    printingSettled: false,
    read: {
      found: false,
      game: "other",
      name: "",
      englishName: "",
      number: "",
      setCode: "",
    },
    paid,
  };
  const game = answer.game ? SEGMENT_TO_GAME.get(answer.game) : undefined;
  if (!game) return nothing;
  const judged = judgeVision(answer.matches);
  if (judged.picks.length === 0) return { ...nothing, read: { ...nothing.read, game } };

  const { data, error } = await getSupabaseAdmin()
    .from("cards")
    .select("id, provider_external_id")
    .eq("game", game)
    .eq("provider_key", SCRYDEX_KEY)
    .in(
      "provider_external_id",
      judged.picks.map((pick) => pick.externalId),
    );
  if (error || !data) return "failed";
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
  if (matches.length === 0) return { ...nothing, read: { ...nothing.read, game } };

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
    paid,
  };
}
