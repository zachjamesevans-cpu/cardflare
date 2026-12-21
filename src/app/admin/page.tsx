import type { Metadata } from "next";
import Link from "next/link";
import {
  BarChart3,
  CalendarDays,
  FileUp,
  Flame,
  Megaphone,
  Package,
  Radio,
  ScanLine,
  Store as StoreIcon,
  Tent,
  UserRound,
  Users,
} from "lucide-react";

import { CatalogHealth } from "@/components/admin/catalog-health";
import { FailuresBox } from "@/components/admin/failures-box";
import { listAnnouncements } from "@/lib/announcements/repository";
import { listImportedSets } from "@/lib/cards/imported-sets";
import { activityReport } from "@/lib/admin/activity";
import { rangeFor } from "@/lib/admin/activity-range";
import { catalogForConsole } from "@/lib/admin/catalog";
import { recentFailures } from "@/lib/admin/failures";
import { AreaLink, StatTile } from "@/components/admin/glance";
import { ConfigStatus } from "@/components/admin/config-status";
import { CatalogueImportForm } from "@/components/admin/catalogue-import-form";
import { SyncCatalogForm } from "@/components/admin/sync-catalog-form";
import { Card } from "@/components/ui/card";
import { requireAdmin } from "@/lib/auth/session";
import { pagesScannedLately } from "@/lib/cards/scan-bench";
import { catalogBySet, failuresForRun } from "@/lib/cards/health";
import { ScrydexProvider } from "@/lib/cards/providers/scrydex/adapter";
import { scrydexUsage } from "@/lib/cards/scrydex-usage";
import { spentToday, type SpendKind } from "@/lib/cards/scrydex-spend";
import type { ScrydexUsage } from "@/lib/cards/scrydex-usage-shape";
import { countCards, countPrintingImages } from "@/lib/cards/search";
import { latestSyncRun } from "@/lib/cards/sync";
import { countParticipants } from "@/lib/events/participants";
import { listAllEvents } from "@/lib/events/repository";
import { listLiveRooms, sweepStaleRooms } from "@/lib/events/rooms";
import { countOpenFlares } from "@/lib/lists/repository";
import { countPlayers } from "@/lib/players/accounts";
import { listClaimableShows, listShows } from "@/lib/shows/repository";
import { listStores } from "@/lib/stores/repository";

export const metadata: Metadata = {
  title: "Admin",
  robots: { index: false, follow: false },
};

/**
 * Admin data must never be cached or prerendered — it is per-request and
 * privileged. `requireAdmin` reads cookies, which already forces dynamic
 * rendering, but saying so here makes the intent explicit.
 */
export const dynamic = "force-dynamic";

/**
 * Server Actions invoked from this page inherit its time limit, and the
 * catalog sync is the one that needs more than a default. 60 seconds is the
 * ceiling every Vercel plan allows, so this cannot fail a deploy; a full
 * catalog pull may still outlive it, which is why an abandoned run is
 * recoverable and re-running is idempotent.
 */
export const maxDuration = 60;

/**
 * Every source on this page answers inside a deadline or gets left out.
 *
 * The dashboard assembles seventeen independent numbers, and it used to
 * await them with no limit — so the day ONE of them stalled, the whole
 * console 504'd at Vercel's 60-second ceiling with nothing in the log
 * but "task timed out" (2026-08-25, the founder, locked out of his own
 * console). A page whose entire job is glanceable numbers must never be
 * taken down by one number: a source that misses the deadline renders
 * as its empty shape, and the log names it — "Dashboard source timed
 * out: X" — which is precisely the diagnosis the 504 never gave.
 */
const SOURCE_DEADLINE_MS = 8_000;

async function within<T>(label: string, fallback: T, work: Promise<T>): Promise<T> {
  let bell: ReturnType<typeof setTimeout> | undefined;

  const deadline = new Promise<T>((resolve) => {
    bell = setTimeout(() => {
      console.error(`Dashboard source timed out: ${label}`);
      resolve(fallback);
    }, SOURCE_DEADLINE_MS);
  });

  try {
    /* A loser keeps running after the race; in a serverless invocation
       it dies with the response, which is the behaviour we want. */
    return await Promise.race([work, deadline]);
  } catch (error) {
    console.error(`Dashboard source failed: ${label}`, error);
    return fallback;
  } finally {
    clearTimeout(bell);
  }
}

/**
 * The console's front page: tonight's numbers, then doors into the lists.
 *
 * Deliberately short. The old page stacked every store, every event and
 * every show on one scroll, and the thing an admin actually opens it for —
 * "is anything happening right now?" — was nowhere. The lists live one
 * click away at /admin/stores, /admin/events and /admin/shows.
 */
export default async function AdminPage() {
  await requireAdmin();

  // Rooms close lazily; the console render is one of the moments that
  // does it, so the numbers below describe now rather than the last
  // scan. Deadlined like everything else: the sweep is idempotent, so
  // one it misses today closes on the next render instead.
  await within("sweepStaleRooms", undefined, sweepStaleRooms());

  const [
    stores,
    events,
    shows,
    runningShows,
    liveRooms,
    cardCount,
    lastRun,
    printingImages,
    guestsThisMonth,
  ] = await Promise.all([
    within("listStores", [], listStores()),
    within("listAllEvents", [], listAllEvents()),
    within("listShows", [], listShows()),
    within("listClaimableShows", [], listClaimableShows()),
    within("listLiveRooms", [], listLiveRooms()),
    within("countCards", 0, countCards()),
    within("latestSyncRun", null, latestSyncRun()),
    within("countPrintingImages", { total: 0, withImage: 0 }, countPrintingImages()),
    within(
      "guestsThisMonth",
      0,
      activityReport(rangeFor({ period: "30d" })).then((report) => report.guestsActive),
    ),
  ]);

  /*
   * The list applies the walk-in switch (the summary is read-only and does
   * not know it), so a room at a store that turned walk-ins off does not
   * count as live here either.
   */
  const walkInEnabled = new Map(stores.map((s) => [s.id, s.walk_in_enabled]));
  const live = liveRooms.filter(
    (room) => room.kind !== "walk_in" || walkInEnabled.get(room.storeId),
  );

  const [flareCounts, presence] = await Promise.all([
    within("countOpenFlares", new Map(), countOpenFlares(live.map((r) => r.eventId))),
    within(
      "countParticipants",
      new Map(),
      countParticipants(live.map((r) => r.eventId)),
    ),
  ]);

  const flaresOut = [...flareCounts.values()].reduce((sum, n) => sum + n, 0);
  const hereNow = live.reduce(
    (sum, room) => sum + (presence.get(room.eventId)?.present ?? 0),
    0,
  );

  /* One batch, not a chain: these used to run one after another,
     which multiplied any slowness by the count. */
  const [playerCount, catalogue, imported, notices, scannedPages] = await Promise.all([
    within("countPlayers", 0, countPlayers()),
    within("catalogForConsole", [], catalogForConsole()),
    within("listImportedSets", [], listImportedSets()),
    within("listAnnouncements", [], listAnnouncements()),
    within("pagesScannedLately", 0, pagesScannedLately()),
  ]);

  /* The catalogue at a glance: what is on sale, and what is waiting. */
  const liveCosmetics = catalogue.filter((item) => item.status === "live").length;
  /* Sets that came in by hand rather than from a provider. */
  const importedSets = imported.length;
  /* Notices on the Feed. The number that matters is how many are showing,
     because that is what a player is reading right now. */
  const showingNotices = notices.filter((notice) => notice.showing).length;
  const draftCosmetics = catalogue.length - liveCosmetics;

  const gameStores = stores.filter((store) => store.kind === "lgs").length;
  const vendors = stores.length - gameStores;
  const upcomingShows = runningShows.length;

  // Naming the source needs no network and no credentials.
  const providerName = new ScrydexProvider("one-piece").displayName;

  // Depends on which run was last, so it cannot join the batch above.
  const [setCoverage, failures, wentWrong, credits, spent] = await Promise.all([
    within("catalogBySet", { sets: [], truncated: true }, catalogBySet()),
    within(
      "failuresForRun",
      { groups: [], total: 0, truncated: false },
      lastRun
        ? failuresForRun(lastRun.id)
        : Promise.resolve({ groups: [], total: 0, truncated: false }),
    ),
    within(
      "recentFailures",
      { failures: [], blindSpots: ["The failure list did not answer in time."] },
      recentFailures(),
    ),
    within("scrydexUsage", null, scrydexUsage()),
    within("scrydexSpend", null, spentToday()),
  ]);

  return (
    <div className="flex flex-col gap-12">
      <section className="flex flex-col gap-5" aria-labelledby="glance-heading">
        <h2 id="glance-heading" className="text-xl font-bold text-text-primary">
          Right now
        </h2>

        <div className="grid gap-4 sm:grid-cols-3">
          <StatTile
            icon={Radio}
            label="Live rooms"
            value={live.length}
            live={live.length > 0}
          />
          <StatTile icon={Flame} label="Flares out" value={flaresOut} />
          <StatTile icon={Users} label="Players here now" value={hereNow} />
        </div>
      </section>

      {/*
       * Second on the page on purpose. The audit found a failed import
       * and a stale sync at the bottom of this scroll, where a problem
       * reads as a fact. A failure is the thing an admin opens the
       * console to learn about, so it sits right under "is anything
       * happening".
       */}
      <section className="flex flex-col gap-5" aria-labelledby="failures-heading">
        <h2 id="failures-heading" className="text-xl font-bold text-text-primary">
          What went wrong lately
        </h2>

        <FailuresBox failures={wentWrong.failures} blindSpots={wentWrong.blindSpots} />
      </section>

      <section className="flex flex-col gap-5" aria-labelledby="areas-heading">
        <h2 id="areas-heading" className="text-xl font-bold text-text-primary">
          Manage
        </h2>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <AreaLink
            href="/admin/reports"
            icon={BarChart3}
            label="Reports"
            value={guestsThisMonth}
            detail="guests in the last 30 days · Flares, seats, trades by period"
          />
          <AreaLink
            href="/admin/stores"
            icon={StoreIcon}
            label="Stores & vendors"
            value={stores.length}
            detail={`${gameStores} game ${gameStores === 1 ? "store" : "stores"} · ${vendors} ${vendors === 1 ? "vendor" : "vendors"}`}
          />
          <AreaLink
            href="/admin/events"
            icon={CalendarDays}
            label="Events"
            value={events.length}
            detail="Create one, or read the history"
          />
          <AreaLink
            href="/admin/shows"
            icon={Tent}
            label="Card shows"
            value={shows.length}
            detail={`${upcomingShows} upcoming or running`}
          />
          <AreaLink
            href="/admin/players"
            icon={UserRound}
            label="Players"
            value={playerCount}
            detail="Accounts, handles and profiles"
          />
          <AreaLink
            href="/admin/packs"
            icon={Package}
            label="Packs and cosmetics"
            value={liveCosmetics}
            detail={`${draftCosmetics} more behind the scenes`}
          />
          <AreaLink
            href="/admin/cards/import"
            icon={FileUp}
            label="Import a set"
            value={importedSets}
            detail="Sets no provider carries yet"
          />
          <AreaLink
            href="/admin/scanner"
            icon={ScanLine}
            label="Scanner"
            value={scannedPages}
            detail="pages scanned in the last 30 days · mode, costs, bench"
          />
          <AreaLink
            href="/admin/announcements"
            icon={Megaphone}
            label="Announcements"
            value={showingNotices}
            detail={
              showingNotices > 0
                ? "Showing on every Feed"
                : "Nothing on the Feed right now"
            }
          />
        </div>
      </section>

      <section className="flex flex-col gap-5" aria-labelledby="config-heading">
        <div className="flex flex-col gap-1.5">
          <h2 id="config-heading" className="text-xl font-bold text-text-primary">
            Configuration
          </h2>
          <p className="text-sm text-text-secondary">
            What this deployment can see. Changing a variable requires a redeploy before
            it shows up here.
          </p>
        </div>

        <ConfigStatus
          facts={{
            cardCount,
            printingImages,
            lastSync: lastRun
              ? {
                  status: lastRun.status,
                  mode: lastRun.mode,
                  finishedAt: lastRun.finished_at,
                }
              : null,
          }}
        />
      </section>

      <section className="flex flex-col gap-5" aria-labelledby="sync-heading">
        <div className="flex flex-col gap-1.5">
          <h2 id="sync-heading" className="text-xl font-bold text-text-primary">
            Card catalog
          </h2>
          <p className="text-sm text-text-secondary">
            Imports One Piece cards from {providerName} so search has something to find.
            Card data and image links only. No prices are imported.
          </p>
        </div>

        <ScrydexCredits usage={credits} spent={spent} />

        <Card>
          <SyncCatalogForm providerName={providerName} />
        </Card>

        <div className="flex flex-col gap-1.5">
          <h3 className="text-lg font-bold text-text-primary">Other games</h3>
          <p className="text-sm text-text-secondary">
            Magic, Pokémon, Riftbound, Lorcana and Gundam come in from Scrydex too: one
            set at a time here, or every set at once from the terminal with npm run
            cards:import. Every card lands under its own game, so a room scanned in from
            a Riftbound screen searches Riftbound cards and nothing else.
          </p>
        </div>

        <Card>
          <CatalogueImportForm />
        </Card>

        <CatalogHealth
          sets={setCoverage.sets}
          setsTruncated={setCoverage.truncated}
          failures={failures}
          recordsSeen={lastRun?.records_seen ?? 0}
        />

        {cardCount > 0 && (
          <p className="text-sm text-text-secondary">
            Zero rejections means every record parsed, not that any value is right.{" "}
            <Link href="/admin/spot-check" className="text-accent hover:underline">
              Spot check a spread of cards
            </Link>{" "}
            against the official card list.
          </p>
        )}
      </section>
    </div>
  );
}

/**
 * Scrydex credits this period: prices, price history, imports and card
 * scans all spend them, so the founder sees the balance and the pace
 * here rather than learning from a failed request.
 */
function ScrydexCredits({
  usage,
  spent,
}: {
  usage: ScrydexUsage | null;
  spent: Record<SpendKind, number> | null;
}) {
  const number = (value: number) => value.toLocaleString("en-US");
  if (!usage) {
    return (
      <Card>
        <p className="text-sm text-text-secondary">
          Scrydex credits: Scrydex did not answer, or its keys are not set here.
        </p>
      </Card>
    );
  }
  const resets = new Date(usage.resets).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
  return (
    <Card>
      <div className="flex flex-col gap-1">
        <p className="text-xs font-semibold tracking-[0.14em] text-text-muted uppercase">
          Scrydex credits
        </p>
        <p className="font-display text-2xl font-extrabold text-text-primary tabular-nums">
          {number(usage.remaining)} left
        </p>
        <p className="text-sm text-text-secondary">
          {number(usage.used)} used this period · about {number(usage.perDay)} a day ·
          resets {resets}
        </p>
        {spent ? (
          <p className="text-sm text-text-secondary">
            Today: {number(spent.price + spent.set)} on prices · {number(spent.history)}{" "}
            on price charts · {number(spent.scan)} on card scans
          </p>
        ) : null}
        {usage.overage > 0 ? (
          <p className="text-sm font-semibold text-danger">
            {number(usage.overage)} credits over the plan, billed next cycle.
          </p>
        ) : usage.runsOut ? (
          <p className="text-sm font-semibold text-danger">
            At this pace the credits run out before {resets}.
          </p>
        ) : null}
      </div>
    </Card>
  );
}
