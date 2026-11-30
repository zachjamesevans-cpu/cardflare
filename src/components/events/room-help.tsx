"use client";

import Link from "next/link";
import { CircleHelp } from "lucide-react";
import { useState } from "react";

import { Sheet } from "@/components/ui/sheet";
import {
  ROOM_HELP_LABEL,
  ROOM_HELP_LINES,
  ROOM_HELP_TITLE,
  TOURNAMENT_HELP_LINK,
} from "@/lib/events/room-help-copy";

/**
 * The ? at the top of a room: everything the room has to explain, in
 * one sheet, so the room itself says only what is happening. The
 * founder (2026-11-29): "consolidate all of the information of a trade
 * room into that question mark thing at the top." The app's twin is
 * the sheet behind its ? (mobile/src/tournament-help.tsx), with the
 * same words (lib/events/room-help-copy.ts).
 */
export function RoomHelpButton({ from }: { from: string }) {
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
        <div className="flex flex-col gap-4">
          <ul className="flex flex-col gap-2.5">
            {ROOM_HELP_LINES.map((line) => (
              <li key={line} className="flex gap-2 text-sm text-text-secondary">
                <span className="font-bold text-accent" aria-hidden="true">
                  •
                </span>
                <span>{line}</span>
              </li>
            ))}
          </ul>
          <Link
            href={`/tournaments?from=${encodeURIComponent(from)}`}
            className="text-sm font-semibold text-accent hover:underline"
          >
            {TOURNAMENT_HELP_LINK}
          </Link>
        </div>
      </Sheet>
    </>
  );
}
