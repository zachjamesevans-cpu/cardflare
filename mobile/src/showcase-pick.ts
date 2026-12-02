/**
 * Add a card, in the app: the Search tab's screen opens as
 * "ShowcaseSearch", a result opens the real Card screen with
 * `showcase: true`, and its "Add to showcase" puts the art on show up -
 * the printing the founder swiped to, alt arts included: "i cant click
 * on their alt arts. it just does the base art. copy the search
 * function exactly please."
 *
 * The add happens two screens away from the showcase, so the card says
 * it here and the showcase reads it when it is in front again.
 */
let added = false;

/** A card has gone up from a card view. */
export function markShowcaseAdded(): void {
  added = true;
}

/** True once after an add: the showcase reads itself again. */
export function takeShowcaseAdded(): boolean {
  const was = added;
  added = false;
  return was;
}
