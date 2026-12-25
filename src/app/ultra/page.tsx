import Link from "next/link";
import {
  BellRing,
  Check,
  MonitorPlay,
  PackageSearch,
  QrCode,
  Repeat,
  Timer,
  Tv,
  Volume2,
} from "lucide-react";

import { SiteFooter } from "@/components/layout/site-footer";
import { SiteHeader } from "@/components/layout/site-header";
import { FLARECAST_GAMES_LINE } from "@/components/marketing/ultra-games";
import {
  FaqList,
  PitchHeading,
  PointRow,
  type Point,
} from "@/components/marketing/ultra-pitch";
import { UltraMark } from "@/components/stores/ultra-mark";
import {
  AutoModePreview,
  FlareCastPreview,
  InventoryPreview,
} from "@/components/stores/ultra-visuals";
import { Button, ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Section } from "@/components/ui/section";
import { getViewer } from "@/lib/auth/session";
import { GAME_PROFILES } from "@/lib/event-hub/game-profiles";
import { roundReadyLine } from "@/lib/event-hub/voice";
import { pageMeta } from "@/lib/page-meta";
import { SITE } from "@/lib/site";
import { ultraIsSellable } from "@/lib/stores/ultra";
import { STORE_START_PATH } from "@/lib/stores/store-start-copy";
import { startUltraCheckoutAction } from "@/lib/stores/ultra-actions";
import { ULTRA_PRICE_LABEL, ULTRA_TRIAL_DAYS } from "@/lib/stores/ultra-schema";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase/admin";

export const metadata = pageMeta(
  "/ultra",
  "cardflare Ultra for game stores",
  `Sell more singles, run tournaments on Auto Mode, and put the whole room on your TV. ${ULTRA_TRIAL_DAYS} days free, then ${ULTRA_PRICE_LABEL} a month.`,
);

export const dynamic = "force-dynamic";

/**
 * The store pitch and the door in, on one page.
 *
 * The founder's brief: a sales pitch of what works well and how it
 * helps the store, with a two-week free trial at $50 a month;
 * "emphasize how it increases sales and emphasize auto mode for
 * tournaments." Every claim below names a feature that has shipped
 * and is on the console the moment the trial starts. Nothing here is
 * a roadmap.
 */

const SALES: readonly Point[] = [
  {
    icon: PackageSearch,
    title: "Your singles, matched to every Flare",
    body: "Upload your TCGplayer inventory export. When a player in your room posts a Flare for a card you stock, their Flare says your counter may have it. The single sells to the exact person looking for it, the night they are in the building.",
  },
  {
    icon: Repeat,
    title: "Players come for the trade and stay for the night",
    body: "Every Flare posted in your room stays in your store, between the people standing in it. The trade happens at your tables, and a player who finished a deck there comes back to them.",
  },
  {
    icon: BellRing,
    title: "A reason to walk in on a Tuesday",
    body: "Your early board opens before the event, and when the first Flares land the players who follow your store hear about it. Flares go up from the couch and get answered at the counter.",
  },
];

const AUTO: readonly Point[] = [
  {
    icon: Timer,
    title: "Time hits, the countdown starts",
    body: "Regulation reaches zero and a between-rounds countdown begins on the wall, long enough to enter results and post pairings in whatever you already use.",
  },
  {
    icon: Volume2,
    title: "The TO's computer says when the round is ready",
    body: `Out loud, on the organizer's screen: "${roundReadyLine(GAME_PROFILES["one-piece"], 4)}" Nobody has to watch a clock.`,
  },
  {
    icon: Repeat,
    title: "The next round starts itself",
    body: "Round number up, regulation reloaded, every screen back to normal. Hold, add two minutes, or start now: three buttons for when reality disagrees.",
  },
];

/* What the television in the hero is doing. This used to be its own
   section, "The whole room, on your TV", under Auto Mode; it said
   again what the hero and the sample night already show, so the three
   facts it carried now sit directly under the television. */
const FLARECAST: readonly Point[] = [
  {
    icon: QrCode,
    title: "Scan in from the wall",
    body: "Your counter code stays on screen all night. A player scans it and they are in the room with no account.",
  },
  {
    icon: MonitorPlay,
    title: "Flares on the screen",
    body: "The room's Flares rotate on the screen, so a player who has the card knows before they leave their table.",
  },
  {
    icon: Tv,
    title: "One screen, all night",
    body: "Every tournament clock, your code and what the room is looking for. Put it on at the start of the night and leave it running.",
  },
];

/* Every line names something on the console the moment the trial
   starts. Nothing here is a roadmap. */
const INCLUDED = [
  "One printed counter code; players scan in with no account setup at the door",
  "A room for every event night, and walk-in rooms between them",
  "FlareCast: timers, the room's Flares and your code on the TV",
  "Auto Mode with the round-ready voice on the organizer's computer",
  "Each game's end-of-round rules on the wall, as its publisher writes them, with a beginner mode",
  "Your singles, from a TCGplayer export, matched against every Flare in your room",
  "Early boards that open before the event, with a push to your regulars",
  "Your store page, with a Follow button for every player who finds it",
  "Posts to your followers, each landing in their Feed with a thread under it",
  "The case: six cards from your singles, on a shelf on your store page",
  "The Verified mark on your store page",
];

const FAQ = [
  {
    q: "Do I need new hardware?",
    a: "No. Any TV with a browser, or the laptop you already run pairings on, plugged into the TV. The organizer's controls run on a phone.",
  },
  {
    q: "What do players need?",
    a: "Nothing. They scan the code on your counter and they are in the room. An account is optional and free.",
  },
  {
    q: "What happens after the trial?",
    a: `Stripe charges ${ULTRA_PRICE_LABEL} a month to the card on file. Cancel before day ${ULTRA_TRIAL_DAYS} and nothing is charged; cancel later and Ultra stays on until the end of the month you paid for.`,
  },
  {
    /* Not every publisher writes a round length or an end-of-round
       procedure (Sorcery's leaves both to the organizer), so the
       answer promises the publisher's rules only where they exist. */
    q: "Which games?",
    a: `${FLARECAST_GAMES_LINE}, each with its publisher's own round lengths and end-of-round rules where the publisher writes them.`,
  },
];

export default async function ForStoresPage() {
  const viewer = await getViewer();
  const sellable = ultraIsSellable();

  /* A signed-in member of a store does not need a second account: they
     get the trial button for the store they already have. */
  const memberStores =
    (viewer.kind === "store" || viewer.kind === "admin") &&
    viewer.storeIds.length > 0 &&
    isSupabaseConfigured()
      ? ((
          await getSupabaseAdmin()
            .from("stores")
            .select("id, name, tier, kind")
            .in("id", viewer.storeIds)
            .eq("kind", "lgs")
            .order("name")
        ).data ?? [])
      : [];

  return (
    <>
      <SiteHeader />
      <main>
        <Section labelledBy="ultra-title" padding="pt-12 pb-16 md:pt-20 md:pb-24">
          <div className="flex flex-col items-center gap-6 text-center">
            <p className="text-xs font-semibold tracking-[0.18em] text-accent uppercase">
              For game stores
            </p>
            <h1
              id="ultra-title"
              className="text-5xl font-bold tracking-tight text-balance text-text-primary sm:text-6xl lg:text-7xl"
            >
              {SITE.name} <UltraMark />
            </h1>
            <p className="max-w-2xl text-lg leading-relaxed text-pretty text-text-secondary sm:text-xl">
              The counter, the tournament and the trades, run from one screen. Sell your
              singles to the players in your room, and let the tournament run itself.
            </p>
            <p className="text-text-primary">
              <span className="text-3xl font-bold">{ULTRA_PRICE_LABEL}</span>
              <span className="text-text-muted"> /month</span>
              <span className="text-text-muted"> · {ULTRA_TRIAL_DAYS} days free</span>
            </p>
            <div className="flex w-full flex-col items-stretch gap-3 sm:w-auto sm:flex-row sm:items-center sm:justify-center">
              <ButtonLink href={memberStoresHref(memberStores.length > 0)} size="lg">
                {memberStores.length > 0 ? "Start your free trial" : "Get started free"}
              </ButtonLink>
              <ButtonLink href="#auto-mode" size="lg" variant="secondary">
                See Auto Mode
              </ButtonLink>
            </div>
          </div>
          {/* The product itself, running: the TV a store leaves on
              all night, on a sample night. It counts in real time. */}
          <div id="demo" className="mx-auto mt-12 w-full max-w-5xl scroll-mt-24">
            <FlareCastPreview />
          </div>
          <PointRow items={FLARECAST} className="mx-auto mt-12 max-w-5xl" />
        </Section>

        <Section
          id="sales"
          labelledBy="sales-title"
          padding="py-16 md:py-24"
          className="bg-surface"
        >
          <PitchHeading
            id="sales-title"
            eyebrow="More sales"
            title="Sell to the players already in your store"
            description="Every event night is a room full of people looking for specific cards. Ultra puts your singles in front of the exact person who wants one."
          />
          <PointRow items={SALES} className="mt-12" />
          <div className="mx-auto mt-10 w-full max-w-3xl">
            <InventoryPreview />
          </div>
        </Section>

        <Section id="auto-mode" labelledBy="auto-title" padding="py-16 md:py-24">
          <PitchHeading
            id="auto-title"
            eyebrow="Auto Mode"
            title="Start the tournament and let FlareCast run the room"
            description={`Timers for ${FLARECAST_GAMES_LINE}, with each publisher's end-of-round rules on the wall where the publisher writes them. Auto Mode takes the round changes off your plate.`}
          />
          <div className="mt-12">
            <AutoModePreview />
          </div>
          <PointRow items={AUTO} className="mt-12" />
        </Section>

        <Section
          id="start"
          labelledBy="start-title"
          padding="py-16 md:py-24"
          className="border-t border-border"
        >
          <div className="mx-auto grid w-full max-w-5xl gap-8 lg:grid-cols-[1fr_1.1fr]">
            <Card className="flex flex-col gap-6 border-accent">
              <div className="flex flex-col gap-1">
                <h2
                  id="start-title"
                  className="text-3xl font-bold tracking-tight text-text-primary"
                >
                  {SITE.name} <UltraMark />
                </h2>
                <p className="text-text-secondary">For local game stores</p>
              </div>
              <p className="flex items-baseline gap-1">
                <span className="text-4xl font-bold text-text-primary">
                  {ULTRA_PRICE_LABEL}
                </span>
                <span className="text-sm text-text-muted">/month after the trial</span>
              </p>
              <ul className="flex flex-col gap-2">
                {INCLUDED.map((point) => (
                  <li
                    key={point}
                    className="flex items-start gap-2 text-sm text-text-secondary"
                  >
                    <Check
                      className="mt-0.5 size-4 shrink-0 text-accent"
                      aria-hidden="true"
                    />
                    {point}
                  </li>
                ))}
              </ul>
              <p className="text-sm text-text-muted">
                {ULTRA_TRIAL_DAYS} days free. Cancel before day {ULTRA_TRIAL_DAYS} from
                Settings in your store console and nothing is charged.
              </p>
            </Card>

            <Card className="flex flex-col gap-5">
              {memberStores.length > 0 ? (
                <>
                  <div className="flex flex-col gap-1">
                    <h3 className="text-xl font-bold text-text-primary">
                      Start Ultra for your store
                    </h3>
                    <p className="text-sm text-text-secondary">
                      You are signed in already, so there is nothing to fill in.
                    </p>
                  </div>
                  {memberStores.map((store) => (
                    <form
                      key={store.id}
                      action={startUltraCheckoutAction}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-control)] border border-border bg-elevated p-4"
                    >
                      <input type="hidden" name="storeId" value={store.id} />
                      <span className="font-semibold text-text-primary">
                        {store.name}
                      </span>
                      {store.tier === "free" ? (
                        <Button type="submit" size="sm">
                          {sellable
                            ? `Start the ${ULTRA_TRIAL_DAYS}-day trial`
                            : "Set up your store"}
                        </Button>
                      ) : (
                        <Link
                          href={`/store?as=${store.id}`}
                          className="text-sm text-accent underline-offset-4 hover:underline"
                        >
                          Already on Ultra. Open the console
                        </Link>
                      )}
                    </form>
                  ))}
                </>
              ) : (
                <>
                  {/* Free first, Ultra after (the store signup pass,
                      2026-12-25). Anyone, a signed-in player included,
                      goes through the one door: find or add the shop,
                      free, then the trial from the console. */}
                  <div className="flex flex-col gap-1">
                    <h3 className="text-xl font-bold text-text-primary">
                      Get your shop on {SITE.name}
                    </h3>
                    <p className="text-sm text-text-secondary">
                      Find your shop or add it, free, and be live tonight. Turn on the{" "}
                      {ULTRA_TRIAL_DAYS}-day trial from your console whenever you are
                      ready.
                    </p>
                  </div>
                  <ButtonLink href={STORE_START_PATH} size="lg" className="w-full">
                    Get started free
                  </ButtonLink>
                  <p className="text-sm text-text-muted">
                    Already run a store on {SITE.name}?{" "}
                    <Link
                      href="/login?next=/ultra"
                      className="text-accent underline-offset-4 hover:underline"
                    >
                      Sign in
                    </Link>
                    . Invited by email? Use the button in that email, or{" "}
                    <Link
                      href="/login/reset"
                      className="text-accent underline-offset-4 hover:underline"
                    >
                      get a fresh setup link
                    </Link>
                    .
                  </p>
                </>
              )}
            </Card>
          </div>
        </Section>

        <Section labelledBy="faq-title" padding="py-16 md:py-24" className="bg-surface">
          <PitchHeading id="faq-title" title="Questions stores ask" />
          <FaqList items={FAQ} />
        </Section>
      </main>
      <SiteFooter />
    </>
  );
}

/** The hero's button: the trial card for a store, the one door for anyone else. */
function memberStoresHref(hasStore: boolean): string {
  return hasStore ? "#start" : STORE_START_PATH;
}
