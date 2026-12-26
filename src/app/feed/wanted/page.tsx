import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { after } from "next/server";

import { Logo } from "@/components/brand/logo";
import { NearbyMatchesList } from "@/components/nearby/nearby-matches";
import { PlayerTabBar, TabBarSpacer } from "@/components/players/player-tab-bar";
import { BackLink } from "@/components/ui/back-link";
import { getViewer } from "@/lib/auth/session";
import { cardImagesEnabled } from "@/lib/cards/images";
import { markMatchesSeen, nearbyMatchesPage } from "@/lib/nearby/matches";
import { NEARBY_MATCHES, WANTED_PATH, WANTED_PRIVATE_LINE } from "@/lib/nearby/shared";
import { playerForUser } from "@/lib/players/accounts";
import { SITE } from "@/lib/site";

export const metadata: Metadata = {
  title: NEARBY_MATCHES,
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

/**
 * Nearby matches (2026-12-26): one ranked list of people near you who
 * match you, either or both ways, New then Earlier; the app's screen
 * (mobile/src/screens/wanted.tsx). Reached from the "Matches" row at
 * the top of Nearby, the daily digest push and its inbox row. Read live
 * on every visit. An old link's `show` (the two tabs' days) is
 * accepted and ignored: both directions are on the one list now.
 *
 * Opening it marks it seen, after the page is drawn, so what was New on
 * this visit still shows as New, and is Earlier on the next.
 */
export default async function NearbyMatchesPage() {
  const viewer = await getViewer();
  if (viewer.kind === "anonymous") redirect(`/login?next=${WANTED_PATH}`);

  const playerId =
    viewer.kind === "player"
      ? viewer.playerId
      : ((await playerForUser(viewer.user.id))?.id ?? null);

  const page = playerId ? await nearbyMatchesPage(playerId) : null;
  if (playerId) after(() => markMatchesSeen(playerId));

  return (
    <>
      <main
        id="main"
        className="flex min-h-dvh flex-col items-center gap-5 px-5 pt-6 pb-16 sm:gap-8 sm:pt-12"
      >
        <Link href="/feed" aria-label={`${SITE.name} feed`}>
          <Logo size={40} priority />
        </Link>

        <div className="flex w-full max-w-2xl flex-col gap-3">
          <span className="flex items-center gap-1">
            <BackLink href="/nearby" />
            <h1 className="text-xl font-bold text-text-primary">{NEARBY_MATCHES}</h1>
          </span>
          <NearbyMatchesList people={page?.people ?? []} images={cardImagesEnabled()} />
          <p className="mt-6 text-center text-xs text-text-muted">
            {WANTED_PRIVATE_LINE}
          </p>
        </div>

        <TabBarSpacer />
      </main>

      <PlayerTabBar />
    </>
  );
}
