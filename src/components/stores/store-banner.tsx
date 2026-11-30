"use client";

import Link from "next/link";
import { ArrowRight, Check, Flame, Store, Timer, X } from "lucide-react";
import { useEffect, useState } from "react";

import {
  dismissForToday,
  dismissedToday,
  setFound,
  useFound,
} from "@/components/stores/store-here-state";
import { readRoomTimer } from "@/lib/event-hub/room-timer-wire";
import { storeHereAction, storePeekAction } from "@/lib/events/store-day-actions";
import {
  JOIN_TRADE_ROOM,
  NOT_NOW,
  OPEN_TRADE_ROOM,
  roomPeekLine,
  youreAtLine,
} from "@/lib/events/store-day-rules";
import { checkedInChip, roomStartedLine } from "@/lib/stores/check-in-copy";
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
 * pays the day's Embers to a signed-in player, shown on the chip.
 */

const PEEK_EVERY_MS = 20_000;
const SHOWN_CARDS = 7;
const CHIP_SPARKS = 8;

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
  const [hidden, setHidden] = useState<string | null>(null);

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
  const timers = (look?.timers ?? []).slice(0, 2);

  useEffect(() => {
    if (timers.length === 0) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [timers.length]);

  if (!found || hidden === found.store.storeId) return null;
  const { store } = found;
  const chip = paid && paid.storeId === store.storeId ? paid : null;
  /* "Join trade room" when the check-in did not seat you (2026-11-29). */
  const door = chip && !chip.inRoom ? JOIN_TRADE_ROOM : OPEN_TRADE_ROOM;
  const total = look?.flareCount ?? 0;
  const cards = look?.cards ?? [];
  const shown = total > SHOWN_CARDS ? cards.slice(0, SHOWN_CARDS - 1) : cards;
  const extra = total - shown.length;

  return (
    <section
      aria-label={youreAtLine(store.storeName)}
      className="relative flex flex-col gap-3 rounded-[var(--radius-card)] border border-accent bg-surface p-3"
    >
      <div className="flex items-center gap-2">
        <Store className="size-[18px] shrink-0 text-accent" aria-hidden="true" />
        <p className="min-w-0 flex-1 truncate text-[15px] font-extrabold text-text-primary">
          {youreAtLine(store.storeName)}
        </p>
        {chip && <EmberChip earned={chip.earned + chip.started} fresh={chip.fresh} />}
        <button
          type="button"
          aria-label={NOT_NOW}
          title={NOT_NOW}
          onClick={() => {
            dismissForToday(store.storeId);
            setHidden(store.storeId);
          }}
          className="-mr-1 inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-full text-text-muted hover:bg-elevated hover:text-text-primary"
        >
          <X className="size-4" aria-hidden="true" />
        </button>
      </div>

      {chip && chip.started > 0 && (
        <p className="-mt-1.5 text-xs font-bold text-ember">
          {roomStartedLine(chip.started)}
        </p>
      )}

      {/* The wall's clocks, for whoever stepped away from it. */}
      {timers.map((wire) => {
        const reading = readRoomTimer(wire, now);
        return (
          <div
            key={wire.id}
            className="flex items-center gap-2 rounded-[var(--radius-control)] bg-elevated px-2.5 py-1.5"
          >
            <Timer
              className={`size-[15px] shrink-0 ${reading.atTime ? "text-danger" : "text-text-secondary"}`}
              aria-hidden="true"
            />
            <p className="min-w-0 flex-1 truncate text-[13px] font-bold text-text-primary">
              {wire.gameName}
              <span className="font-medium text-text-muted">
                {wire.round !== null ? ` · Round ${wire.round}` : ""}
                {` · ${reading.label}`}
              </span>
            </p>
            <span
              className={`text-[17px] font-extrabold tabular-nums ${reading.atTime ? "text-danger" : "text-text-primary"}`}
            >
              {reading.clock}
            </span>
          </div>
        );
      })}

      {/* What people here are looking for. */}
      <div className="flex flex-col gap-1.5">
        <p className="text-xs font-semibold text-text-secondary">
          {look ? roomPeekLine(total) : " "}
        </p>
        {shown.length > 0 && (
          <div className="grid grid-cols-7 gap-1.5">
            {shown.map((card) => (
              <span
                key={card.id}
                className={`aspect-[63/88] w-full overflow-hidden rounded bg-elevated ${card.intent === "showcase" ? "ring-1 ring-accent" : ""}`}
              >
                {card.imageUrl ? (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    src={card.imageUrl}
                    alt={card.cardName}
                    loading="lazy"
                    decoding="async"
                    className="size-full object-contain"
                  />
                ) : (
                  <span className="line-clamp-4 p-1 text-[8px] text-text-muted">
                    {card.cardName}
                  </span>
                )}
              </span>
            ))}
            {extra > 0 && (
              <span className="flex aspect-[63/88] w-full items-center justify-center rounded bg-elevated text-[13px] font-extrabold text-text-primary">
                +{extra}
              </span>
            )}
          </div>
        )}
      </div>

      <Link
        href={`/e/${store.code}?here=1`}
        className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-full bg-accent text-sm font-extrabold text-accent-contrast hover:opacity-90"
      >
        {door}
        <ArrowRight className="size-[15px]" aria-hidden="true" />
      </Link>
    </section>
  );
}

/**
 * The small burst: a check-in paying. The chip pops, eight sparks fly,
 * the number counts up. The app plays the same (EmberChip).
 */
function EmberChip({ earned, fresh }: { earned: number; fresh: boolean }) {
  const paid = earned > 0;
  const counted = useCountUp(fresh ? earned : 0);
  const label = checkedInChip(earned);
  const text = fresh && paid ? `+${counted} Ember${earned === 1 ? "" : "s"}` : label;
  return (
    <span className="relative inline-flex shrink-0 items-center justify-center">
      {paid &&
        fresh &&
        Array.from({ length: CHIP_SPARKS }, (_, index) => (
          <span
            key={index}
            aria-hidden="true"
            style={
              {
                "--cf-angle": `${(360 / CHIP_SPARKS) * index + 17}deg`,
                "--cf-reach": `${-34 - (index % 2) * 12}px`,
                animationDelay: `${120 + (index % 3) * 30}ms`,
              } as React.CSSProperties
            }
            className="absolute top-1/2 left-1/2 -ml-[2px] h-2.5 w-1 origin-[50%_0] rounded-full bg-ember opacity-0 motion-safe:animate-[cf-burst-spark_700ms_var(--ease-out-soft)_both]"
          />
        ))}
      <span
        aria-label={label}
        className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-extrabold tabular-nums ${
          paid
            ? "border-ember bg-ember/15 text-ember"
            : "border-border text-text-secondary"
        } ${fresh ? "motion-safe:animate-[cf-burst-pop_480ms_var(--ease-out-soft)_both]" : ""}`}
      >
        {paid ? (
          <Flame className="size-3" fill="currentColor" aria-hidden="true" />
        ) : (
          <Check className="size-3" aria-hidden="true" />
        )}
        {text}
      </span>
    </span>
  );
}

function useCountUp(target: number): number {
  const [value, setValue] = useState(0);
  useEffect(() => {
    if (target <= 0) return;
    const start = Date.now();
    const id = setInterval(() => {
      const t = Math.min(1, (Date.now() - start - 200) / 700);
      setValue(Math.round((t <= 0 ? 0 : 1 - Math.pow(1 - t, 3)) * target));
      if (t >= 1) clearInterval(id);
    }, 16);
    return () => clearInterval(id);
  }, [target]);
  return value;
}
