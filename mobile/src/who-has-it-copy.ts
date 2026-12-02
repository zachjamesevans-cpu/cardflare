/**
 * The composer's "who answers this" line, both platforms (2026-12-01).
 * mobile/src/who-has-it-copy.ts is this file word for word.
 *
 * "Maya Chen and 2 others near you have Cheren", "Kaito is looking for
 * cards in this Flare", and for a want nobody has yet, "We'll tell you
 * the moment someone near you has Cheren." A have nobody is after says
 * nothing.
 */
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
    return intent === "want"
      ? `We'll tell you the moment someone${where} has ${what}.`
      : null;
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
