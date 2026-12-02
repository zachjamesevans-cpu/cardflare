import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";

import { TabPageShell } from "@/components/players/tab-page-shell";
import { TradeOfferEditor } from "@/components/trades/trade-offer-editor";
import { getViewer } from "@/lib/auth/session";
import { accountIdentity } from "@/lib/players/account-identity";
import { readOffer } from "@/lib/trades/trade-offers";

export const metadata: Metadata = {
  title: "Trade offer",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

/**
 * One two-way trade offer, both sides' binders open (2026-12-02): pick
 * what you want and what you give, then send it back, accept or decline.
 * The app's TradeOffer screen.
 */
export default async function TradeOfferPage({
  params,
}: {
  params: Promise<{ offerId: string }>;
}) {
  const { offerId } = await params;
  const id = z.guid().safeParse(offerId);
  if (!id.success) notFound();
  const account = await accountIdentity(await getViewer());
  if (!account) redirect(`/login?next=${encodeURIComponent(`/offers/${offerId}`)}`);
  const offer = await readOffer(id.data, account.playerId);
  if (!offer) notFound();
  return (
    <TabPageShell title={`Trade with ${offer.them.displayName}`}>
      <h1 className="text-2xl font-bold tracking-tight text-text-primary">
        Trade with {offer.them.displayName}
      </h1>
      <TradeOfferEditor offer={offer} />
    </TabPageShell>
  );
}
