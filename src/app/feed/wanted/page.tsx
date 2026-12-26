import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { Logo } from "@/components/brand/logo";
import { NearYou } from "@/components/nearby/near-you";
import { PlayerTabBar, TabBarSpacer } from "@/components/players/player-tab-bar";
import { BackLink } from "@/components/ui/back-link";
import { getViewer } from "@/lib/auth/session";
import { haveNearYou } from "@/lib/nearby/have-near-you";
import { WANTED_PAGE, wantedNearYou } from "@/lib/nearby/matching";
import { NEAR_YOU_TITLE, WANTED_PATH, type NearYouTab } from "@/lib/nearby/shared";
import { cardImagesEnabled } from "@/lib/cards/images";
import { playerForUser } from "@/lib/players/accounts";
import { SITE } from "@/lib/site";

export const metadata: Metadata = {
  title: NEAR_YOU_TITLE,
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

/**
 * "Near you" (2026-12-26, the redesign): one list of people, two tabs,
 * the app's screen (mobile/src/screens/wanted.tsx). "Have your wants":
 * people near you whose public trade binders or Flares hold cards you
 * want. "Want your cards": people near you hunting cards from your
 * binder, one row per person. Read live on every visit. `show` picks the
 * tab (the daily digest's tap says which); `page` shows that many pages
 * of the wanted side at once.
 */
export default async function WantedNearYouPage({
  searchParams,
}: {
  searchParams: Promise<{ card?: string; page?: string; show?: string }>;
}) {
  const viewer = await getViewer();
  if (viewer.kind === "anonymous") redirect(`/login?next=${WANTED_PATH}`);

  const playerId =
    viewer.kind === "player"
      ? viewer.playerId
      : ((await playerForUser(viewer.user.id))?.id ?? null);

  const params = await searchParams;
  const pages = Math.min(20, Math.max(1, Math.floor(Number(params.page)) || 1));
  const [wanted, have] = playerId
    ? await Promise.all([
        wantedNearYou(playerId, "most", 0, WANTED_PAGE * pages),
        haveNearYou(playerId),
      ])
    : [null, []];
  /* The daily digest's tap lands on the tab it was about. */
  const tab: NearYouTab = params.show === "have" ? "have" : "want";

  return (
    <>
      <main
        id="main"
        className="flex min-h-dvh flex-col items-center gap-5 px-5 pt-6 pb-16 sm:gap-8 sm:pt-12"
      >
        <Link href="/feed" aria-label={`${SITE.name} feed`}>
          <Logo size={40} priority />
        </Link>

        <div className="flex w-full max-w-2xl flex-col gap-2">
          <span className="flex items-center gap-1">
            <BackLink href="/feed" />
            <h1 className="text-xl font-bold text-text-primary">{NEAR_YOU_TITLE}</h1>
          </span>
          <NearYou
            tab={tab}
            have={have}
            groups={wanted?.groups ?? []}
            moreHref={
              wanted && wanted.nextOffset !== null
                ? `${WANTED_PATH}?show=want&page=${pages + 1}`
                : null
            }
            images={cardImagesEnabled()}
          />
        </div>

        <TabBarSpacer />
      </main>

      <PlayerTabBar />
    </>
  );
}
