"use client";

import { useEffect, useSyncExternalStore } from "react";

import { PlayerTabs, type DockFace } from "./player-tabs";

/*
 * Your face for the Profile tab, kept in this browser (2026-12-25) so
 * the dock wears it from the first frame of the next page and the next
 * visit, as the app keeps it on the phone. Read only in the browser,
 * after mount, so the server never draws somebody else's.
 */
const FACE_KEY = "cf_dock_face";
let lastFace: DockFace | null = null;

function readFace(): DockFace | null {
  if (lastFace) return lastFace;
  try {
    const raw = window.localStorage.getItem(FACE_KEY);
    lastFace = raw ? (JSON.parse(raw) as DockFace) : null;
  } catch {
    lastFace = null;
  }
  return lastFace;
}

function keepFace(face: DockFace | null): void {
  lastFace = face;
  try {
    if (face) window.localStorage.setItem(FACE_KEY, JSON.stringify(face));
    else window.localStorage.removeItem(FACE_KEY);
  } catch {
    /* Private mode or storage off: memory only. */
  }
}

const noSubscribe = () => () => {};
const noFace = () => null;

/** The kept face, in the browser; nobody's on the server. */
function useKeptFace(): DockFace | null {
  return useSyncExternalStore(noSubscribe, readFace, noFace);
}

/*
 * The unread count the bar last drew, kept for as long as this browser
 * tab lives. Only ever written in the browser, after a count arrives:
 * on the server it is always zero, so nobody is ever shown a dot that
 * belongs to somebody else.
 */
let lastUnread = 0;

/**
 * The bar while its count is still on the way.
 *
 * The count streams in behind the page, so every page starts with a
 * bar that does not know it yet. Drawn with zero, the Messages dot
 * would blink off and back on at every tab somebody with a message
 * waiting opened. So the bar wears the count the last page had until
 * the new one lands: on a first load that is zero, and after that it
 * is almost always the number about to arrive.
 */
export function TabsWhileCounting() {
  const face = useKeptFace();
  return <PlayerTabs unread={lastUnread} face={face} />;
}

/** The bar with its count, which the next page starts from. */
export function TabsWithCount({
  unread,
  face = null,
}: {
  unread: number;
  face?: DockFace | null;
}) {
  useEffect(() => {
    lastUnread = unread;
  }, [unread]);
  useEffect(() => {
    keepFace(face);
  }, [face]);

  return <PlayerTabs unread={unread} face={face} />;
}
