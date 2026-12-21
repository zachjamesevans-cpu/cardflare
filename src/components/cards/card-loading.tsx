/**
 * A card on its way: its own shape, its name's and its number's, at the
 * sizes they will be. Drawn the moment a card is pressed, so the press has
 * an answer before the card does.
 *
 * The first art's box is card-art-carousel.tsx's, so nothing moves when the
 * real one lands.
 */
export function CardLoading() {
  return (
    <div role="status" className="flex w-full flex-col items-center gap-3">
      <span className="sr-only">Loading the card</span>
      <span
        aria-hidden="true"
        className="h-[20.5rem] w-60 animate-pulse rounded-[10px] border border-border bg-elevated"
      />
      <span
        aria-hidden="true"
        className="h-6 w-44 animate-pulse rounded-md bg-elevated"
      />
      <span
        aria-hidden="true"
        className="h-4 w-28 animate-pulse rounded-md bg-elevated"
      />
    </div>
  );
}
