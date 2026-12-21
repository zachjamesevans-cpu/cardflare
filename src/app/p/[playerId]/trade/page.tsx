import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";

import { TabPageShell } from "@/components/players/tab-page-shell";
import { TradeCompare } from "@/components/trades/trade-compare";
import { BackLink } from "@/components/ui/back-link";
import { getViewer } from "@/lib/auth/session";
import { accountIdentity } from "@/lib/players/account-identity";
import { profileName } from "@/lib/players/profile";
import { COMPARE_TITLE } from "@/lib/trades/trade-compare-copy";
import { tradeMatch } from "@/lib/trades/trade-match";

export const metadata: Metadata = {
  title: COMPARE_TITLE,
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

/**
 * "Trade with Maya" when there is a match: both sides, as the app's
 * Trade possibilities screen. Only for an account on somebody else's
 * profile; a block either way reads as a page that is not there.
 */
export default async function TradeComparePage({
  params,
}: {
  params: Promise<{ playerId: string }>;
}) {
  const { playerId } = await params;
  if (!z.guid().safeParse(playerId).success) notFound();
  const me = await accountIdentity(await getViewer());
  if (!me) redirect(`/login?next=${encodeURIComponent(`/p/${playerId}/trade`)}`);
  if (me.playerId === playerId) redirect("/profile");

  const [name, result] = await Promise.all([
    profileName(playerId),
    tradeMatch(me.playerId, playerId),
  ]);
  if (!name || (!result.ok && result.reason === "not-found")) notFound();

  return (
    <TabPageShell title={COMPARE_TITLE}>
      <div className="flex w-full max-w-2xl flex-col gap-4 px-2">
        <div className="-ml-3 flex items-center">
          <BackLink href={`/p/${playerId}`} />
          <p className="text-lg font-bold text-text-primary">{COMPARE_TITLE}</p>
        </div>
        <TradeCompare
          playerId={playerId}
          name={name}
          match={result.ok ? result.match : null}
        />
      </div>
    </TabPageShell>
  );
}
