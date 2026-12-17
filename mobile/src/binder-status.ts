/**
 * The words the binder page wears instead of a paragraph: the status
 * pill, the "wanted nearby" line and the one-time move tip. The website's
 * src/lib/binder/binder-status.ts says exactly the same.
 *
 * The founder, on the sentences that sat above and below the pockets:
 * "i dont like how there's just this small text above and below that
 * isnt contextual. it's just always present." So the switch is a pill
 * (tap it, the settings sheet says what it means), the line under it
 * appears only when it has news, and the tip shows until the owner has
 * moved a card once.
 */

/** The binder's switch, as a pill: lime when up for trade. */
export function binderStatusLabel(forTrade: boolean, isPublic: boolean): string {
  if (forTrade) return "Up for trade";
  return isPublic ? "On profile" : "Private";
}

/** "3 of these are wanted nearby": only drawn when it is more than none. */
export function wantedNearbyLine(cards: number): string {
  return `${cards} of these ${cards === 1 ? "is" : "are"} wanted nearby`;
}

/**
 * The flame on a pocket somebody nearby wants, said aloud: the badge
 * itself is a flame and the number (2026-12-16, in place of the
 * WANTED NEARBY strip).
 */
export function wantedBadgeLabel(players: number): string {
  return `wanted by ${players} nearby`;
}

/** The move tip, until the owner has held a card once. */
export const MOVE_HINT = "Hold a card to move it, or drop it on Remove.";

/** Where "the owner has moved a card" is remembered, on this device. */
export const MOVE_HINT_KEY = "cardflare.binderMoveHintDone";

/**
 * What the owner's "?" under the page says (2026-12-17, the founder:
 * "I prefer not having too much text on this page - maybe a small
 * question mark tappable circle ... that explains this binder").
 */
export const BINDER_HELP_TITLE = "How this binder works";

export function binderHelp(forTrade: boolean): string[] {
  return [
    forTrade
      ? "Cards you add here are matched with players near you who are hunting them. A flame on a card shows how many want it."
      : "Turn on Up for trade and players near you who are hunting these cards are matched with them.",
    "Tap an empty pocket to add a card. Hold a card to move it, or drop it on Remove.",
    "Share sends a link to this binder. The pencil changes its name and who can see it.",
  ];
}
