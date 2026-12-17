"use client";

import { useEffect, useRef, type PointerEvent, type ReactNode } from "react";

import { cn } from "@/lib/cn";
import {
  settleToward,
  tiltFromLean,
  tiltFromPoint,
  tiltStrength,
} from "@/lib/players/tilt-rules";

/**
 * The showcase card you can tilt (2026-12-11). The founder: "use the
 * gyro in the iphones to move the card holos, and make them 3d? and u
 * can also use ur finger to move them."
 *
 * The card turns in perspective toward a finger or the mouse, and with
 * the phone's own lean where the browser gives it; a glare follows the
 * light and, on a card wearing a holo, a band of colour slides across
 * it, brighter the further it leans. The numbers are tilt-rules.ts,
 * the look is `.cf-tilt` in globals.css, and the app's twin is
 * mobile/src/tilt.tsx.
 *
 * Everything moves through three CSS variables set on the element, so a
 * tilt never re-renders React.
 */

type Orientation = typeof DeviceOrientationEvent & {
  requestPermission?: () => Promise<"granted" | "denied">;
};

/**
 * Safari on an iPhone shares the phone's lean only after asking, and
 * only from inside a tap. So the tap that opens the card asks; a "no"
 * leaves the finger, which always works.
 */
export function askForMotion(): void {
  if (typeof window === "undefined") return;
  if (!window.matchMedia?.("(pointer: coarse)").matches) return;
  const orientation = window.DeviceOrientationEvent as Orientation | undefined;
  if (typeof orientation?.requestPermission !== "function") return;
  orientation.requestPermission().catch(() => undefined);
}

export function TiltCard({
  holo,
  radius,
  className,
  children,
}: {
  /** The card wears a holo: the light carries colour too. */
  holo: boolean;
  /** The card's corner in px, so the light stays on the card. */
  radius: number;
  className?: string;
  children: ReactNode;
}) {
  const card = useRef<HTMLDivElement>(null);
  /* A finger or the mouse is on the card: it leads, the phone waits. */
  const pointing = useRef(false);
  const start = useRef<{ x: number; y: number } | null>(null);
  const moved = useRef(false);

  const set = (x: number, y: number) => {
    const element = card.current;
    if (!element) return;
    element.style.setProperty("--tx", x.toFixed(3));
    element.style.setProperty("--ty", y.toFixed(3));
    element.style.setProperty("--tm", tiltStrength(x, y).toFixed(3));
  };

  /* The phone's lean, against however it was being held. */
  useEffect(() => {
    let straight: { beta: number; gamma: number } | null = null;
    const lean = (event: DeviceOrientationEvent) => {
      if (event.beta === null || event.gamma === null) return;
      if (!straight) straight = { beta: event.beta, gamma: event.gamma };
      straight = {
        beta: settleToward(straight.beta, event.beta),
        gamma: settleToward(straight.gamma, event.gamma),
      };
      if (pointing.current) return;
      /* gamma: right edge down is +; beta: the top tipping away is -,
         which presses the top: an upward tilt. */
      set(
        tiltFromLean(event.gamma - straight.gamma),
        tiltFromLean(event.beta - straight.beta),
      );
    };
    window.addEventListener("deviceorientation", lean);
    return () => window.removeEventListener("deviceorientation", lean);
  }, []);

  const follow = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const at = tiltFromPoint(
      event.clientX - box.left,
      event.clientY - box.top,
      box.width,
      box.height,
    );
    set(at.x, at.y);
  };

  const release = () => {
    pointing.current = false;
    start.current = null;
    set(0, 0);
  };

  return (
    <div
      ref={card}
      className={cn("cf-tilt", className)}
      style={{ borderRadius: radius }}
      onPointerEnter={(event) => {
        if (event.pointerType === "mouse") {
          pointing.current = true;
          follow(event);
        }
      }}
      onPointerDown={(event) => {
        /* The viewer behind closes on a pull: a finger on the card tilts
           it instead. */
        event.stopPropagation();
        pointing.current = true;
        moved.current = false;
        start.current = { x: event.clientX, y: event.clientY };
        event.currentTarget.setPointerCapture?.(event.pointerId);
        follow(event);
      }}
      onPointerMove={(event) => {
        if (!pointing.current) return;
        event.stopPropagation();
        if (
          start.current &&
          Math.hypot(event.clientX - start.current.x, event.clientY - start.current.y) >
            8
        ) {
          moved.current = true;
        }
        follow(event);
      }}
      onPointerUp={(event) => {
        event.stopPropagation();
        if (event.pointerType !== "mouse") release();
        else start.current = null;
      }}
      onPointerCancel={release}
      onPointerLeave={(event) => {
        if (event.pointerType === "mouse") release();
      }}
      onClick={(event) => {
        /* A finger that tilted the card is not a tap on it. */
        if (moved.current) {
          event.stopPropagation();
          moved.current = false;
        }
      }}
    >
      {children}
      {holo && <span className="cf-tilt-sheen" aria-hidden="true" />}
      <span className="cf-tilt-glare" aria-hidden="true" />
    </div>
  );
}
