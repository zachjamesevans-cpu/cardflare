"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import { Plus } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { Spinner } from "@/components/ui/spinner";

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
 * Putting a card on the Showcase: the Search tab's search, exactly.
 *
 * The founder (2026-12-02): "the showcase search feature is god awful.
 * needs to pull up the usual search we have to make it simple", then
 * "i cant click on their alt arts. it just does the base art. copy the
 * search function exactly please." So this is EverythingSearch, the
 * same field and rows as /search, cards only. A result opens the card's
 * own view as ever - every art to swipe - with ?showcase=<this page>,
 * which gives it one more button, "Add to showcase", for the art on
 * show (add-to-showcase-button.tsx). That adds it and comes back here.
 *
 * The sheet steps aside as the card opens, since a sheet is drawn above
 * everything and the card would open under it.
 *
 * Folded behind a "+" tile at the end of the grid (`tile`), or behind
 * the empty Showcase's one button (`cta`). The app's Add a card is the
 * same search (SearchLabScreen with `showcase`), opening the same Card
 * screen with the same button.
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
  /* Where the card's "Add to showcase" comes back to: this page as it
     is, /profile or /profile/edit?tab=showcase. */
  const [back, setBack] = useState("/profile");

  const openSearch = () => {
    setBack(window.location.pathname + window.location.search);
    setOpen(true);
  };
  const close = () => setOpen(false);

  const body = open ? (
    <EverythingSearch showcaseReturn={back} onOpenCard={close} />
  ) : null;

  return (
    <>
      {tile ? (
        <button
          type="button"
          onClick={openSearch}
          aria-label="Add a card"
          className="flex aspect-[63/88] w-full cursor-pointer flex-col items-center justify-center gap-0.5 rounded-[6px] border-2 border-dashed border-border-strong bg-elevated/40 text-text-secondary transition-colors hover:border-accent hover:text-accent focus-visible:border-accent focus-visible:text-accent focus-visible:outline-none"
        >
          <span aria-hidden="true" className="text-2xl leading-none font-light">
            +
          </span>
          <span className="text-[10px] font-semibold">Add</span>
        </button>
      ) : (
        <Button type="button" size="sm" onClick={openSearch}>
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
