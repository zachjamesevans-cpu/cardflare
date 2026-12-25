"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";

import { RoomTimersCard, useRoomTimers } from "@/components/event-hub/room-timers";
import { readRoomTimer, type RoomTimerWire } from "@/lib/event-hub/room-timer-wire";

/**
 * The room's clock in one line (2026-12-24), beside the players count.
 * The founder, on the room's top: "so much info up top! how can we
 * simplify?" The clocks card became one line in the header: your
 * game's clock (the board's game, when it is not All) or the first, as
 * "One Piece R3 31:45", red at time. With more than one clock the line
 * is a button that opens the full card under the header. The app's
 * RoomClockLine (mobile/src/room-timers.tsx) says the same.
 *
 * One reading for both halves: RoomClocks polls and ticks exactly as
 * RoomTimers does (useRoomTimers), and the line in the header and the
 * card under it read it from context, so they never disagree.
 */
type Clocks = {
  timers: RoomTimerWire[];
  now: number;
  prefer: string | null;
  open: boolean;
  toggle: () => void;
};

const ClocksContext = createContext<Clocks | null>(null);

export function RoomClocks({
  initial,
  code,
  prefer,
  children,
}: {
  initial: RoomTimerWire[];
  code: string;
  /** The board's selected game, or null for All. */
  prefer: string | null;
  children: ReactNode;
}) {
  const { timers, now } = useRoomTimers(initial, code);
  const [open, setOpen] = useState(false);
  return (
    <ClocksContext.Provider
      value={{ timers, now, prefer, open, toggle: () => setOpen((value) => !value) }}
    >
      {children}
    </ClocksContext.Provider>
  );
}

/** The header's clock: " · One Piece R3 31:45", or nothing with no clocks. */
export function RoomClockLine() {
  const clocks = useContext(ClocksContext);
  if (!clocks || clocks.timers.length === 0) return null;
  const { timers, now, prefer, open, toggle } = clocks;
  const wire = timers.find((timer) => timer.game === prefer) ?? timers[0];
  const reading = readRoomTimer(wire, now);
  const many = timers.length > 1;

  const line = (
    <span className="text-sm text-text-secondary">
      {wire.gameName}
      {wire.round !== null ? ` R${wire.round}` : ""}{" "}
      <span
        suppressHydrationWarning
        className={`font-bold tabular-nums ${
          reading.atTime ? "text-danger" : "text-text-primary"
        }`}
      >
        {reading.clock}
      </span>
    </span>
  );

  return (
    <>
      <span aria-hidden="true" className="text-sm text-text-muted">
        ·
      </span>
      {many ? (
        <button
          type="button"
          onClick={toggle}
          aria-expanded={open}
          aria-label={`${wire.gameName} clock, ${reading.clock}. ${open ? "Hide" : "Show"} all clocks`}
          className="inline-flex cursor-pointer items-center gap-0.5 rounded-[var(--radius-control)] focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
        >
          {line}
          <ChevronDown
            aria-hidden="true"
            className={`size-3.5 text-text-muted transition-transform ${open ? "rotate-180" : ""}`}
          />
        </button>
      ) : (
        line
      )}
    </>
  );
}

/** Every clock, under the header, once the line has been opened. */
export function RoomClocksCard() {
  const clocks = useContext(ClocksContext);
  if (!clocks || !clocks.open) return null;
  return <RoomTimersCard timers={clocks.timers} now={clocks.now} />;
}
