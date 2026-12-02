import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { BadgeCheck, Heart } from "lucide-react";

import { TabPageShell } from "@/components/players/tab-page-shell";
import { SupportThread } from "@/components/support/support-thread";
import { getViewer } from "@/lib/auth/session";
import { accountIdentity } from "@/lib/players/account-identity";
import { playerThread } from "@/lib/support/support";
import { QUEUE_NAME, type SupportQueue } from "@/lib/support/support-copy";

export const metadata: Metadata = { robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

/** A player's own conversation with CardFlare Support or CardFlare Team. */
export default async function PlayerSupportPage({
  params,
}: {
  params: Promise<{ queue: string }>;
}) {
  const { queue } = await params;
  if (queue !== "support" && queue !== "suggestions") notFound();
  const account = await accountIdentity(await getViewer());
  if (!account) redirect(`/login?next=/support/${queue}`);
  const view = await playerThread(account.playerId, queue as SupportQueue);
  return (
    <TabPageShell title={QUEUE_NAME[queue as SupportQueue]}>
      <h1 className="flex items-center gap-2 text-xl font-bold text-text-primary">
        {/* Who you are talking to, by face, as Instagram's chat does. */}
        <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-accent/15 text-accent">
          <Heart className="size-4 fill-current" aria-hidden="true" />
        </span>
        {QUEUE_NAME[queue as SupportQueue]}
        <BadgeCheck className="size-5 text-accent" aria-label="Verified" />
      </h1>
      <SupportThread
        lines={view?.lines ?? []}
        mode={{ kind: "player", queue: queue as SupportQueue }}
      />
    </TabPageShell>
  );
}
