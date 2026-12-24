/**
 * One of the store page's two actions, Follow and Directions (the
 * minimal pass, 2026-12-24): equal widths, 36px tall, the app's
 * ActionButton and ACTION_HEIGHT (mobile/src/store-parts.tsx). Quiet
 * unless it is Follow undone.
 */
export const STORE_ACTION_BASE =
  "flex h-9 min-w-0 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-[var(--radius-control)] text-sm transition-colors focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none";

export const STORE_ACTION_QUIET =
  "bg-elevated font-semibold text-text-primary hover:bg-border";

export const STORE_ACTION_FILLED =
  "bg-accent font-bold text-accent-contrast hover:bg-accent-hover";
