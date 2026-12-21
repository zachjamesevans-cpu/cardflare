/**
 * The cards of a post that did not go up, to be kept in the composer.
 *
 * "Posted 7 of 10 · 3 could not be posted", and the composer was emptied
 * all the same: the three were gone, with nothing to say which they were.
 * The ones that did not go stay, ready to post again.
 *
 * Pure, and twinned at mobile/src/post-leftovers.ts
 * (tests/unit/app-post-leftovers.test.ts).
 */

interface Line {
  cardId: string;
  printingId: string | null;
}

interface Answer {
  total?: number;
  posted?: number;
  alreadyUp?: number;
  /** One id for each line that went up; an older server leaves it out. */
  postedCardIds?: readonly string[];
}

/**
 * `sent` is what was posted, `isUp` whether a line is already one of the
 * player's Flares: the server counts those apart but does not name them,
 * and posting one again would only be told so.
 */
export function leftovers<T extends Line>(
  sent: readonly T[],
  answer: Answer,
  isUp: (line: T) => boolean,
): T[] {
  const { total, posted, alreadyUp = 0, postedCardIds } = answer;
  /* An older server posts all or nothing, and this was not nothing. */
  if (!postedCardIds || total === undefined || posted === undefined) return [];
  /* Nothing failed: what did not go up was up before. */
  if (posted + alreadyUp >= total) return [];

  const count = (ids: readonly string[], id: string) =>
    ids.filter((each) => each === id).length;
  const sentIds = sent.map((line) => line.cardId);
  return sent.filter((line) => {
    /* Ids name a card, not which art of it. Two arts sent and one up:
       both are kept, because nothing says which, and losing one is worse
       than being told the other is up already. */
    if (count(postedCardIds, line.cardId) >= count(sentIds, line.cardId)) return false;
    return alreadyUp === 0 || !isUp(line);
  });
}
