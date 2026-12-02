import { CircleHelp } from "lucide-react";

import {
  ULTRA_HELP_LABEL,
  ULTRA_HELP_LINES,
  ULTRA_HELP_TITLE,
} from "@/lib/stores/store-page-copy";

/**
 * The ⓘ beside "cardflare Ultra store" (2026-12-01): what it means for a
 * player, in a few lines. A native disclosure, no script. The app's
 * store page opens the same lines in a sheet.
 */
export function UltraInfo() {
  return (
    <details className="group relative">
      <summary
        aria-label={ULTRA_HELP_LABEL}
        className="flex size-6 cursor-pointer list-none items-center justify-center rounded-full text-text-muted hover:text-text-primary focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none [&::-webkit-details-marker]:hidden"
      >
        <CircleHelp className="size-4" aria-hidden="true" />
      </summary>
      <div className="absolute top-7 left-0 z-20 flex w-72 flex-col gap-2 rounded-[var(--radius-panel)] border border-border bg-canvas p-4 text-sm tracking-normal normal-case shadow-lg">
        <p className="font-bold text-text-primary">{ULTRA_HELP_TITLE}</p>
        <ul className="flex flex-col gap-1.5">
          {ULTRA_HELP_LINES.map((line) => (
            <li key={line} className="flex gap-2 text-text-secondary">
              <span className="font-bold text-accent" aria-hidden="true">
                •
              </span>
              {line}
            </li>
          ))}
        </ul>
      </div>
    </details>
  );
}
