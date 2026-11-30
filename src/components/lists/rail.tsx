/**
 * A horizontal shelf of cards.
 *
 * No fade on the trailing edge any more. The founder (2026-11-29): "the
 * faded carousel thing on the right doesn't look right... it's like not
 * the right size": it was drawn half the rail's height. The next card
 * peeks in cut off at the edge, which says "swipe" on its own, the way
 * the composer's carousel does. The app's rail is the same.
 */
export function Rail({
  children,
  ariaLabel,
  labelledBy,
}: {
  children: React.ReactNode;
  ariaLabel?: string;
  labelledBy?: string;
}) {
  return (
    /*
     * Pulled back by exactly the padding below, so the first card's edge
     * lands on the same line as everything above it. Without this the
     * shelf sat eight pixels right of the header it belongs to, which is
     * the sort of thing nobody can name and everybody can see.
     */
    <div className="relative -mx-3">
      <ul
        aria-label={ariaLabel}
        aria-labelledby={labelledBy}
        /*
         * The padding is for the glow, not for looks. `overflow-x-auto`
         * clips vertically as well as horizontally, so a ring with a
         * soft shadow on a tile - which is how a card you are holding
         * is marked - got sliced off at the top and at the left edge
         * where those tiles now sort to. This is the room it needs.
         *
         * Twelve, not eight: the shadow is a 10px blur sitting outside
         * a 2px ring, so eight pixels cut the last of it off. The list is
         * pulled up by six so the tiles sit where the founder's spacing
         * cut left them; the founder saw the glow "cut through the
         * header" when it was clipped flat under the divider. Measure the
         * glow before changing this, and keep the negative margins in
         * step or the shelf stops lining up with its header.
         */
        className="-mt-1.5 flex items-start gap-2 overflow-x-auto px-3 pt-3 pb-1"
      >
        {children}
      </ul>
    </div>
  );
}
