"use client";

import { useEffect, useRef, useState } from "react";
import { preload } from "react-dom";

import { WELCOME_WALL_ROWS } from "@/lib/onboarding/welcome-wall";

/** Seconds for one row to slide one full pass. The app's WALL_ROW_SECONDS. */
export const WALL_ROW_SECONDS = [70, 86, 76, 92] as const;
/** Copies of each row on the track: enough that a pass never shows an end. */
const COPIES = 3;
/** Give up waiting for a straggler after this long and show the wall. */
const READY_CAP_MS = 3000;

/**
 * The front door's wall of cards, behind sign-up and sign-in: the
 * founder (2026-12-02), "a carousel of all the TCG's most popular cards
 * ... full screen ... once you click create account, the background
 * should blur but still have that card carousel." The app draws the same
 * wall (mobile/src/welcome-wall.tsx), sharp behind its splash and
 * blurred behind its forms; the website has no splash, so here it is the
 * forms' view, and it frosts over as it arrives.
 *
 * NEVER PIECEMEAL. The files are ours (public/welcome-cards, written by
 * scripts/welcome-cards.mjs), preloaded from the document's head, and
 * the wall stays invisible until every one has decoded, then fades in
 * once, whole. Rows drift on the compositor (transform only); anyone who
 * asked for less motion gets a still wall.
 */
export function WelcomeWall() {
  /* In the head of the server render, so the browser starts on them
     before it has parsed this far. */
  for (const row of WELCOME_WALL_ROWS) {
    for (const card of row) preload(card.src, { as: "image", fetchPriority: "high" });
  }

  const wall = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const root = wall.current;
    if (!root) return;
    let live = true;
    const show = () => {
      if (live) setReady(true);
    };
    const images = Array.from(root.querySelectorAll("img"));
    void Promise.all(images.map((image) => image.decode().catch(() => undefined))).then(
      show,
    );
    const cap = window.setTimeout(show, READY_CAP_MS);
    return () => {
      live = false;
      window.clearTimeout(cap);
    };
  }, []);

  return (
    <div
      ref={wall}
      aria-hidden="true"
      data-ready={ready ? "" : undefined}
      className="cf-wall pointer-events-none fixed inset-0 z-0 overflow-hidden bg-canvas"
    >
      <div className="cf-wall-stage">
        {WELCOME_WALL_ROWS.map((row, index) => (
          <div
            key={index}
            /* Depth, gently: the odd rows sit a little further back. */
            className={index % 2 === 1 ? "scale-[0.94] opacity-80" : undefined}
          >
            <div
              className="cf-wall-track"
              data-reverse={index % 2 === 1 ? "" : undefined}
              style={{ animationDuration: `${WALL_ROW_SECONDS[index]}s` }}
            >
              {Array.from({ length: COPIES }, (_, copy) =>
                row.map((card) => (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    key={`${copy}-${card.src}`}
                    src={card.src}
                    alt=""
                    decoding="async"
                    draggable={false}
                    className="cf-wall-card"
                  />
                )),
              )}
            </div>
          </div>
        ))}
      </div>

      {/* The wall recedes, and the words over it read. */}
      <div className="absolute inset-0 bg-gradient-to-b from-canvas/50 via-canvas/30 to-canvas/90" />
      {/* Frosted: the same wall, still moving, blurred behind the form. */}
      <div className="cf-wall-frost absolute inset-0" />
    </div>
  );
}
