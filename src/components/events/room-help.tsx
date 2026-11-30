"use client";

import { CircleHelp } from "lucide-react";
import { useState } from "react";

import { Sheet } from "@/components/ui/sheet";
import {
  ROOM_HELP_LABEL,
  ROOM_HELP_LINES,
  ROOM_HELP_TITLE,
  TOURNAMENT_HELP_LINES,
  TOURNAMENT_HELP_TITLE,
} from "@/lib/events/room-help-copy";

/**
 * The ? at the top of a room: the room in four lines and a first
 * tournament in three, so the room itself says only what is happening.
 * The founder (2026-11-29): "consolidate all of the information of a
 * trade room into that question mark thing", then "this needs to go
 * down to like 20% of this." The app's twin is its ? sheet
 * (mobile/src/tournament-help.tsx), with the same words.
 */
export function RoomHelpButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        aria-label={ROOM_HELP_LABEL}
        title={ROOM_HELP_LABEL}
        onClick={() => setOpen(true)}
        className="inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-full border border-border bg-surface text-text-secondary transition-colors hover:border-border-strong hover:text-text-primary"
      >
        <CircleHelp className="size-4" aria-hidden="true" />
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title={ROOM_HELP_TITLE}>
        <div className="flex flex-col gap-5">
          <HelpList lines={ROOM_HELP_LINES} />
          <div className="flex flex-col gap-2">
            <h3 className="font-bold text-text-primary">{TOURNAMENT_HELP_TITLE}</h3>
            <HelpList lines={TOURNAMENT_HELP_LINES} />
          </div>
        </div>
      </Sheet>
    </>
  );
}

function HelpList({ lines }: { lines: readonly string[] }) {
  return (
    <ul className="flex flex-col gap-2">
      {lines.map((line) => (
        <li key={line} className="flex gap-2 text-sm text-text-secondary">
          <span className="font-bold text-accent" aria-hidden="true">
            •
          </span>
          <span>{line}</span>
        </li>
      ))}
    </ul>
  );
}
