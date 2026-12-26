import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Bell } from "lucide-react";

import { Logo } from "@/components/brand/logo";
import { InboxList } from "@/components/inbox/inbox-list";
import { PlayerTabBar, TabBarSpacer } from "@/components/players/player-tab-bar";
import { BackLink } from "@/components/ui/back-link";
import { Button, ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { getViewer } from "@/lib/auth/session";
import {
  INBOX_EMPTY,
  INBOX_EMPTY_ACTION,
  INBOX_EMPTY_HINT,
} from "@/lib/copy/empty-copy";
import { markInboxReadAction } from "@/lib/notifications/inbox-actions";
import { listInbox, type InboxItem } from "@/lib/notifications/inbox";
import { playerForUser } from "@/lib/players/accounts";
import { SITE } from "@/lib/site";

export const metadata: Metadata = {
  title: "Notifications",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

/**
 * The notifications, opened from the bell at the Feed's top right.
 * It was the app's Inbox tab until round 16 gave that slot to
 * Messages; the page, its rows and its address are unchanged.
 *
 * The backbone has been recording these since Milestone 13 and email
 * has been delivering them, but the only way to read the inbox itself
 * was the app — so a player on a laptop never saw the offer that landed
 * while they were away. Same rows, same fifty, same order.
 *
 * No Messages row any more: Messages has its own tab. The founder:
 * "Remove the messages thing inside notifications it's not needed
 * anymore since it has its own button."
 */
export default async function InboxPage() {
  const viewer = await getViewer();

  const playerId =
    viewer.kind === "player"
      ? viewer.playerId
      : viewer.kind === "anonymous"
        ? null
        : ((await playerForUser(viewer.user.id))?.id ?? null);

  // An inbox belongs to an account. A guest has nowhere for one to live.
  if (viewer.kind === "anonymous") redirect("/login?next=/inbox");

  const items: InboxItem[] = playerId ? await listInbox(playerId) : [];
  const unread = items.filter((item) => !item.readAt).length;

  return (
    <>
      <main
        id="main"
        className="flex min-h-dvh flex-col items-center gap-5 px-5 pt-6 pb-16 sm:gap-8 sm:pt-12"
      >
        {/* A tab-bar page: the logo goes back to the Feed, not the
            marketing home. */}
        <Link href="/feed" aria-label={`${SITE.name} feed`}>
          <Logo size={40} priority />
        </Link>

        <div className="flex w-full max-w-2xl flex-col gap-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            {/* Opened from the Feed's bell now, not a tab, so it has a
                way back to where it was opened. */}
            <span className="flex items-center gap-1">
              <BackLink href="/feed" />
              <h1 className="text-xl font-bold text-text-primary">Notifications</h1>
            </span>
            {unread > 0 && (
              <form action={markInboxReadAction}>
                <Button type="submit" variant="ghost" size="sm">
                  Mark all read
                </Button>
              </form>
            )}
          </div>

          {!playerId ? (
            <Card className="flex flex-col gap-3">
              <p className="text-text-secondary">
                Notifications arrive with a player account. Yours is not set up yet.
              </p>
            </Card>
          ) : items.length === 0 ? (
            <Card className="flex flex-col items-center gap-3 py-12 text-center">
              <Bell className="size-6 text-text-muted" aria-hidden="true" />
              <p className="font-semibold text-text-primary">{INBOX_EMPTY}</p>
              <p className="max-w-sm text-text-secondary">{INBOX_EMPTY_HINT}</p>
              {/* Offers and comments answer a Flare, so the one door is
                  the composer. The app's Inbox says the same. */}
              <ButtonLink href="/flare" variant="secondary">
                {INBOX_EMPTY_ACTION}
              </ButtonLink>
            </Card>
          ) : (
            /* No panel and no lines between notices: the founder
               (2026-10-11), "doesn't have rounded blocks around each
               notification. not even lines separating them." The app's
               Inbox is the same. */
            <InboxList items={items} />
          )}
        </div>

        <TabBarSpacer />
      </main>

      <PlayerTabBar />
    </>
  );
}
