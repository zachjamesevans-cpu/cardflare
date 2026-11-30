import Link from "next/link";

import { cn } from "@/lib/cn";
import { INBOX_TABS, type InboxTab } from "@/lib/support/support-copy";

/**
 * Inbox · Support · Suggestions, at the top of Messages, for an account
 * with support access (2026-11-29). Links, so the page stays a Server
 * Component: `?box=` is the tab. The app draws the same switcher.
 */
export function SupportTabs({
  current,
  unread,
}: {
  current: InboxTab;
  unread: { support: number; suggestions: number };
}) {
  return (
    <nav
      aria-label="Inboxes"
      className="flex gap-1 rounded-full border border-border bg-elevated p-1"
    >
      {INBOX_TABS.map((tab) => {
        const on = tab.id === current;
        const count = tab.id === "inbox" ? 0 : unread[tab.id];
        return (
          <Link
            key={tab.id}
            href={tab.id === "inbox" ? "/local" : `/local?box=${tab.id}`}
            aria-current={on ? "page" : undefined}
            className={cn(
              "flex flex-1 items-center justify-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-semibold",
              on
                ? "bg-accent text-accent-contrast"
                : "text-text-secondary hover:text-text-primary",
            )}
          >
            {tab.label}
            {count > 0 && (
              <span
                className={cn(
                  "rounded-full px-1.5 text-xs tabular-nums",
                  on ? "bg-accent-contrast/15" : "bg-accent text-accent-contrast",
                )}
              >
                {count}
              </span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}
