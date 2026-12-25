import type { Metadata } from "next";
import Link from "next/link";

import { LocalScreen } from "@/components/local/local-screen";
import { MyStoreRows } from "@/components/stores/store-conversation-rows";
import { MySupportRows, QueueRows } from "@/components/support/support-rows";
import { SupportTabs } from "@/components/support/support-tabs";
import {
  hasSupportAccess,
  myConversations,
  staffQueue,
  supportUnread,
} from "@/lib/support/support";
import { RESOLVED, type InboxTab } from "@/lib/support/support-copy";
import { PlayerTabBar, TabBarSpacer } from "@/components/players/player-tab-bar";
import { Card } from "@/components/ui/card";
import { buttonStyles } from "@/components/ui/button";
import { getViewer } from "@/lib/auth/session";
import { cardImagesEnabled } from "@/lib/cards/images";
import { LOCAL_ENABLED } from "@/lib/local/enabled";
import { localFeed } from "@/lib/local/feed";
import { listThreads } from "@/lib/local/threads";
import { myStoreConversations } from "@/lib/stores/inbox";
import { playerForUser } from "@/lib/players/accounts";
import { postalCodeForPlayer } from "@/lib/players/location";
import { viewerGames } from "@/lib/players/viewer-games";

export const metadata: Metadata = {
  title: LOCAL_ENABLED ? "Local" : "Messages",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

/**
 * Local — the tab that took Room's place in the bar.
 *
 * The founder's reframe: the Room tab was a screen for four nights a
 * month, and the live room now rides the Feed as a banner instead.
 * This slot goes to the other twenty-six days: every Flare posted at a
 * store near you, and the conversations they start. The room itself is
 * one link away for anybody standing in a shop.
 *
 * The website's origin is the profile ZIP — a browser permission
 * prompt is worse than five typed digits on every axis that matters —
 * and the app's is the device, per request. Same feed either way.
 */
export default async function LocalPage({
  searchParams,
}: {
  searchParams: Promise<{ thread?: string; box?: string; status?: string }>;
}) {
  const viewer = await getViewer();
  const playerId =
    viewer.kind === "player"
      ? viewer.playerId
      : viewer.kind === "anonymous"
        ? null
        : ((await playerForUser(viewer.user.id))?.id ?? null);

  if (!playerId) {
    return (
      <Shell>
        <Card className="flex flex-col gap-3">
          <h2 className="font-semibold text-text-primary">
            {LOCAL_ENABLED ? "Flares near you" : "Messages"}
          </h2>
          <p className="text-sm text-text-secondary">
            {LOCAL_ENABLED
              ? "Local shows every Flare posted near you, and lets you message the poster when you have the card. It needs an account, so the conversation is with a real name."
              : "Your conversations about cards live here. They need an account, so every conversation is with a real name."}
          </p>
          <Link href="/signup" className={buttonStyles("primary", "sm")}>
            Create an account
          </Link>
        </Card>
      </Shell>
    );
  }

  /* With Local off this page is the Messages page: the conversations
     people already had, and nothing near-you at all. */
  const params = await searchParams;
  const [feed, threads, postalCode, games, access, mine, unread, stores] =
    await Promise.all([
      LOCAL_ENABLED ? localFeed(playerId, null) : null,
      listThreads(playerId),
      postalCodeForPlayer(playerId),
      viewerGames(),
      /* Inbox · Support · Suggestions (2026-11-29), for support access. */
      hasSupportAccess(playerId),
      myConversations(playerId),
      supportUnread(playerId),
      /* Your conversations with stores (the store inbox, 2026-12-25). */
      myStoreConversations(playerId),
    ]);
  const box: InboxTab =
    access && (params.box === "support" || params.box === "suggestions")
      ? params.box
      : "inbox";
  const resolvedView = params.status === "resolved";
  const queueRows =
    box === "inbox"
      ? null
      : await staffQueue(playerId, box, resolvedView ? "resolved" : "open");

  return (
    <Shell>
      <div className="flex items-baseline justify-between gap-3">
        <h1 className="flex-1 text-2xl font-bold tracking-tight text-text-primary">
          {LOCAL_ENABLED ? "Local" : "Messages"}
        </h1>
        {/* The room's door, for somebody standing in a shop right now.
            Only while Room has no tab of its own. */}
        {LOCAL_ENABLED && (
          <Link
            href="/room"
            className="text-sm font-semibold text-accent hover:text-accent-hover"
          >
            In a shop? Open the Room
          </Link>
        )}
      </div>

      {access && (
        <SupportTabs
          current={box}
          unread={{ support: unread.support, suggestions: unread.suggestions }}
        />
      )}

      {box === "inbox" ? (
        <>
          {/* Your own conversations with cardflare, above the rest. */}
          <MySupportRows rows={mine} />
          <MyStoreRows rows={stores} />
          <LocalScreen
            feed={feed}
            threads={threads}
            postalCode={postalCode}
            initialThreadId={params.thread ?? null}
            imagesEnabled={cardImagesEnabled()}
            playerGames={games}
          />
        </>
      ) : (
        <div className="flex flex-col gap-3">
          <div className="flex gap-3 text-sm">
            <Link
              href={`/local?box=${box}`}
              className={
                resolvedView ? "text-text-secondary" : "font-semibold text-text-primary"
              }
            >
              Open
            </Link>
            <Link
              href={`/local?box=${box}&status=resolved`}
              className={
                resolvedView ? "font-semibold text-text-primary" : "text-text-secondary"
              }
            >
              {RESOLVED}
            </Link>
          </div>
          <QueueRows
            rows={queueRows ?? []}
            empty={resolvedView ? "Nothing resolved yet." : "All caught up."}
          />
        </div>
      )}
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <>
      <main
        id="main"
        className="flex min-h-dvh flex-col items-center gap-4 px-4 pt-6 pb-16"
      >
        <div className="flex w-full max-w-2xl flex-col gap-6">
          {/* No way back to the Inbox any more: Messages is a tab of
              its own (round 16), so the bar is the way out. */}
          {children}
        </div>
        <TabBarSpacer />
      </main>
      <PlayerTabBar />
    </>
  );
}
