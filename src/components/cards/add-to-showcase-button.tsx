"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";

import { shownArtPrinting } from "@/components/cards/card-art-carousel";
import { Button } from "@/components/ui/button";
import { addShowcaseCardAction } from "@/lib/players/showcase-actions";
import { SHOWCASE_WORDS } from "@/lib/players/showcase-dress";

/**
 * "Add to showcase", on a card's own view when Add a card's search
 * opened it (?showcase=<where to go back to>). The founder: "i cant
 * click on their alt arts. it just does the base art. copy the search
 * function exactly please." So the search opens the real card view,
 * every art to swipe, and this puts up the art on show - the printing
 * the carousel names (card-art-carousel.tsx) - then goes back to the
 * profile it came from. The app's Card screen has the same button in
 * the same place.
 */
export function AddToShowcaseButton({
  cardId,
  returnTo,
}: {
  cardId: string;
  /** A path on this site: the profile Add a card was pressed on. */
  returnTo: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [failed, setFailed] = useState<string | null>(null);
  const add = () => {
    setFailed(null);
    /* The art on show as the button is pressed: the carousel keeps it. */
    const printingId = shownArtPrinting;
    startTransition(async () => {
      let outcome: Awaited<ReturnType<typeof addShowcaseCardAction>> = "failed";
      try {
        outcome = await addShowcaseCardAction(cardId, printingId);
      } catch {
        outcome = "failed";
      }
      if (outcome === "ok") {
        router.push(returnTo);
        router.refresh();
        return;
      }
      setFailed(
        outcome === "full"
          ? SHOWCASE_WORDS.full
          : outcome === "duplicate"
            ? SHOWCASE_WORDS.already
            : SHOWCASE_WORDS.failed,
      );
    });
  };

  return (
    <div className="flex flex-col items-stretch gap-2">
      <Button type="button" onClick={add} disabled={pending}>
        {pending ? "Adding…" : SHOWCASE_WORDS.addThis}
      </Button>
      {failed && (
        <p role="alert" className="text-center text-sm text-danger">
          {failed}
        </p>
      )}
    </div>
  );
}
