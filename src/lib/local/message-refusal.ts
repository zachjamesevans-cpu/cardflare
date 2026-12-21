/**
 * What a message that did not go says to the person who wrote it. The
 * API answers with these words too, so the app shows the same sentence.
 */

/** A word the filter refuses (moderation/objectionable.ts). */
export const REFUSED_WORD =
  "That has a word cardflare does not allow. Change it and send it again.";

export function sendFailureMessage(reason: string): string {
  switch (reason) {
    case "refused":
      return REFUSED_WORD;
    case "closed":
      return "You can't message this player.";
    default:
      return "Something went wrong. Please try again in a moment.";
  }
}
