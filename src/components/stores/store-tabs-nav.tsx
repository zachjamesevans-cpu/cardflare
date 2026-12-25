"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  CalendarDays,
  Home,
  Gem,
  Megaphone,
  MessageCircle,
  MonitorPlay,
  PackageSearch,
  Settings,
  Users,
} from "lucide-react";

import { cn } from "@/lib/cn";
import { MESSAGES } from "@/lib/stores/store-inbox-copy";

/**
 * The console's tabs, drawn.
 *
 * The founder: "a lot of the things should be moved to tabs so it's
 * not just one big scrolling window. FlareCast for example should be a
 * tab at the top." Each place is a page of its own: what to do
 * tonight, the television, the events, the posts, the case, your
 * singles, the people who run the nights, and the settings a store
 * touches once. `?as=` rides every link so the area switcher's choice
 * survives a tab change.
 *
 * Which tabs appear is decided by the server half (`store-tabs.tsx`)
 * from the viewer's role; this component only draws the list it is
 * given. The lock on the owner-only pages is server-side too, in
 * `loadStoreConsole`, so a hidden tab is never the only thing keeping
 * an organizer out of billing.
 */
export type StoreTabId =
  | "overview"
  | "event-hub"
  | "events"
  | "posts"
  | "messages"
  | "case"
  | "singles"
  | "organizers"
  | "settings";

const TABS = {
  overview: { href: "/store", label: "Overview", icon: Home },
  "event-hub": { href: "/store/event-hub", label: "FlareCast", icon: MonitorPlay },
  events: { href: "/store/events", label: "Events", icon: CalendarDays },
  posts: { href: "/store/posts", label: "Posts", icon: Megaphone },
  messages: { href: "/store/messages", label: MESSAGES, icon: MessageCircle },
  case: { href: "/store/case", label: "Case", icon: Gem },
  singles: { href: "/store/singles", label: "Singles", icon: PackageSearch },
  organizers: { href: "/store/organizers", label: "Organizers", icon: Users },
  settings: { href: "/store/settings", label: "Settings", icon: Settings },
} as const;

export function StoreTabsNav({
  storeId,
  tabs,
  counts = {},
}: {
  storeId: string;
  tabs: StoreTabId[];
  /** A small number on a tab: unread messages, say. Zero draws nothing. */
  counts?: Partial<Record<StoreTabId, number>>;
}) {
  const pathname = usePathname();

  return (
    <nav aria-label="Store console" className="-mx-1 overflow-x-auto">
      <ul className="flex min-w-max items-center gap-1 px-1">
        {tabs.map((id) => {
          const tab = TABS[id];
          const active =
            tab.href === "/store"
              ? pathname === "/store"
              : pathname === tab.href || pathname.startsWith(`${tab.href}/`);
          return (
            <li key={tab.href}>
              <Link
                href={`${tab.href}?as=${storeId}`}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex items-center gap-2 rounded-[var(--radius-control)] border px-3.5 py-2 text-sm font-semibold transition-colors",
                  active
                    ? "border-accent/60 bg-accent/15 text-text-primary"
                    : "border-border bg-surface text-text-secondary hover:border-border-strong hover:text-text-primary",
                )}
              >
                <tab.icon className="size-4" aria-hidden="true" />
                {tab.label}
                {(counts[id] ?? 0) > 0 && (
                  <span className="rounded-full bg-accent px-1.5 text-xs font-bold text-accent-contrast tabular-nums">
                    {counts[id]}
                  </span>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
