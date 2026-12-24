import {
  ULTRA_HELP_LABEL,
  ULTRA_HELP_LINES,
  ULTRA_HELP_TITLE,
} from "@/lib/stores/store-page-copy";

/**
 * What cardflare Ultra means for a player, in a few lines (2026-12-01).
 * Since the minimal pass (2026-12-24) the way in is one small accent
 * word, ULTRA, beside the store's name in its bio, as the app's StoreBio
 * draws it. A native disclosure, no script. The app opens the same
 * lines in a sheet.
 */
export function UltraInfo() {
  return (
    <details className="group relative">
      <summary
        aria-label={ULTRA_HELP_LABEL}
        className="-m-1.5 flex cursor-pointer list-none items-center rounded-[var(--radius-control)] p-1.5 text-[11px] font-bold tracking-[1px] text-accent hover:text-accent-hover focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none [&::-webkit-details-marker]:hidden"
      >
        <span aria-hidden="true">ULTRA</span>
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
