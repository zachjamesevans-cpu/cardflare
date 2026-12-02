"use client";

import { useContext } from "react";
import { useRouter } from "next/navigation";

import { shownArtImage, shownArtPrinting } from "@/components/cards/card-art-carousel";
import { CardModalClose } from "@/components/cards/card-modal";
import { Button } from "@/components/ui/button";
import { addShowcaseCardAction } from "@/lib/players/showcase-actions";
import { SHOWCASE_WORDS } from "@/lib/players/showcase-dress";
import {
  beginShowcaseAdd,
  failShowcaseAdd,
  settleShowcaseAdd,
} from "@/lib/players/showcase-pending";

/**
 * "Add to showcase", on a card's own view when Add a card's search
 * opened it (?showcase=<where to go back to>). The founder: "i cant
 * click on their alt arts. it just does the base art. copy the search
 * function exactly please." So the search opens the real card view,
 * every art to swipe, and this puts up the art on show - the printing
 * the carousel names (card-art-carousel.tsx).
 *
 * At once, not after the server: "when clicking add card to showcase,
 * it takes like 3 seconds for it to load. can u make it more instant,
 * even before the server actually puts it there?" The tap lays the card
 * on the grid (showcase-pending.ts) and closes the card view onto the
 * profile underneath, which is already drawing it; the write runs
 * behind, and a refusal takes the card back off with the reason under
 * the grid. On a card's own full page there is no profile underneath,
 * so it goes to `returnTo`. The app's Card screen does the same.
 */
export function AddToShowcaseButton({
  cardId,
  name,
  number,
  imageUrl,
  returnTo,
}: {
  cardId: string;
  name: string;
  number: string;
  /** The first art's picture, if the carousel has not said which is on show. */
  imageUrl: string | null;
  /** A path on this site: the profile Add a card was pressed on. */
  returnTo: string;
}) {
  const router = useRouter();
  const closeModal = useContext(CardModalClose);

  const add = () => {
    /* The art on show as the button is pressed: the carousel keeps it. */
    const printingId = shownArtPrinting;
    const key = beginShowcaseAdd({
      cardId,
      printingId,
      name,
      number,
      imageUrl: shownArtImage ?? imageUrl,
      position: Number.MAX_SAFE_INTEGER,
      frame: null,
      holo: null,
      note: null,
      dress: {},
    });
    /* Null: this art is already on its way up; just go back to it. */
    if (key) {
      addShowcaseCardAction(cardId, printingId).then(
        (outcome) => {
          if (outcome.ok) settleShowcaseAdd(key, outcome.id);
          else
            failShowcaseAdd(
              key,
              outcome.reason === "full"
                ? SHOWCASE_WORDS.full
                : outcome.reason === "duplicate"
                  ? SHOWCASE_WORDS.already
                  : SHOWCASE_WORDS.failed,
            );
        },
        () => failShowcaseAdd(key, SHOWCASE_WORDS.failed),
      );
    }
    if (closeModal) closeModal();
    else router.push(returnTo);
  };

  return (
    <div className="flex flex-col items-stretch gap-2">
      <Button type="button" onClick={add}>
        {SHOWCASE_WORDS.addThis}
      </Button>
    </div>
  );
}
