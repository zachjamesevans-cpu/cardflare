/**
 * The composer's "who answers this" line, both platforms (2026-12-01).
 * mobile/src/who-has-it-copy.ts is this file word for word.
 *
 * "Maya Chen and 2 others near you have Cheren", "Kaito is looking for
 * cards in this Flare", and for a want nobody has yet, "We'll ping you
 * when someone nearby has it." A have nobody is after says nothing.
 */

/**
 * The promise a want makes, said the INSTANT a card goes into the
 * Flare: on the card's add toast, and in the composer while the server
 * is still being asked who has it. Build 120 waited ~1 s on that answer
 * before saying anything, so the line popped in after the add instead
 * of being part of it.
 */
export const PING_LINE = "We'll ping you when someone nearby has it.";
/** The same promise for a Flare of more than one card. */
export const PING_LINE_MANY = "We'll ping you when someone nearby has them.";

/** What a want says before (or without) anybody to name. */
export function pingLine(cardCount: number): string {
  return cardCount > 1 ? PING_LINE_MANY : PING_LINE;
}

export function whoHasItLine({
  names,
  near,
  cardCount,
  firstName,
  intent,
}: {
  names: string[];
  near: boolean;
  cardCount: number;
  firstName: string;
  intent: "want" | "showcase";
}): string | null {
  const where = near ? " near you" : "";
  const what = cardCount > 1 ? "cards in this Flare" : firstName;
  if (names.length === 0) {
    return intent === "want" ? pingLine(cardCount) : null;
  }
  const others = names.length - 1;
  const who =
    others > 0
      ? `${names[0]} and ${others} ${others === 1 ? "other" : "others"}`
      : names[0];
  const verb =
    intent === "want"
      ? `${others > 0 ? "have" : "has"} ${what}`
      : `${others > 0 ? "are" : "is"} looking for ${what}`;
  return `${who}${where} ${verb}`;
}
