import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { TabPageShell } from "@/components/players/tab-page-shell";
import { RedeemHandshake } from "@/components/trades/redeem-handshake";
import { getViewer } from "@/lib/auth/session";
import { isHandshakeToken } from "@/lib/trades/handshake-link";

export const metadata: Metadata = {
  title: "Confirm trade",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

/**
 * Where a trade's handshake code lands when a phone's own camera reads
 * it rather than cardflare's scanner: cardflare.gg/t/TOKEN. Signed in,
 * the trade is confirmed in person here (by the page, after it loads,
 * so a link preview fetching the address confirms nothing). Signed out,
 * sign in and come straight back; the code lives a minute, so a slow
 * sign-in asks them to scan the fresh one.
 */
export default async function HandshakePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const [{ token }, viewer] = await Promise.all([params, getViewer()]);
  if (viewer.kind === "anonymous") {
    redirect(`/login?next=${encodeURIComponent(`/t/${token}`)}`);
  }
  return (
    <TabPageShell title="Confirm trade">
      <RedeemHandshake token={isHandshakeToken(token) ? token : null} />
    </TabPageShell>
  );
}
