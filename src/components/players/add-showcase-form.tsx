"use client";

import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { Plus } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { Spinner } from "@/components/ui/spinner";
import { addShowcaseAction } from "@/lib/players/profile-actions";
import type { CardPrinting, CardResult } from "@/lib/cards/schema";

/*
 * The search is only drawn once "Add" has been pressed, and it is the
 * largest thing this form holds, so it is loaded on that press and not
 * with the profile. The form is already open around it by then: the
 * ring stands where the field lands.
 */
const CardSearch = dynamic(
  () => import("@/components/cards/card-search").then((m) => m.CardSearch),
  {
    loading: () => (
      <div className="flex min-h-24 items-center justify-center">
        <Spinner />
      </div>
    ),
  },
);

/**
 * Putting a card on the Showcase: find it, tap it, it is up.
 *
 * One step since the Showcase became the profile's first tab
 * (2026-12-02). Dressing it is the Dress view's job now, one tap on
 * the card once it is on the grid, so the add flow asks for nothing but
 * the card - the founder's "remove friction". It used to make you
 * choose a border and holo before the card could land.
 *
 * Tapping a specific printing puts that artwork up. Tapping the row
 * itself puts the card up with no printing chosen, which renders as the
 * placeholder - honest, and better than picking an alternate art the
 * player did not ask for.
 *
 * Folded behind a "+" tile at the end of the grid (`tile`), or behind
 * the empty Showcase's one button (`cta`). Either opens the search in a
 * sheet over the page. The app's AddToShowcase does the same.
 */
export function AddShowcaseForm({
  imagesEnabled,
  playerGames = [],
  tile = false,
  cta,
}: {
  imagesEnabled: boolean;
  playerGames?: readonly string[];
  /** The "+" tile at the end of the grid. */
  tile?: boolean;
  /** A primary button with these words, for the empty Showcase. */
  cta?: string;
}) {
  const [open, setOpen] = useState(false);
  const [chosen, setChosen] = useState<{
    card: CardResult;
    printing: CardPrinting | null;
  } | null>(null);
  const form = useRef<HTMLFormElement>(null);

  /* A card picked is a card sent: the hidden inputs hold it by now. */
  useEffect(() => {
    if (chosen) form.current?.requestSubmit();
  }, [chosen]);

  const close = () => {
    setChosen(null);
    setOpen(false);
  };

  const body = (
    <div className="flex flex-col gap-3">
      <p className="text-sm font-medium text-text-secondary">
        Search for a card to show off
      </p>

      <form
        ref={form}
        action={addShowcaseAction}
        className="hidden"
        onSubmit={() => {
          /* Closed after the browser has read the inputs. */
          setTimeout(close, 0);
        }}
      >
        <input type="hidden" name="cardId" value={chosen?.card.id ?? ""} />
        <input type="hidden" name="printingId" value={chosen?.printing?.id ?? ""} />
      </form>

      {chosen ? (
        <div className="flex min-h-24 items-center justify-center">
          <Spinner />
        </div>
      ) : (
        <CardSearch
          imagesEnabled={imagesEnabled}
          playerGames={playerGames}
          onSelect={(card, printing) => setChosen({ card, printing: printing ?? null })}
          autoFocus
        />
      )}
    </div>
  );

  return (
    <>
      {tile ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Add a card"
          className="flex aspect-[63/88] w-full cursor-pointer flex-col items-center justify-center gap-0.5 rounded-[6px] border-2 border-dashed border-border-strong bg-elevated/40 text-text-secondary transition-colors hover:border-accent hover:text-accent focus-visible:border-accent focus-visible:text-accent focus-visible:outline-none"
        >
          <span aria-hidden="true" className="text-2xl leading-none font-light">
            +
          </span>
          <span className="text-[10px] font-semibold">Add</span>
        </button>
      ) : (
        <Button type="button" size="sm" onClick={() => setOpen(true)}>
          <Plus className="size-4" aria-hidden="true" />
          {cta ?? "Add a card"}
        </Button>
      )}
      <Sheet open={open} onClose={close} title="Add to showcase">
        {body}
      </Sheet>
    </>
  );
}
