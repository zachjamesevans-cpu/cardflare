"use client";

import { FlareButton } from "@/components/flares/flare-button";
import { useRouter } from "next/navigation";
import {
  createContext,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { X } from "lucide-react";

import { cn } from "@/lib/cn";

/**
 * Closes the card over the page, for something inside it that is done:
 * "Add to showcase" goes back to the profile underneath this way, the
 * page there exactly as it was, instead of loading it again. Null on a
 * card's own full page.
 */
export const CardModalClose = createContext<(() => void) | null>(null);

/** The close animation's length, before the route goes back. */
const CLOSE_MS = 220;

/**
 * A card opened over the page it was clicked on, floating on it: the page
 * behind blurs and darkens and the card and its details sit on that, with
 * no panel - the way a card in a Feed post opens. The founder: "notice
 * how when you click on a card in the feed, it blurs the background and
 * stuff. thats what i thought you were building for the other elements,
 * such as when you search a card." The app's card screen is the same.
 *
 * Closing fades it away first, then goes back, so the page underneath is
 * exactly where it was. Escape, the close button and a click on the blur
 * all close it. A card's own URL still opens the full page
 * (src/app/cards/[cardId]).
 *
 * The keyboard goes in with it and comes back out: the close button has it
 * on opening, the page behind is `inert` so Tab cannot wander into what is
 * blurred, and closing hands it back to whatever opened the card. Done by
 * hand and not with `<dialog>`, which the other sheets use, because the
 * Flare button's "Added" line is drawn at the top of the page (its toast in
 * flare-button.tsx) and a modal `<dialog>` would cover it and switch off its
 * View Flare link.
 */
export function CardModal({
  cardId,
  children,
}: {
  cardId: string;
  children: ReactNode;
}) {
  const router = useRouter();
  const [closing, setClosing] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);

  useLayoutEffect(() => {
    const opener = document.activeElement;
    /* What is on the page now. Anything drawn later, the "Added" line, is
       part of the card and stays reachable. */
    const behind = [...document.body.children].filter(
      (element): element is HTMLElement =>
        element instanceof HTMLElement &&
        !element.contains(root.current) &&
        !element.inert &&
        /* Next's own voice for a screen reader. */
        element.localName !== "next-route-announcer",
    );
    for (const element of behind) element.inert = true;
    closeButton.current?.focus({ preventScroll: true });

    return () => {
      for (const element of behind) element.inert = false;
      if (opener instanceof HTMLElement && opener.isConnected) {
        opener.focus({ preventScroll: true });
      }
    };
  }, []);

  const close = useCallback(() => {
    if (closing) return;
    setClosing(true);
    window.setTimeout(() => router.back(), CLOSE_MS);
  }, [closing, router]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      /* A sheet open inside the card has first claim on Escape. */
      if (event.key === "Escape" && !root.current?.querySelector("dialog[open]")) {
        close();
      }
    };
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = overflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [close]);

  return (
    <div
      ref={root}
      role="dialog"
      aria-modal="true"
      aria-label="Card"
      className="fixed inset-0 z-[100] flex justify-center"
    >
      {/* The page behind, blurred and darkened: the card zoom's own
          backdrop (card-image-zoom.tsx). A click on it closes. */}
      <button
        type="button"
        tabIndex={-1}
        aria-label="Close card"
        onClick={close}
        className={cn(
          "absolute inset-0 cursor-default bg-black/50 backdrop-blur-[14px]",
          closing ? "cf-sheet-backdrop-out" : "cf-sheet-backdrop-in",
        )}
      />
      {/* No panel: the card and its details float on the blur. */}
      <div
        className={cn(
          "relative flex h-full w-full max-w-2xl flex-col",
          closing ? "cf-sheet-backdrop-out" : "cf-sheet-backdrop-in",
        )}
      >
        <button
          ref={closeButton}
          type="button"
          onClick={close}
          aria-label="Close"
          className="absolute top-4 right-4 z-10 flex size-9 cursor-pointer items-center justify-center rounded-full bg-white/15 text-text-primary transition-colors hover:bg-white/25"
        >
          <X className="size-5" aria-hidden="true" />
        </button>
        {/* A click on empty space (not on anything in the card) closes
            it, as a click on the blur does: the founder, "you should be
            able to tap the bottom empty section to close it". */}
        <div
          className="flex flex-1 flex-col overflow-y-auto px-4 pt-16 sm:px-6"
          onClick={(event) => {
            if (event.target === event.currentTarget) close();
          }}
        >
          <CardModalClose.Provider value={close}>{children}</CardModalClose.Provider>
          <div aria-hidden="true" className="min-h-28 flex-1" onClick={close} />
        </div>
        {/* The Flare button, for THIS card (flare-button.tsx). */}
        <FlareButton
          href={`/flare?card=${cardId}`}
          label="Flare this card"
          className="absolute right-4 bottom-6"
        />
      </div>
    </div>
  );
}
