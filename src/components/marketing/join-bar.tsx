import Link from "next/link";

import { Logo } from "@/components/brand/logo";
import { buttonStyles } from "@/components/ui/button";
import type { Viewer } from "@/lib/auth/session";
import { cn } from "@/lib/cn";
import { SITE } from "@/lib/site";

/** The homepage's headline (hero.tsx), in one line. */
export const JOIN_LINE_START = "Find the card.";
export const JOIN_LINE_END = "Make the trade.";
export const JOIN_BUTTON = "Join free";

/**
 * Sign-up that comes back to the page it started on: the same
 * `/signup?next=` door the Follow buttons on /p and /s use.
 */
export function joinHref(path: string): string {
  return `/signup?next=${encodeURIComponent(path)}`;
}

/**
 * The slim bar over a shared page, for somebody signed out.
 *
 * A shared binder, profile or store is how most new people first see
 * cardflare, and the page itself says nothing about what cardflare is.
 * So above it: the name, the homepage's line, and one way in that
 * returns them here. Nothing at all for anyone signed in.
 *
 * Under the tab-page chrome (/b and /p), whose wordmark is already
 * centred directly above, the bar leaves its own out (`wordmark`
 * false) rather than draw the name twice in a row.
 */
export function JoinBar({
  viewer,
  path,
  wordmark = true,
  className,
}: {
  viewer: Viewer;
  /** This page's own path, where sign-up sends them back to. */
  path: string;
  /** Draw the wordmark at the start; false where the page already has it on top. */
  wordmark?: boolean;
  className?: string;
}) {
  if (viewer.kind !== "anonymous") return null;

  return (
    <aside
      aria-label={`About ${SITE.name}`}
      className={cn(
        "flex w-full items-center gap-3 rounded-[var(--radius-panel)] border border-border bg-surface py-1.5 pr-1.5 pl-3",
        className,
      )}
    >
      {wordmark && (
        <Link
          href="/"
          aria-label={`${SITE.name} home`}
          className="flex min-h-11 shrink-0 items-center"
        >
          <Logo size={28} />
        </Link>
      )}
      <p className="min-w-0 flex-1 text-sm leading-snug font-semibold text-text-secondary">
        {JOIN_LINE_START} <span className="text-accent">{JOIN_LINE_END}</span>
      </p>
      <Link
        href={joinHref(path)}
        className={cn(buttonStyles("primary", "md"), "shrink-0 px-4")}
      >
        {JOIN_BUTTON}
      </Link>
    </aside>
  );
}
