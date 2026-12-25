import type { Metadata } from "next";
import Link from "next/link";
import { MessageCircle } from "lucide-react";

import { AppShell } from "@/components/layout/app-shell";
import { PlayerAvatar } from "@/components/players/player-avatar";
import { StoreTabs } from "@/components/stores/store-tabs";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/cn";
import { ago } from "@/lib/notifications/inbox-row";
import { consoleHref, loadStoreConsole } from "@/lib/stores/console";
import { storeInbox } from "@/lib/stores/inbox";
import { INBOX_EMPTY, INBOX_EMPTY_HINT, MESSAGES } from "@/lib/stores/store-inbox-copy";

export const metadata: Metadata = {
  title: MESSAGES,
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

/**
 * The Messages tab (the store inbox, 2026-12-25): every player who has
 * messaged the store from its page, newest first, with their face, the
 * last line, when, and how many of their lines nobody here has read.
 *
 * Owners and organizers both, and on every tier: whoever is behind the
 * counter answers, always as the store.
 */
export default async function StoreMessagesPage({
  searchParams,
}: {
  searchParams: Promise<{ as?: string }>;
}) {
  const { as } = await searchParams;
  const { viewer, store, areas, currentArea } = await loadStoreConsole(
    as,
    "/store/messages",
  );
  if (!store || store.kind === "vendor") return null;

  const rows = (await storeInbox(viewer.user.id, store.id)) ?? [];

  return (
    <AppShell
      area="Store"
      email={viewer.user.email ?? ""}
      title={MESSAGES}
      description={`Players who messaged ${store.name} from its page. They see every answer as ${store.name}.`}
      areas={areas}
      currentArea={currentArea}
    >
      <StoreTabs storeId={store.id} />

      {rows.length === 0 ? (
        <Card className="flex flex-col items-center gap-2 py-10 text-center">
          <MessageCircle className="size-8 text-text-muted" aria-hidden="true" />
          <p className="font-semibold text-text-primary">{INBOX_EMPTY}</p>
          <p className="max-w-sm text-sm text-text-secondary">{INBOX_EMPTY_HINT}</p>
        </Card>
      ) : (
        <Card className="flex flex-col divide-y divide-border p-0">
          {rows.map((row) => (
            <Link
              key={row.threadId}
              href={consoleHref(`/store/messages/${row.threadId}`, store.id)}
              className="flex items-center gap-3 p-3 hover:bg-elevated"
            >
              <PlayerAvatar
                displayName={row.player.displayName}
                seed={row.player.playerId}
                avatarUrl={row.player.avatarUrl}
                size="sm"
              />
              <span className="flex min-w-0 flex-1 flex-col">
                <span
                  className={cn(
                    "truncate text-text-primary",
                    row.unread > 0 ? "font-bold" : "font-semibold",
                  )}
                >
                  {row.player.displayName}
                </span>
                <span className="truncate text-sm text-text-secondary">
                  {row.lastBody ?? ""}
                </span>
              </span>
              <span className="flex shrink-0 flex-col items-end gap-1">
                <span className="text-xs text-text-muted tabular-nums">
                  {ago(row.lastMessageAt)}
                </span>
                {row.unread > 0 && (
                  <span className="rounded-full bg-accent px-2 text-xs font-bold text-accent-contrast tabular-nums">
                    {row.unread}
                  </span>
                )}
              </span>
            </Link>
          ))}
        </Card>
      )}
    </AppShell>
  );
}
