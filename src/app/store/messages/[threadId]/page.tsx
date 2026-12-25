import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft } from "lucide-react";

import { AppShell } from "@/components/layout/app-shell";
import { PlayerAvatar } from "@/components/players/player-avatar";
import { StoreChat } from "@/components/stores/store-chat";
import { StoreTabs } from "@/components/stores/store-tabs";
import { Card } from "@/components/ui/card";
import { consoleHref, loadStoreConsole } from "@/lib/stores/console";
import { storeInboxThread } from "@/lib/stores/inbox";
import { storeReplyAction } from "@/lib/stores/inbox-actions";
import { MESSAGES, REPLYING_AS, replyPlaceholder } from "@/lib/stores/store-inbox-copy";

export const metadata: Metadata = {
  title: MESSAGES,
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

/**
 * One conversation in the store's inbox (2026-12-25): the player's
 * lines on the left, the store's on the right, and the box to answer.
 * The player sees the answer from the store, never from the person.
 * Opening it marks the player's lines read.
 */
export default async function StoreMessageThreadPage({
  params,
  searchParams,
}: {
  params: Promise<{ threadId: string }>;
  searchParams: Promise<{ as?: string }>;
}) {
  const [{ threadId }, { as }] = await Promise.all([params, searchParams]);
  const { viewer, store, areas, currentArea } = await loadStoreConsole(
    as,
    `/store/messages/${threadId}`,
  );
  if (!store || store.kind === "vendor") return null;

  const thread = /^[0-9a-f-]{36}$/i.test(threadId)
    ? await storeInboxThread(viewer.user.id, store.id, threadId)
    : null;
  if (!thread) notFound();

  return (
    <AppShell
      area="Store"
      email={viewer.user.email ?? ""}
      title={thread.player.displayName}
      areas={areas}
      currentArea={currentArea}
    >
      <StoreTabs storeId={store.id} />

      <Card className="flex flex-col gap-4">
        <Link
          href={consoleHref("/store/messages", store.id)}
          className="flex items-center gap-2 self-start rounded-[var(--radius-control)] hover:text-accent"
        >
          <ChevronLeft className="size-5 text-text-muted" aria-hidden="true" />
          <PlayerAvatar
            displayName={thread.player.displayName}
            seed={thread.player.playerId}
            avatarUrl={thread.player.avatarUrl}
            size="sm"
          />
          <span className="font-semibold text-text-primary">
            {thread.player.displayName}
          </span>
        </Link>

        <StoreChat
          lines={thread.lines}
          side="store"
          send={storeReplyAction.bind(null, store.id, thread.threadId)}
          placeholder={replyPlaceholder(thread.player.displayName)}
          otherFace={
            <PlayerAvatar
              displayName={thread.player.displayName}
              seed={thread.player.playerId}
              avatarUrl={thread.player.avatarUrl}
              size="sm"
            />
          }
          footnote={REPLYING_AS(store.name)}
        />
      </Card>
    </AppShell>
  );
}
