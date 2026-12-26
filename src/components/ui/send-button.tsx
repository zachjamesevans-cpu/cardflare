import type { ButtonHTMLAttributes, ReactNode } from "react";

import { cn } from "@/lib/cn";

/**
 * Send, in every message composer (2026-12-25): muted and inert while
 * the box is empty or only spaces, lime the moment there is something
 * to send. A lime button that does nothing is a button that lies. The
 * app's twin is mobile/src/send-button.tsx.
 *
 * `empty` is the caller's `!draft.trim()`; `pending` dims it while the
 * message is on its way, as every button here does.
 */
const SEND_BASE =
  "inline-flex h-9 shrink-0 items-center justify-center gap-2 rounded-[var(--radius-control)] " +
  "px-3.5 text-sm font-semibold whitespace-nowrap transition-colors duration-[var(--duration-base)]";
/* Lime only with something to send. cn joins without resolving, so the
   two looks never share a class to fight over. */
export const SEND_LIVE =
  "cursor-pointer bg-accent text-accent-contrast hover:bg-accent-hover disabled:cursor-default disabled:opacity-60";
export const SEND_MUTED =
  "cursor-default border border-border bg-elevated text-text-muted";

export function sendButtonStyles(empty: boolean, className?: string) {
  return cn(SEND_BASE, empty ? SEND_MUTED : SEND_LIVE, className);
}

export function SendButton({
  empty,
  pending = false,
  className,
  children,
  type = "submit",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  /** Nothing to send yet: the draft is empty or whitespace. */
  empty: boolean;
  pending?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type={type}
      {...props}
      disabled={empty || pending || props.disabled}
      className={sendButtonStyles(empty, className)}
    >
      {children}
    </button>
  );
}
