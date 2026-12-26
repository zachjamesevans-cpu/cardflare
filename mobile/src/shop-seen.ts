import AsyncStorage from "@react-native-async-storage/async-storage";
import { useCallback, useEffect, useState } from "react";

/**
 * The shop's NEW tags, remembered on this device (2026-12-25): the slugs
 * whose sheet has been opened here. A tile stops saying NEW once you have
 * looked at it (shop-rules.ts showsNew). Nothing clears it; a new phone
 * simply starts again. The website's twin is
 * src/components/shop/shop-seen.ts, in the browser's own storage.
 *
 * Like cache.ts, it never breaks the screen: a read that fails is an
 * empty set, a write that fails is forgotten.
 */
const SEEN_KEY = "cardflare.shop.seen.v1";

/** The stored list, or nothing for anything that is not one. */
function slugsIn(raw: string | null): string[] {
  try {
    const list: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list.filter((each): each is string => typeof each === "string") : [];
  } catch {
    return [];
  }
}

export function useShopSeen(): {
  /** Null until the device has answered. */
  seen: ReadonlySet<string> | null;
  markSeen: (slug: string) => void;
} {
  const [seen, setSeen] = useState<ReadonlySet<string> | null>(null);

  useEffect(() => {
    let alive = true;
    AsyncStorage.getItem(SEEN_KEY)
      .then((raw) => {
        if (alive) setSeen((now) => new Set([...slugsIn(raw), ...(now ?? [])]));
      })
      .catch(() => alive && setSeen((now) => now ?? new Set()));
    return () => {
      alive = false;
    };
  }, []);

  const markSeen = useCallback((slug: string) => {
    setSeen((now) => {
      if (now?.has(slug)) return now;
      const next = new Set(now ?? []);
      next.add(slug);
      return next;
    });
    /* Read again before writing: the first read may not have landed. */
    void AsyncStorage.getItem(SEEN_KEY)
      .then((raw) => {
        const kept = new Set(slugsIn(raw));
        if (kept.has(slug)) return;
        kept.add(slug);
        return AsyncStorage.setItem(SEEN_KEY, JSON.stringify([...kept]));
      })
      .catch(() => {});
  }, []);

  return { seen, markSeen };
}
