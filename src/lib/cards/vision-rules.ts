/**
 * Scrydex Vision's answer, judged: which cards it saw, and whether it is
 * sure enough that the scanner can skip the AI reader.
 *
 * Scrydex matches a photo against its own card images and says how alike
 * they are (a score "typically 0.7 to 1.3+", higher is surer). Tried on
 * our own card art (2026-11-28): the right card scored 1.14 to 1.21; a
 * generic Charizard with no number scored 1.03 against the wrong card;
 * a Flesh and Blood card (which Scrydex does not carry) scored 0.90
 * against a Magic card. So 1.1 is sure, and only when no other card is
 * close behind. Anything less, the AI reader looks as it always has.
 *
 * The answer is still only a guess the player confirms: Scrydex names a
 * card, our catalogue must hold it, and nothing goes in a binder until
 * the player says "That's it".
 *
 * No server code here, so tests read it.
 */

/** At or above this, with no rival close, Scrydex's top card is taken. */
export const VISION_SURE = 1.1;
/** A different card this close to the top makes it a guess, not a match. */
export const VISION_MARGIN = 0.05;
/** Below this a match is not worth offering at all. */
export const VISION_FLOOR = 0.95;
/** A different printing of the same card this close leaves the printing open. */
export const VISION_PRINTING_MARGIN = 0.02;

export interface VisionMatch {
  /** Scrydex's card id: our cards.provider_external_id. */
  externalId: string;
  /** Scrydex's game segment: "onepiece", "pokemon". */
  segment: string;
  /** Scrydex's variant name ("altArt"), when it was sure of the printing. */
  variant: string | null;
  score: number;
}

export interface VisionAnswer {
  game: string | null;
  /** A slabbed card: PSA, BGS, CGC or TAG. */
  graded: boolean;
  matches: VisionMatch[];
}

function record(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

/** POST /vision/v1/cards/identify's body, or null when it is not one. */
export function readVisionBody(body: unknown): VisionAnswer | null {
  const data = record(record(body)?.data);
  if (!data) return null;
  const analysis = record(data.analysis);
  const matches: VisionMatch[] = [];
  for (const entry of Array.isArray(data.matches) ? data.matches : []) {
    const match = record(entry);
    const card = record(match?.card);
    const score = match?.score;
    const id = card?.id;
    if (
      typeof score !== "number" ||
      !Number.isFinite(score) ||
      typeof id !== "string"
    ) {
      continue;
    }
    const game = typeof analysis?.game === "string" ? analysis.game : null;
    matches.push({
      externalId: id,
      segment: game ?? "",
      variant: typeof match?.variant === "string" ? match.variant : null,
      score,
    });
  }
  matches.sort((a, b) => b.score - a.score);
  return {
    game: typeof analysis?.game === "string" ? analysis.game : null,
    graded: analysis?.type === "graded",
    matches,
  };
}

export interface VisionPick {
  externalId: string;
  variant: string | null;
  score: number;
}

/**
 * One entry per card, best first, each with its best printing; whether
 * the top card is sure; and whether its printing is.
 */
export function judgeVision(matches: readonly VisionMatch[]): {
  picks: VisionPick[];
  sure: boolean;
  printingSettled: boolean;
} {
  const ranked = [...matches]
    .filter((match) => match.score >= VISION_FLOOR)
    .sort((a, b) => b.score - a.score);
  const picks: VisionPick[] = [];
  for (const match of ranked) {
    if (picks.some((pick) => pick.externalId === match.externalId)) continue;
    picks.push({
      externalId: match.externalId,
      variant: match.variant,
      score: match.score,
    });
  }
  const top = picks[0];
  if (!top) return { picks, sure: false, printingSettled: false };
  const rival = picks[1];
  const sure =
    top.score >= VISION_SURE && (!rival || rival.score <= top.score - VISION_MARGIN);
  const sameCard = ranked.filter(
    (match) => match.externalId === top.externalId && match.variant !== top.variant,
  );
  const printingSettled =
    top.variant !== null &&
    sameCard.every((match) => match.score <= top.score - VISION_PRINTING_MARGIN);
  return { picks, sure, printingSettled };
}
