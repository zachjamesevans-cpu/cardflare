"use client";

import { useEffect, useId, useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";

import { yourRowLine, yourRowOffers } from "@/lib/events/room-view";

/**
 * Your own place on the room's board, folded to one row.
 *
 * The founder (2026-11-15), after scanning into a room: "When someone
 * scans into a room I feel like it should be dead simple imo. This is
 * so much info." Then the declutter (2026-12-25): "Your 3 Flares are
 * up", Hide, an Open to trades pill and a "You · 3 cards" header were
 * four ways of saying you were here. Now it is one row, folded by
 * default, "You · Open to trades · 3 Flares" with a chevron, and the
 * whole row is the tap. Open, it is your cards and then the Open to
 * trades switch; Found it and Take down are in each card's view.
 *
 * It starts open when somebody has offered on one of them, because that
 * is when you need it, and opens itself when an offer arrives on a
 * refresh. The offers note above the board links here
 * (`#flares-<session>`), so a tap on that link, or arriving with it in
 * the address, opens the group first and then scrolls to it: a hidden
 * group is not somewhere the browser can scroll to by itself.
 *
 * A client island around server-rendered children: the group arrives
 * whole, forms intact, and is only hidden while folded, never thrown
 * away. The app's room folds the same group with the same words
 * (mobile/src/room-view.ts holds them on that side).
 */
export function YourFlaresFold({
  count,
  openToTrades,
  initialOpen,
  offers = 0,
  anchorId,
  children,
}: {
  /** How many Flares the viewer has on this board. */
  count: number;
  /** Whether the viewer is open to trades in this room. */
  openToTrades: boolean;
  /** Open on arrival. Folded in the room (2026-12-26): offers are said on the row. */
  initialOpen: boolean;
  /** How many of the viewer's Flares have an offer waiting. */
  offers?: number;
  /** The id the offers note links to, inside the group. */
  anchorId: string;
  children?: ReactNode;
}) {
  const [open, setOpen] = useState(initialOpen);
  const [jump, setJump] = useState(0);
  const id = useId();

  /* The offers note's link, or the address, asking for this group. */
  useEffect(() => {
    const target = `#${anchorId}`;
    const reveal = () => {
      setOpen(true);
      setJump((value) => value + 1);
    };
    const onClick = (event: MouseEvent) => {
      const link =
        event.target instanceof Element ? event.target.closest("a[href]") : null;
      if (link?.getAttribute("href") === target) reveal();
    };
    const onHash = () => {
      if (window.location.hash === target) reveal();
    };
    document.addEventListener("click", onClick);
    window.addEventListener("hashchange", onHash);
    const frame = window.requestAnimationFrame(onHash);
    return () => {
      document.removeEventListener("click", onClick);
      window.removeEventListener("hashchange", onHash);
      window.cancelAnimationFrame(frame);
    };
  }, [anchorId]);

  /* Once the group is on screen, go to it. */
  useEffect(() => {
    if (jump === 0) return;
    document.getElementById(anchorId)?.scrollIntoView({ block: "start" });
  }, [jump, anchorId]);

  return (
    <div className="flex flex-col gap-1.5">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-controls={id}
        className="flex min-h-11 w-full cursor-pointer items-center justify-between gap-3 rounded-[var(--radius-control)] text-left text-[15px] focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
      >
        <span className="min-w-0 truncate font-semibold text-text-primary tabular-nums">
          {yourRowLine(count, openToTrades)}
          {yourRowOffers(offers) && (
            <span className="text-accent"> · {yourRowOffers(offers)}</span>
          )}
        </span>
        <ChevronDown
          aria-hidden="true"
          className={`size-5 shrink-0 text-text-muted transition-transform duration-300 ${open ? "rotate-180" : ""}`}
        />
      </button>

      <div id={id} hidden={!open} className={open ? "flex flex-col gap-3" : "hidden"}>
        {children}
      </div>
    </div>
  );
}
