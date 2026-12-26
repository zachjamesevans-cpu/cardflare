import Link from "next/link";
import type { ButtonHTMLAttributes, ReactNode } from "react";

import { cn } from "@/lib/cn";

/**
 * THE filter chip: one look for every row of chips on the site, the
 * Shop's kinds, the room's games, Customize's categories, a binder's
 * All / On your hunts, a distance, a trade history's filter. The app
 * draws the same chip (mobile/src/filter-chip.tsx).
 *
 * The founder (2026-12-25): the chips "differ" from screen to screen.
 * Now one: the chip that is on is a faint wash of the accent with the
 * accent's own text, the others sit on the raised charcoal step in
 * primary text. No border on either, the same height, radius, padding
 * and type on both clients.
 *
 * Navigation tabs with an underline (a profile's Showcase / Flares /
 * Trades, a store's Posts / Events / About) are not filter chips.
 */
export function filterChipStyles(selected: boolean): string {
  return cn(
    "inline-flex h-9 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-full px-3.5 text-sm font-semibold whitespace-nowrap transition-colors disabled:cursor-default disabled:opacity-50",
    selected
      ? "bg-accent/10 text-accent"
      : "bg-elevated text-text-primary hover:bg-border",
  );
}

type Common = {
  selected: boolean;
  /** A glyph before the words. */
  icon?: ReactNode;
  /** Layout only (flex-1 in an equal-width row); never the look. */
  className?: string;
  children: ReactNode;
};

/** A chip that is a link: the room's game chips change the URL. */
export function FilterChipLink({
  selected,
  icon,
  className,
  children,
  href,
  scroll,
}: Common & { href: string; scroll?: boolean }) {
  return (
    <Link
      href={href}
      scroll={scroll}
      aria-current={selected ? "true" : undefined}
      className={cn(filterChipStyles(selected), className)}
    >
      {icon}
      {children}
    </Link>
  );
}

/**
 * A chip that is a button. `aria-pressed` unless the row says it is a
 * radio group, in which case pass `role="radio"` and `aria-checked`.
 */
export function FilterChip({
  selected,
  icon,
  className,
  children,
  role,
  ...button
}: Common & Omit<ButtonHTMLAttributes<HTMLButtonElement>, "className" | "children">) {
  return (
    <button
      type="button"
      role={role}
      aria-pressed={role ? undefined : selected}
      {...button}
      className={cn(filterChipStyles(selected), className)}
    >
      {icon}
      {children}
    </button>
  );
}
