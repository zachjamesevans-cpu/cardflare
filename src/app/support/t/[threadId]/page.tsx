import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";

import { PlayerAvatar } from "@/components/players/player-avatar";
import { TabPageShell } from "@/components/players/tab-page-shell";
import { SupportThread } from "@/components/support/support-thread";
import { getViewer } from "@/lib/auth/session";
import { accountIdentity } from "@/lib/players/account-identity";
import { staffThread } from "@/lib/support/support";
import { QUEUE_NAME } from "@/lib/support/support-copy";

export const metadata: Metadata = { robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

/** One conversation in the Support or Suggestions inbox, for staff. */
export default async function StaffSupportPage({
  params,
}: {
  params: Promise<{ threadId: string }>;
}) {
  const { threadId } = await params;
  const account = await accountIdentity(await getViewer());
  if (!account) redirect(`/login?next=/support/t/${threadId}`);
  const view = await staffThread(account.playerId, threadId);
  if (!view || !view.player) notFound();
  const queue = view.conversation.queue;
  return (
    <TabPageShell title={view.player.displayName}>
      <Link
        href={`/local?box=${queue}`}
        className="inline-flex w-fit items-center gap-1.5 text-sm text-text-secondary hover:text-text-primary"
      >
        <ArrowLeft className="size-4" aria-hidden="true" />
        {queue === "suggestions" ? "Suggestions" : "Support"}
      </Link>
      <div className="flex items-center gap-3">
        <PlayerAvatar
          displayName={view.player.displayName}
          seed={view.player.playerId}
          avatarUrl={view.player.avatarUrl}
          size="md"
        />
        <div className="flex flex-col">
          <Link
            href={`/p/${view.player.playerId}`}
            className="font-semibold text-text-primary hover:underline"
          >
            {view.player.displayName}
          </Link>
          <span className="text-xs text-text-muted">
            Replies go as {QUEUE_NAME[queue]}
          </span>
        </div>
      </div>
      <SupportThread
        lines={view.lines}
        mode={{
          kind: "staff",
          threadId: view.conversation.threadId,
          resolved: view.conversation.status === "resolved",
        }}
      />
    </TabPageShell>
  );
}
