"use client";

import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { useEffect, useState } from "react";

import {
  dismissedToday,
  setFound,
  useFound,
} from "@/components/stores/store-here-state";
import { readRoomTimer } from "@/lib/event-hub/room-timer-wire";
import {
  storeHereAction,
  storePeekAction,
  storeRoomPlayersAction,
} from "@/lib/events/store-day-actions";
import {
  bannerCheckedIn,
  bannerClock,
  bannerMeta,
  TRADE_ROOM,
} from "@/lib/events/store-day-rules";
import type { StorePeek } from "@/lib/stores/store-peek";
import { checkInAction } from "@/lib/trades/handshake-actions";

/**
 * The store banner at the top of Rooms: the website's twin of the app's
 * (mobile/src/youre-here.tsx). The founder (2026-11-29): the banner "so
 * you can see the trade room of people's flares ... a central point of
 * cf --- seeing the timers in the trade room in app, and the flares of
 * what people are looking for."
 *
 * A browser cannot be asked where it is without a prompt, so this
 * looks by itself only when the site already has location permission;
 * otherwise "Find the store I'm in" is the tap that asks. Either way,
 * being there checks in: the same position goes to the server once and
 * pays the day's Embers to a signed-in player, said on the banner for a
 * few seconds and then gone.
 *
 * Since 2026-12-25 (the declutter pass) it is one quiet row on
 * charcoal, the app's twin word for word:
 *
 *   ● Dragon's Lair ............ R3 · 31:56  ›
 *     7 players · 22 Flares
 */

const PEEK_EVERY_MS = 20_000;
/** How long the check-in's word stays before the count returns. */
const CHECKED_IN_FOR_MS = 4000;

type Paid = {
  storeId: string;
  earned: number;
  started: number;
  fresh: boolean;
  /** Seated by being here; false with "Automatically join trade rooms" off. */
  inRoom: boolean;
};

export function StoreBanner({ signedIn }: { signedIn: boolean }) {
  const found = useFound();
  const [peek, setPeek] = useState<{ storeId: string; peek: StorePeek } | null>(null);
  const [paid, setPaid] = useState<Paid | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [players, setPlayers] = useState<{ code: string; count: number | null } | null>(
    null,
  );
  const [said, setSaid] = useState<string | null>(null);

  /* The look on opening: only with permission already given. */
  useEffect(() => {
    let live = true;
    const permissions =
      typeof navigator !== "undefined" ? navigator.permissions : undefined;
    if (!permissions || !("geolocation" in navigator)) return;
    permissions
      .query({ name: "geolocation" })
      .then((status) => {
        if (!live || status.state !== "granted") return;
        navigator.geolocation.getCurrentPosition(
          (position) => {
            const { latitude, longitude } = position.coords;
            void storeHereAction(latitude, longitude).then((store) => {
              if (live && store && !dismissedToday(store.storeId)) {
                setFound({ store, latitude, longitude });
              } else if (!store && signedIn) {
                /* Not at a store: the same call takes you out of any
                   room you have walked away from (leave-away.ts). */
                void checkInAction(latitude, longitude).catch(() => {});
              }
            });
          },
          () => {},
          { enableHighAccuracy: false, timeout: 10_000, maximumAge: 120_000 },
        );
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [signedIn]);

  const storeId = found?.store.storeId ?? null;
  const code = found?.store.code ?? null;

  /* Being there is the check-in, once per store found. */
  useEffect(() => {
    if (!found || !signedIn) return;
    let live = true;
    void checkInAction(found.latitude, found.longitude)
      .then((result) => {
        if (!live || !result.ok || !result.checkIn.store) return;
        const earned = result.checkIn.earned;
        const started = result.checkIn.started ?? 0;
        setPaid({
          storeId: result.checkIn.store.id,
          earned,
          started,
          fresh: earned + started > 0,
          inRoom: result.checkIn.inRoom ?? true,
        });
        /* Said for a few seconds, then the row's count again. */
        if (earned + started > 0)
          setSaid(`${result.checkIn.store.id}:${earned}:${started}`);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [found, signedIn]);

  /* The room behind the banner, while it shows. */
  useEffect(() => {
    if (!storeId || !code) return;
    let live = true;
    const load = () => {
      if (document.visibilityState !== "visible") return;
      void storePeekAction(storeId, code)
        .then((next) => {
          if (live) setPeek({ storeId, peek: next });
        })
        .catch(() => {});
    };
    load();
    const id = setInterval(load, PEEK_EVERY_MS);
    return () => {
      live = false;
      clearInterval(id);
    };
  }, [storeId, code]);

  const look = peek && peek.storeId === storeId ? peek.peek : null;
  const timers = look?.timers ?? [];
  const chip = found && paid && paid.storeId === found.store.storeId ? paid : null;
  const seated = chip?.inRoom ?? false;

  useEffect(() => {
    if (timers.length === 0) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [timers.length]);

  /* Who is in the room, for a player seated in it; null for anyone
     else, so the second line says only the Flares. */
  useEffect(() => {
    if (!code || !seated) return;
    let live = true;
    const load = () => {
      if (document.visibilityState !== "visible") return;
      void storeRoomPlayersAction(code)
        .then((count) => {
          if (live) setPlayers({ code, count });
        })
        .catch(() => {});
    };
    load();
    const id = setInterval(load, PEEK_EVERY_MS);
    return () => {
      live = false;
      clearInterval(id);
    };
  }, [code, seated]);

  /* The check-in's word, for a few seconds the moment it pays. */
  const word = chip && chip.fresh ? bannerCheckedIn(chip.earned, chip.started) : null;
  const wordKey = chip ? `${chip.storeId}:${chip.earned}:${chip.started}` : null;
  useEffect(() => {
    if (!said) return;
    const id = setTimeout(() => setSaid(null), CHECKED_IN_FOR_MS);
    return () => clearTimeout(id);
  }, [said]);

  if (!found) return null;
  const { store } = found;
  const timer = timers[0] ?? null;
  const reading = timer ? readRoomTimer(timer, now) : null;
  const clock = timer && reading ? bannerClock(timer.round, reading.clock) : null;
  const count = players && players.code === store.code && seated ? players.count : null;
  const meta = bannerMeta(count, look ? look.flareCount : null);
  const checkedIn = word && said === wordKey ? word : null;

  return (
    <section
      aria-label={store.storeName}
      className="relative flex items-center gap-1 rounded-[var(--radius-card)] bg-surface"
    >
      {/* One quiet row (2026-12-25, the declutter pass): the whole row
          opens the trade room, the clock and the count say what is on.
          The per-game clocks and the strip of cards are in the room. */}
      <Link
        href={`/e/${store.code}?here=1`}
        aria-label={[store.storeName, TRADE_ROOM, clock, checkedIn ?? meta]
          .filter(Boolean)
          .join(", ")}
        className="flex min-w-0 flex-1 flex-col gap-0.5 rounded-[var(--radius-card)] py-3 pr-2 pl-3.5 transition-colors hover:bg-elevated/60 focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
      >
        <span className="flex items-center gap-2">
          <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-accent" />
          <span className="min-w-0 flex-1 truncate text-[15px] font-bold text-text-primary">
            {store.storeName}
          </span>
          {clock && (
            <span
              className={`text-sm font-semibold tabular-nums ${reading?.atTime ? "text-danger" : "text-text-secondary"}`}
            >
              {clock}
            </span>
          )}
          <ChevronRight
            className="size-4 shrink-0 text-text-muted"
            aria-hidden="true"
          />
        </span>
        <span
          className={`truncate pl-4 text-[13px] ${checkedIn ? "font-semibold text-ember" : "text-text-muted"}`}
        >
          {checkedIn ?? (meta || "\u00a0")}
        </span>
      </Link>
    </section>
  );
}
