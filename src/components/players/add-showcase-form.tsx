"use client";

import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { Plus } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { Spinner } from "@/components/ui/spinner";
import { addShowcaseAction } from "@/lib/players/profile-actions";

/*
 * The Search tab's own search, loaded on the press of "Add" and not
 * with the profile: it is the largest thing this form holds. Client
 * only, as the Search tab draws it (search-panel.tsx): it reads this
 * device's storage as it first draws.
 */
const EverythingSearch = dynamic(
  () => import("@/components/feed/everything-search").then((m) => m.EverythingSearch),
  {
    ssr: false,
    loading: () => (
      <div className="flex min-h-24 items-center justify-center">
        <Spinner />
      </div>
    ),
  },
);

/**
 * Putting a card on the Showcase: the Search tab's search, picking a
 * card instead of opening it.
 *
 * The founder (2026-12-02): "the showcase search feature is god awful.
 * needs to pull up the usual search we have to make it simple." So this
 * is EverythingSearch - the same field, art and rows as /search - in its
 * `onPickCard` mode, cards only. A tap on a result puts that card up,
 * with the printing whose art was on show, and the sheet closes back
 * onto the profile. Dressing it is the Dress view's job, one tap on the
 * card once it is on the grid.
 *
 * Folded behind a "+" tile at the end of the grid (`tile`), or behind
 * the empty Showcase's one button (`cta`). Either opens the search in a
 * sheet over the page. The app's AddToShowcase is the same search
 * (SearchLabScreen with `onPickCard`), in a sheet titled the same.
 */
export function AddShowcaseForm({
  tile = false,
  cta,
}: {
  /** The "+" tile at the end of the grid. */
  tile?: boolean;
  /** A primary button with these words, for the empty Showcase. */
  cta?: string;
}) {
  const [open, setOpen] = useState(false);
  const [chosen, setChosen] = useState<{
    cardId: string;
    printingId: string | null;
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
      <form
        ref={form}
        action={addShowcaseAction}
        className="hidden"
        onSubmit={() => {
          /* Closed after the browser has read the inputs. */
          setTimeout(close, 0);
        }}
      >
        <input type="hidden" name="cardId" value={chosen?.cardId ?? ""} />
        <input type="hidden" name="printingId" value={chosen?.printingId ?? ""} />
      </form>

      {chosen ? (
        <div className="flex min-h-24 items-center justify-center">
          <Spinner />
        </div>
      ) : (
        <EverythingSearch
          onPickCard={(card, printing) =>
            setChosen({ cardId: card.id, printingId: printing?.id ?? null })
          }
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
