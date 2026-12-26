"use client";

import { useCallback, useSyncExternalStore } from "react";

/**
 * The shop's NEW tags, remembered in this browser (2026-12-25): the
 * slugs whose sheet has been opened here. A tile stops saying NEW once
 * you have looked at it (shop-rules.ts showsNew). Nothing clears it; a
 * new browser simply starts again. The app's twin is
 * mobile/src/shop-seen.ts.
 *
 * It never breaks the page: storage that cannot be read is an empty
 * set, a write that fails is forgotten. On the server, and while the
 * page hydrates, the answer is null (unknown), so no tag is drawn that
 * would then disappear.
 */
const SEEN_KEY = "cardflare.shop.seen.v1";

const listeners = new Set<() => void>();
let current: ReadonlySet<string> | null = null;

function read(): ReadonlySet<string> {
  try {
    const raw = window.localStorage.getItem(SEEN_KEY);
    const list: unknown = raw ? JSON.parse(raw) : [];
    return new Set(
      Array.isArray(list)
        ? list.filter((each): each is string => typeof each === "string")
        : [],
    );
  } catch {
    return new Set();
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function snapshot(): ReadonlySet<string> {
  current ??= read();
  return current;
}

const serverSnapshot = () => null;

export function useShopSeen(): {
  seen: ReadonlySet<string> | null;
  markSeen: (slug: string) => void;
} {
  const seen = useSyncExternalStore(subscribe, snapshot, serverSnapshot);
  const markSeen = useCallback((slug: string) => {
    const now = snapshot();
    if (now.has(slug)) return;
    const next = new Set(now);
    next.add(slug);
    current = next;
    try {
      window.localStorage.setItem(SEEN_KEY, JSON.stringify([...next]));
    } catch {
      /* Forgotten: the tag comes back next visit, which is harmless. */
    }
    for (const listener of listeners) listener();
  }, []);
  return { seen, markSeen };
}
