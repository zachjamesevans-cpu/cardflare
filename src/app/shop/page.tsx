import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Flame } from "lucide-react";

import { AppShell } from "@/components/layout/app-shell";
import { PlayerTabBar, TabBarSpacer } from "@/components/players/player-tab-bar";
import { BoughtBanner, type Bought } from "@/components/shop/bought-banner";
import { ShopFloor } from "@/components/shop/shop-floor";
import type { ArtMap, Look, ShopOwner } from "@/components/shop/types";
import { BackLink } from "@/components/ui/back-link";
import { areasForUser } from "@/lib/auth/areas";
import { getViewer } from "@/lib/auth/session";
import { playerForUser } from "@/lib/players/accounts";
import { artFilesFor } from "@/lib/players/art-files";
import { resolveEquipped } from "@/lib/players/cosmetics";
import { getEquips } from "@/lib/players/equips";
import { checkMilestones } from "@/lib/players/milestones";
import { needsSetup, ownProfile } from "@/lib/players/profile";
import { shopFront, type ShopFront } from "@/lib/shop/shop";
import { SHOP_ENABLED } from "@/lib/shop/shop-enabled";
import {
  SHOP_KINDS,
  SHOP_TITLE,
  toSpendLabel,
  welcomeGiftLine,
  type ShopKind,
} from "@/lib/shop/shop-rules";

export const metadata: Metadata = {
  title: SHOP_TITLE,
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

/**
 * The shop (2026-12-03). The founder: "i think our shop should work
 * like discord for cosmetics... opening packs would be good too... a
 * full stop cosmetic overhaul including how cosmetics are applied."
 *
 * One page, no tabs (2026-12-03), the app's same page: the founder,
 * "remove 'packs' and 'locker' tab from here... i have another idea for
 * how ppl will get packs in the future and it's not through here, and
 * locker is effectively the same button as we have with the magic wand
 * on profile." A gift waiting, the drop, bundles, Find your style; an
 * old link to either tab just lands here. Wearing what
 * you own is Edit profile's job. Embers are never sold:
 * every cosmetic is bought with Embers earned trading OR outright with
 * money (Stripe checkout, back here at ?bought=1&item=… or &bundle=…).
 * The balance - a flame and a number, right of the title - is the
 * spendable balance, never the earned badge.
 *
 * Same guards the old store had: signed in, a player, setup done.
 */
export default async function ShopPage({
  searchParams,
}: {
  searchParams: Promise<{
    bought?: string;
    item?: string;
    bundle?: string;
    kind?: string;
  }>;
}) {
  if (!SHOP_ENABLED) redirect("/profile");
  const viewer = await getViewer();
  if (viewer.kind === "anonymous") redirect("/login?next=/shop");

  const playerId =
    viewer.kind === "player"
      ? viewer.playerId
      : ((await playerForUser(viewer.user.id))?.id ?? null);
  if (!playerId) redirect("/profile/settings");

  /* Milestones first: anything newly reached is paid before the
     balance is read, as the old store did. */
  await checkMilestones(playerId);
  const [setupOwed, profile] = await Promise.all([
    needsSetup(playerId),
    ownProfile(playerId),
  ]);
  if (setupOwed) redirect("/welcome");
  if (!profile) redirect("/profile/settings");

  const asked = await searchParams;
  const initialKind = (SHOP_KINDS as readonly string[]).includes(asked.kind ?? "")
    ? (asked.kind as ShopKind)
    : null;

  const [front, equips, worn, areas] = await Promise.all([
    shopFront(playerId),
    getEquips(playerId),
    resolveEquipped(profile.equipped),
    areasForUser(viewer.user.id, viewer.kind === "admin"),
  ]);

  /* The dropped-in files behind anything this page can draw. */
  const files = await artFilesFor([
    ...front.items.map((item) => item.slug),
    ...front.locker.map((item) => item.slug),
    ...Object.values(equips ?? {}),
  ]);
  const art: ArtMap = Object.fromEntries(files);
  const bought = asked.bought === "1" ? boughtFrom(front, asked) : null;
  const look: Look = { ...(equips ?? {}) };
  const owner: ShopOwner = {
    playerId: profile.playerId,
    displayName: profile.displayName,
    avatarUrl: profile.avatarUrl,
    frame: worn.avatarFrame,
    cardImage: profile.showcase[0]?.imageUrl ?? null,
  };

  return (
    <>
      <AppShell
        area="Profile"
        email={viewer.user.email ?? ""}
        areas={areas}
        currentArea={
          areas.some((area) => area.href === "/profile") ? "/profile" : undefined
        }
      >
        <div className="mx-auto flex w-full max-w-3xl flex-col gap-5 px-2 sm:px-0">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <BackLink href="/profile" />
              <h1 className="text-2xl font-extrabold text-text-primary">
                {SHOP_TITLE}
              </h1>
            </div>
            {/*
             * Deliberately NOT an EmberBadge: that one says "earned".
             * This is the balance, what there is to spend.
             */}
            <span
              role="img"
              aria-label={toSpendLabel(front.balance)}
              className="inline-flex shrink-0 items-center gap-1 text-base font-extrabold text-accent tabular-nums"
            >
              <Flame className="size-4" aria-hidden="true" />
              <span aria-hidden="true">{front.balance.toLocaleString("en-US")}</span>
            </span>
          </div>

          {bought && <BoughtBanner bought={bought} />}

          {/* The welcome gift, until the first Embers are spent
              (welcome-gift.ts). The app shows the same line. */}
          {front.welcome ? (
            <p className="flex items-center gap-2 rounded-xl border border-accent/25 bg-accent/10 px-3 py-2 text-sm font-semibold text-accent">
              <Flame className="size-4 shrink-0" aria-hidden="true" />
              {welcomeGiftLine(front.welcome)}
            </p>
          ) : null}

          <ShopFloor
            items={front.items}
            bundles={front.bundles}
            drop={front.drop}
            gifts={front.gifts}
            locker={front.locker}
            look={look}
            art={art}
            owner={owner}
            balance={front.balance}
            initialKind={initialKind}
          />

          <TabBarSpacer />
        </div>
      </AppShell>

      <PlayerTabBar />
    </>
  );
}

/**
 * What Stripe sent the buyer back for. Owned only once the webhook has
 * handed it over, which can be a few seconds behind the redirect.
 */
function boughtFrom(
  front: ShopFront,
  asked: { item?: string; bundle?: string },
): Bought | null {
  if (asked.item) {
    const owned = front.locker.find((entry) => entry.slug === asked.item);
    const item = owned ?? front.items.find((entry) => entry.slug === asked.item);
    if (!item) return null;
    return {
      type: "item",
      name: item.name,
      owned: Boolean(owned) || item.owned,
      kind: item.kind,
      slug: item.slug,
    };
  }
  if (asked.bundle) {
    const bundle = front.bundles.find((entry) => entry.slug === asked.bundle);
    if (!bundle) return null;
    return {
      type: "bundle",
      name: bundle.name,
      owned: bundle.owned,
      slug: bundle.slug,
    };
  }
  return null;
}
