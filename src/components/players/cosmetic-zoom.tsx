"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { X } from "lucide-react";

import { cn } from "@/lib/cn";

/** How long the open and the close take, in ms. */
const ZOOM_MS = 220;
/** A pull down this far closes. */
const PULL_CLOSE = 90;

/**
 * A dressed card, full screen (2026-12-06). The founder: tapping the
 * card in a shop sheet opens it "large and centered, animation running
 * in full detail, over a blurred backdrop of the effect itself".
 *
 * So the card is drawn twice: once crisp in the middle, and once huge,
 * blurred and dimmed behind it, so the frame's own colour fills the
 * screen. A native `<dialog>`, opened modally, so it stacks above the
 * sheet it was opened from (both are in the top layer) and brings
 * Escape and the focus trap. Tap anywhere, the X, Escape or a pull down
 * closes it; it scales and fades both ways. The app's twin is
 * mobile/src/cosmetic-zoom.tsx.
 */
export function CosmeticZoom({
  open,
  onClose,
  label,
  children,
  backdrop,
  footer,
}: {
  open: boolean;
  onClose: () => void;
  /** What a screen reader calls it. */
  label: string;
  /** The card, drawn to fill the width it is given. */
  children: ReactNode;
  /** What glows behind, when it is not the card itself (a tilting card
      keeps its tilt to the one in front). */
  backdrop?: ReactNode;
  /** Under the card: the showcase viewer's name, note and Edit. */
  footer?: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [shown, setShown] = useState(false);
  const [pull, setPull] = useState(0);
  const [dragging, setDragging] = useState(false);
  const start = useRef<number | null>(null);
  const dragged = useRef(false);
  const closing = useRef(false);

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (open && !element.open) {
      closing.current = false;
      element.showModal();
      /* One frame drawn small and clear, then it grows in. */
      const frame = requestAnimationFrame(() => setShown(true));
      return () => cancelAnimationFrame(frame);
    }
    if (!open && element.open) element.close();
  }, [open]);

  const close = useCallback(() => {
    if (closing.current) return;
    closing.current = true;
    setShown(false);
    window.setTimeout(() => {
      dialog.current?.close();
      setPull(0);
      onClose();
    }, ZOOM_MS);
  }, [onClose]);

  return (
    <dialog
      ref={dialog}
      aria-label={label}
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
      onClick={() => {
        if (dragged.current) {
          dragged.current = false;
          return;
        }
        close();
      }}
      onPointerDown={(event) => {
        start.current = event.clientY;
        setDragging(true);
        dragged.current = false;
      }}
      onPointerMove={(event) => {
        if (start.current === null) return;
        const distance = Math.max(0, event.clientY - start.current);
        if (distance > 8) dragged.current = true;
        setPull(distance);
      }}
      onPointerUp={() => {
        start.current = null;
        setDragging(false);
        if (pull >= PULL_CLOSE) close();
        else setPull(0);
      }}
      onPointerCancel={() => {
        start.current = null;
        setDragging(false);
        setPull(0);
      }}
      className="m-0 h-dvh max-h-none w-screen max-w-none touch-none overflow-hidden border-0 bg-transparent p-0 backdrop:bg-transparent"
      style={{
        opacity: shown ? Math.max(0.35, 1 - pull / 400) : 0,
        transition: `opacity ${ZOOM_MS}ms ease-out`,
      }}
    >
      {open && (
        <>
          {/* The page behind, blurred and dimmed. */}
          <div
            className="absolute inset-0 bg-black/55 backdrop-blur-xl"
            aria-hidden="true"
          />
          {/* The effect itself, huge and soft, filling the screen. */}
          <div
            className="pointer-events-none absolute top-1/2 left-1/2 w-[min(150vw,calc(150dvh*63/88))] -translate-x-1/2 -translate-y-1/2 opacity-60 blur-[48px] saturate-150"
            aria-hidden="true"
          >
            {backdrop ?? children}
          </div>
          <div className="absolute inset-0 bg-black/25" aria-hidden="true" />

          <div className="absolute inset-0 grid place-items-center p-6">
            <div
              className="flex flex-col items-center gap-3"
              style={{
                transform: `translateY(${pull}px) scale(${shown ? 1 : 0.86})`,
                transition: !dragging
                  ? `transform ${ZOOM_MS}ms cubic-bezier(0.2, 0.8, 0.2, 1)`
                  : "none",
              }}
            >
              <div
                className={cn(
                  "drop-shadow-[0_24px_60px_rgba(0,0,0,0.6)]",
                  footer
                    ? "w-[min(80vw,calc(66dvh*63/88),26rem)]"
                    : "w-[min(86vw,calc(82dvh*63/88),30rem)]",
                )}
              >
                {children}
              </div>
              {footer}
            </div>
          </div>

          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              close();
            }}
            aria-label="Close"
            className={cn(
              "fixed top-4 right-4 z-10 flex size-9 cursor-pointer items-center justify-center rounded-full",
              "bg-white/15 text-text-primary transition-colors hover:bg-white/25",
            )}
          >
            <X className="size-5" aria-hidden="true" />
          </button>
        </>
      )}
    </dialog>
  );
}
