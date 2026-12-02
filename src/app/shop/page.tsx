import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { CheckCircle2, Flame } from "lucide-react";

import { AppShell } from "@/components/layout/app-shell";
import { PackShop } from "@/components/packs/pack-shop";
import { PlayerTabBar, TabBarSpacer } from "@/components/players/player-tab-bar";
import { EmbersShop } from "@/components/shop/embers-shop";
import { Locker } from "@/components/shop/locker";
import { ShopFloor } from "@/components/shop/shop-floor";
import type { ArtMap, Look, ShopOwner } from "@/components/shop/types";
import { BackLink } from "@/components/ui/back-link";
import { Card } from "@/components/ui/card";
import { areasForUser } from "@/lib/auth/areas";
import { getViewer } from "@/lib/auth/session";
import { cn } from "@/lib/cn";
import { oddsByRarity, oddsPerItem } from "@/lib/packs";
import { shopSeries } from "@/lib/packs/catalog";
import { packItemLabels } from "@/lib/packs/labels";
import { listSealedPacks } from "@/lib/packs/repository";
import { playerForUser } from "@/lib/players/accounts";
import { artFilesFor } from "@/lib/players/art-files";
import { resolveEquipped, wardrobeFor } from "@/lib/players/cosmetics";
import { getEquips } from "@/lib/players/equips";
import { checkMilestones } from "@/lib/players/milestones";
import { needsSetup, ownProfile } from "@/lib/players/profile";
import { shopFront } from "@/lib/shop/shop";
import { tierAllows } from "@/lib/tiers";
import { SHOP_ENABLED } from "@/lib/shop/shop-enabled";
import {
  BOUGHT_EMBERS_NOTE,
  EMBERS_INTRO,
  emberPackById,
  embersAddedLine,
  PACKS_INTRO,
  SHOP_KINDS,
  SHOP_TABS,
  SHOP_TITLE,
  TO_SPEND,
  type ShopKind,
} from "@/lib/shop/shop-rules";

export const metadata: Metadata = {
  title: SHOP_TITLE,
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

type TabKey = "shop" | "packs" | "locker" | "embers";
const TAB_KEYS: Record<(typeof SHOP_TABS)[number], TabKey> = {
  Shop: "shop",
  Packs: "packs",
  Locker: "locker",
  Embers: "embers",
};

/**
 * The shop (2026-12-03). The founder: "i think our shop should work
 * like discord for cosmetics... opening packs would be good too... a
 * full stop cosmetic overhaul including how cosmetics are applied."
 *
 * Four tabs, the app's same four in the same order (shop-rules.ts
 * SHOP_TABS): the Shop floor (drop, bundles, Find your style), Packs,
 * the Locker where what you own is worn, and Embers for money. The
 * balance pill is the spendable balance, never the earned badge.
 *
 * Same guards the old store had: signed in, a player, setup done.
 */
export default async function ShopPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; bought?: string; kind?: string }>;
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
  const tab: TabKey = (Object.values(TAB_KEYS) as string[]).includes(asked.tab ?? "")
    ? (asked.tab as TabKey)
    : "shop";
  const initialKind = (SHOP_KINDS as readonly string[]).includes(asked.kind ?? "")
    ? (asked.kind as ShopKind)
    : null;
  const bought = asked.bought ? emberPackById(asked.bought) : null;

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
            <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-border bg-elevated px-3 py-1 text-sm font-semibold text-accent tabular-nums">
              <Flame className="size-4" aria-hidden="true" />
              {front.balance.toLocaleString("en-US")}
              <span className="font-medium text-text-muted">{TO_SPEND}</span>
            </span>
          </div>

          <nav
            aria-label={SHOP_TITLE}
            className="flex rounded-full border border-border bg-elevated p-[3px]"
          >
            {SHOP_TABS.map((label) => {
              const key = TAB_KEYS[label];
              return (
                <Link
                  key={key}
                  href={key === "shop" ? "/shop" : `/shop?tab=${key}`}
                  aria-current={key === tab ? "page" : undefined}
                  className={cn(
                    "flex-1 rounded-full py-2 text-center text-sm font-bold transition-colors",
                    key === tab
                      ? "bg-accent text-accent-contrast"
                      : "text-text-secondary hover:text-text-primary",
                  )}
                >
                  {label}
                </Link>
              );
            })}
          </nav>

          {tab === "shop" && (
            <ShopFloor
              items={front.items}
              bundles={front.bundles}
              drop={front.drop}
              gifts={front.gifts}
              locker={front.locker}
              look={look}
              art={art}
              owner={owner}
              initialKind={initialKind}
            />
          )}

          {tab === "packs" && (
            <PacksTab
              playerId={playerId}
              earned={profile.embersEarned}
              balance={profile.embersBalance}
              equipped={profile.equipped}
              canWear={tierAllows(profile.tier, "cosmetics")}
            />
          )}

          {tab === "locker" && (
            <Locker
              locker={front.locker}
              bundles={front.bundles}
              look={look}
              art={art}
              owner={owner}
            />
          )}

          {tab === "embers" && (
            <div className="flex flex-col gap-4">
              {bought && (
                <p
                  role="status"
                  className="flex items-center gap-2 rounded-[var(--radius-control)] border border-success/40 bg-success/10 px-3 py-2 text-sm font-semibold text-success"
                >
                  <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />
                  {embersAddedLine(bought.embers + bought.bonus)}
                </p>
              )}
              <p className="text-sm text-text-secondary">{EMBERS_INTRO}</p>
              <EmbersShop packs={front.emberPacks} />
              <p className="text-xs text-text-muted">{BOUGHT_EMBERS_NOTE}</p>
            </div>
          )}

          <TabBarSpacer />
        </div>
      </AppShell>

      <PlayerTabBar />
    </>
  );
}

/** The Packs tab: every series on sale, bought and opened in place. */
async function PacksTab({
  playerId,
  earned,
  balance,
  equipped,
  canWear,
}: {
  playerId: string;
  earned: number;
  balance: number;
  equipped: Parameters<typeof wardrobeFor>[2];
  /* Cosmetics, packs included, are for everyone while the shop is
     open (tiers/index.ts); the tier still answers. */
  canWear: boolean;
}) {
  const [sealed, onSale, wardrobe] = await Promise.all([
    listSealedPacks(playerId),
    shopSeries(),
    wardrobeFor(playerId, { earned, balance }, equipped),
  ]);
  /* The odds table mixes kinds: names that collide get their kind back. */
  const labels = packItemLabels([
    ...wardrobe.avatarFrames.map((item) => ({ ...item, kind: "frame" })),
    ...wardrobe.cardFrames.map((item) => ({ ...item, kind: "frame" })),
    ...wardrobe.holos.map((item) => ({ ...item, kind: "holo" })),
    ...wardrobe.effects.map((item) => ({ ...item, kind: "effect" })),
  ]);

  return (
    <Card className="flex flex-col gap-5 p-4 sm:p-6">
      <p className="text-sm text-text-secondary">{PACKS_INTRO}</p>
      {onSale.map((series) => (
        <PackShop
          key={series.id}
          pro={canWear}
          series={{
            id: series.id,
            name: series.name,
            setNumber: series.setNumber,
            priceEmbers: series.priceEmbers,
            slots: series.slots,
            odds: oddsByRarity(series),
            oddsDetail: oddsPerItem(series),
          }}
          sealed={sealed}
          names={{ ...series.names, ...labels }}
        />
      ))}
    </Card>
  );
}
