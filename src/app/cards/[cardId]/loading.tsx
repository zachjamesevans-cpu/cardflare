import Link from "next/link";

import { Logo } from "@/components/brand/logo";
import { CardLoading } from "@/components/cards/card-loading";
import { PlayerTabBar, TabBarSpacer } from "@/components/players/player-tab-bar";
import { BackLink } from "@/components/ui/back-link";
import { Card } from "@/components/ui/card";
import { SITE } from "@/lib/site";

/** A card's own page while it is being fetched: its chrome, and the card's shape. */
export default function Loading() {
  return (
    <>
      <main
        id="main"
        className="flex min-h-dvh flex-col items-center gap-5 px-4 pt-6 pb-16 sm:px-6 sm:pt-10"
      >
        <Link href="/feed" aria-label={`${SITE.name} Feed`}>
          <Logo size={36} priority />
        </Link>

        <div className="flex w-full max-w-2xl flex-col gap-4">
          <BackLink href="/feed" />
          <Card className="flex flex-col gap-4 p-4 sm:p-6">
            <CardLoading />
          </Card>
        </div>

        <TabBarSpacer />
      </main>

      <PlayerTabBar />
    </>
  );
}
