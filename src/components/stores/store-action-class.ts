/**
 * One of the store page's row of three, Follow · Directions · Share
 * (2026-12-24): equal widths, 40px tall, the app's ActionButton
 * (mobile/src/store-parts.tsx). Quiet unless it is Follow undone.
 */
export const STORE_ACTION_BASE =
  "flex h-10 min-w-0 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-[var(--radius-control)] text-[15px] transition-colors";

export const STORE_ACTION_QUIET =
  "bg-elevated font-semibold text-text-primary hover:bg-border";

export const STORE_ACTION_FILLED =
  "bg-accent font-extrabold text-accent-contrast hover:bg-accent-hover";
