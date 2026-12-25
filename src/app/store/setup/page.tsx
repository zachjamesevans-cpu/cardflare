import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import {
  ArrowRight,
  ExternalLink,
  Megaphone,
  Printer,
  Share2,
  Users,
} from "lucide-react";

import { WalkInSwitch } from "@/components/events/counter-code";
import { JoinPoster } from "@/components/events/join-poster";
import { TimeZonePicker } from "@/components/events/timezone-picker";
import { TimezoneSuggest } from "@/components/events/timezone-suggest";
import { AppShell } from "@/components/layout/app-shell";
import { GiftBar } from "@/components/stores/gift-bar";
import { AddScreenForm } from "@/components/stores/add-screen-form";
import { WelcomeHero } from "@/components/stores/onboarding";
import { UltraLocked } from "@/components/stores/ultra-locked";
import { storeHasFeature, tierHasFeature } from "@/lib/stores/ultra-access";
import { giftForStore } from "@/lib/stores/gifts";
import {
  ORGANIZER_DESCRIPTION,
  OrganizerList,
} from "@/components/stores/organizer-list";
import { AddOrganizer } from "@/components/stores/organizers";
import { SetupEventForm } from "@/components/stores/setup-event-form";
import { SetupSharePage } from "@/components/stores/setup-share-page";
import {
  FinishAction,
  ScreenRow,
  StepDots,
  StepFrame,
  STEP_TITLES,
} from "@/components/stores/setup-wizard";
import { StoreHandleForm } from "@/components/stores/store-handle-form";
import { StoreLocationButton } from "@/components/stores/store-location-button";
import { StoreLogoForm } from "@/components/stores/store-logo-form";
import { StorePageForm } from "@/components/stores/store-page-form";
import { StorePageHeader, StoreTopRow } from "@/components/stores/store-page-header";
import { StatRow } from "@/components/stores/store-parts";
import { Button, ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { reconcileCheckoutSession } from "@/lib/billing/reconcile";
import { listDisplays } from "@/lib/event-hub/repository";
import { defaultEventWindow, formatEventWindow } from "@/lib/events/format";
import { joinQrSvg, joinUrl } from "@/lib/events/qr";
import { listEventsForStore } from "@/lib/events/repository";
import { NO_TIMEZONE } from "@/lib/events/schema";
import { avatarSrc } from "@/lib/players/profile-image";
import { SITE, siteUrl } from "@/lib/site";
import { consoleHref, loadStoreConsole } from "@/lib/stores/console";
import { markStoreOnboarded, storePageFor } from "@/lib/stores/page";
import {
  addSetupScreenAction,
  finishStoreSetupAction,
} from "@/lib/stores/setup-actions";
import { qrSvgFor } from "@/lib/stores/setup-qr";
import { isSetupStep, setupHref, type SetupStep } from "@/lib/stores/setup-schema";
import { listStaff } from "@/lib/stores/staff";
import { storeHandleLabel, storePath } from "@/lib/stores/store-handle";
import { storeHandleOf } from "@/lib/stores/store-lookup";
import { openStatus, statItems } from "@/lib/stores/store-page-copy";
import { storePageExtras } from "@/lib/stores/store-page-extras";
import {
  POST_FIRST_UPDATE,
  PRINT_COUNTER_CODE,
  SHARE_YOUR_PAGE,
  YOURE_LIVE,
} from "@/lib/stores/store-start-copy";
import { planDate, storePlan } from "@/lib/stores/ultra";
import { setupFacts } from "./setup-facts";

export const metadata: Metadata = {
  title: "Set up your store",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

/**
 * The setup wizard: six steps from signup to a shop that is live.
 *
 * The founder: "work on the sign up process for Ultra. needs to be a
 * great onboarding experience. setting up a profile, adding 'screens'
 * and explaining what screens are, etc." and, for the store signup
 * (2026-12-25), "great, and sexy. seamless." So: Welcome, the store
 * page (handle, logo, words, the pin on the map), the screens, the
 * first event night, the team, and a finish line with three things to
 * do next. Every step can be skipped, every step can be come back to
 * (the dots along the top are links), and the step lives in the URL so
 * nothing is lost to a refresh. The store's rows are the only state.
 *
 * FREE OR ULTRA. A free store walks the same six steps: the screens
 * step offers the trial in place of FlareCast, and the finish line's
 * post action leads to the Posts tab, which is the Ultra offer for a
 * store without it. Nothing here needs a plan or a checkout.
 *
 * OWNER-ONLY. The page names the shop, hands out organizers and stamps
 * the store as set up. `/store/setup` is on `loadStoreConsole`'s
 * owner-only list, so an organizer who lands here is sent to the
 * console they do have before this page runs, and every action the
 * steps post asks for the owner again.
 *
 * Back from Stripe, this is where the browser lands, so the checkout
 * session is reconciled here the way the console home does it: ask
 * Stripe rather than wait for the webhook, and check the session
 * against THIS store before anything is written. Without a session id
 * there is nothing to ask and nothing is written.
 */
export default async function StoreSetupPage({
  searchParams,
}: {
  searchParams: Promise<{
    as?: string;
    step?: string;
    checkout?: string;
    session_id?: string;
  }>;
}) {
  const params = await searchParams;
  const { viewer, store, areas, currentArea } = await loadStoreConsole(
    params.as,
    "/store/setup",
  );
  if (!store || store.kind === "vendor") redirect("/store");

  const justStarted = params.checkout === "success";
  if (justStarted && params.session_id) {
    await reconcileCheckoutSession(params.session_id, { storeId: store.id });
  }

  const step: SetupStep = isSetupStep(params.step) ? params.step : "welcome";
  /* Read after the reconcile above, so a store straight back from
     checkout is already on. The plan is the store's row, never the
     URL: a "checkout=success" with no session behind it is not Ultra. */
  const onUltra = await storeHasFeature(store.id, "flarecast");
  const owner = store.role === "owner";
  const timeZone = store.timezone ?? "UTC";

  return (
    <AppShell
      area="Store"
      email={viewer.user.email ?? ""}
      title={`Set up ${store.name}`}
      description="A few minutes. Every step can wait."
      areas={areas}
      currentArea={currentArea}
    >
      <div className="flex min-w-0 flex-col gap-6">
        {/* The wizard has no tab bar, and a gifted store lands here
            first: the bar says how long the gift runs from day one. */}
        <GiftBar storeId={store.id} owner={store.role === "owner"} />

        <StepDots storeId={store.id} step={step} />

        {step === "welcome" && (
          <WelcomeStep
            storeId={store.id}
            storeName={store.name}
            fresh={justStarted && onUltra}
            onUltra={onUltra}
          />
        )}
        {step === "page" && (
          <PageStep
            storeId={store.id}
            tier={store.tier}
            timeZone={timeZone}
            owner={owner}
          />
        )}
        {step === "screens" &&
          (onUltra ? (
            <ScreensStep storeId={store.id} />
          ) : (
            <StepFrame
              storeId={store.id}
              step="screens"
              title={STEP_TITLES.screens}
              lede="A screen is a TV in your shop running FlareCast: your counter code, tonight's round clocks and what the room wants."
            >
              <UltraLocked
                storeId={store.id}
                owner
                feature="FlareCast"
                pitch="Round clocks, the room's Flares and your counter code on the TV, with Auto Mode running the rounds."
              />
            </StepFrame>
          ))}
        {step === "event" && <EventStep storeId={store.id} timeZone={timeZone} />}
        {step === "team" && <TeamStep storeId={store.id} />}
        {step === "done" && (
          <DoneStep
            storeId={store.id}
            storeName={store.name}
            tier={store.tier}
            joinCode={store.join_code}
            walkInEnabled={store.walk_in_enabled}
          />
        )}
      </div>
    </AppShell>
  );
}

/* -------------------------------------------------------------------- */
/* 1. Welcome                                                            */
/* -------------------------------------------------------------------- */

async function WelcomeStep({
  storeId,
  storeName,
  fresh,
  onUltra,
}: {
  storeId: string;
  storeName: string;
  fresh: boolean;
  onUltra: boolean;
}) {
  const plan = await storePlan(storeId);
  const trialUntil = plan.state === "trialing" ? planDate(plan.until) : null;

  return (
    <StepFrame
      storeId={storeId}
      step="welcome"
      title={STEP_TITLES.welcome}
      lede="Your page, your screens, your first night, your team. Each takes a minute, and each can wait."
    >
      <WelcomeHero
        storeName={storeName}
        trialUntil={trialUntil}
        fresh={fresh}
        onUltra={onUltra}
      />

      {/* An invited store's first step is the trial: the founder's, "first
          thing I see is a button that says start your 14 day free trial".
          A free store sees the same offer, and the button beside it sets
          up first: nothing below needs the plan. */}
      {!onUltra && (
        <UltraLocked
          storeId={storeId}
          owner
          feature="Ultra"
          heading="Start with your free trial"
          pitch="FlareCast on your TV, your singles matched to every Flare and posts to your followers. You come straight back here to finish setting up."
        />
      )}

      <div className="flex flex-wrap items-center gap-3">
        <ButtonLink
          href={setupHref(storeId, "page")}
          size="lg"
          variant={onUltra ? "primary" : "secondary"}
        >
          {onUltra ? "Set up in five minutes" : "Set up free first"}
        </ButtonLink>
        {/* Later stamps the store as set up and goes to the console; the
            wizard stays one link away in Settings. */}
        <form action={finishStoreSetupAction}>
          <input type="hidden" name="storeId" value={storeId} />
          <Button type="submit" variant="ghost" size="lg">
            Later
          </Button>
        </form>
      </div>
    </StepFrame>
  );
}

/* -------------------------------------------------------------------- */
/* 2. Your store page                                                    */
/* -------------------------------------------------------------------- */

/** Why the pin matters, in one line: the check-in and the distance. */
const PIN_WHY =
  "Players who open cardflare in your shop are checked in to your room, and players nearby see how far you are.";
const PIN_AGAIN =
  "You have a pin on the map. Tap this from inside the shop to make it exact.";

async function PageStep({
  storeId,
  tier,
  timeZone,
  owner,
}: {
  storeId: string;
  tier: string;
  timeZone: string;
  owner: boolean;
}) {
  /* The preview wears the Founding Store mark and the Verified tick the
     public page would, and the numbers it would show. */
  const [page, gift, handle, facts, extras] = await Promise.all([
    storePageFor(storeId),
    giftForStore(storeId),
    storeHandleOf(storeId),
    setupFacts(storeId),
    storePageExtras(storeId, null),
  ]);
  const founding = gift?.kind === "founding" && !gift.endedAt;
  /* Before the handle migration a store's "handle" is its id: no field
     for that, the same rule Settings keeps. */
  const hasHandle = storeHandleLabel(handle) !== null;
  const stats = statItems({
    followers: extras.stats.followers,
    trades: extras.stats.trades,
    locals: extras.regulars.total,
  });

  return (
    <StepFrame
      storeId={storeId}
      step="page"
      title={STEP_TITLES.page}
      lede="What players see when they find you. Save as you go and the preview follows."
    >
      {/* Where the shop's clock is, first: every night the store makes
          is read in this zone, and the browser already knows it. */}
      {timeZone === "UTC" && (
        <TimezoneSuggest
          storeId={storeId}
          message="Set your store's clock so a 6 PM night means 6 PM where you are."
          picker={<TimeZonePicker storeId={storeId} timeZone={timeZone} />}
        />
      )}

      {page ? (
        <div className="grid min-w-0 gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:items-start">
          <div className="flex min-w-0 flex-col gap-5">
            <Card className="flex min-w-0 flex-col gap-5 p-5 sm:p-6">
              {/* The @handle (2026-12-25), prefilled with the one made
                  from the name: the page's address and how players find
                  the shop. Owner only, the same as Settings. */}
              {owner && hasHandle && (
                <StoreHandleForm storeId={storeId} handle={handle} />
              )}
              <div
                className={
                  owner && hasHandle
                    ? "flex flex-col gap-3 border-t border-border pt-5"
                    : "flex flex-col gap-3"
                }
              >
                <p className="font-semibold text-text-primary">Logo</p>
                <StoreLogoForm storeId={storeId} hasLogo={page.logoPath !== null} />
              </div>
              <div className="border-t border-border pt-5">
                <StorePageForm page={page} />
              </div>
            </Card>

            {/* The pin "you're here" measures from, set by somebody
                standing in the shop. The browser's own position: no
                address goes to a third-party geocoder. */}
            <StoreLocationButton
              storeId={storeId}
              title={facts.pinned ? "Your pin on the map" : "Pin your shop on the map"}
              hint={facts.pinned ? PIN_AGAIN : PIN_WHY}
              label="I'm at the shop now"
            />
          </div>

          {/* The preview: the same top row and header the public page
              draws, from the same rows, so saving here is seeing it
              there. */}
          <div className="flex min-w-0 flex-col gap-2 lg:sticky lg:top-6">
            <p className="text-xs font-semibold tracking-[0.14em] text-text-muted uppercase">
              How it looks
            </p>
            <div className="flex min-w-0 flex-col gap-1 rounded-[var(--radius-card)] border border-border bg-canvas p-4">
              <StoreTopRow
                storeId={storeId}
                handle={handle}
                name={page.name}
                verified={facts.verified}
                headingLevel="h2"
                homeable={false}
                home={false}
              />
              <StorePageHeader
                name={page.name}
                ultra={tier === "ultra"}
                founding={founding}
                unclaimed={false}
                description={page.description}
                city={page.city}
                region={page.region}
                status={openStatus(page.hours, timeZone)}
                logoUrl={avatarSrc(page.logoPath)}
                stats={
                  stats.length > 0 ? (
                    <StatRow items={stats} />
                  ) : (
                    /* A new store has no numbers yet; the public page
                       shows none, and the preview says where they go. */
                    <p className="text-sm text-text-muted">
                      Followers and trades show here once you have some.
                    </p>
                  )
                }
              />
            </div>
            <Link
              href={storePath({ storeId, handle })}
              className="flex items-center gap-1.5 self-start text-sm font-semibold text-accent underline-offset-4 hover:underline"
            >
              View the real page
              <ExternalLink className="size-4" aria-hidden="true" />
            </Link>
          </div>
        </div>
      ) : (
        <Card className="text-text-secondary">
          The store page could not be loaded. Skip this step and set it up from Settings
          later.
        </Card>
      )}
    </StepFrame>
  );
}

/* -------------------------------------------------------------------- */
/* 3. Your screens                                                       */
/* -------------------------------------------------------------------- */

async function ScreensStep({ storeId }: { storeId: string }) {
  const displays = await listDisplays(storeId);
  const origin = siteUrl();
  const screens = await Promise.all(
    displays.map(async (display) => {
      const url = `${origin}/display/${display.token}`;
      return { display, url, qrSvg: await qrSvgFor(url) };
    }),
  );

  return (
    <StepFrame
      storeId={storeId}
      step="screens"
      title={STEP_TITLES.screens}
      lede="A screen is a TV in your shop running FlareCast: your counter code, tonight's round clocks and what the room wants. Name one per TV, open its link in the TV's browser, press Enter Fullscreen once and leave it. No sign-in on the TV."
    >
      {screens.length > 0 && (
        <ul className="flex flex-col gap-3">
          {screens.map(({ display, url, qrSvg }) => (
            <ScreenRow
              key={display.id}
              name={display.name}
              url={url}
              qrSvg={qrSvg}
              manageHref={`/store/event-hub/${display.id}?as=${storeId}`}
            />
          ))}
        </ul>
      )}

      <AddScreenForm
        storeId={storeId}
        first={screens.length === 0}
        action={addSetupScreenAction}
      />
    </StepFrame>
  );
}

/* -------------------------------------------------------------------- */
/* 4. Your first event night                                             */
/* -------------------------------------------------------------------- */

async function EventStep({ storeId, timeZone }: { storeId: string; timeZone: string }) {
  const events = await listEventsForStore(storeId);
  const upcoming = events.filter((event) => event.status !== "closed").slice(0, 3);
  const window = defaultEventWindow(timeZone);

  return (
    <StepFrame
      storeId={storeId}
      step="event"
      title={STEP_TITLES.event}
      lede="A tournament or a prerelease gets its own room. Your counter code sends players there while it runs."
    >
      {upcoming.length > 0 && (
        <Card className="flex flex-col gap-2 p-5 sm:p-6">
          <p className="font-semibold text-text-primary">On the calendar</p>
          <ul className="flex flex-col gap-1 text-sm text-text-secondary">
            {upcoming.map((event) => (
              <li key={event.id} className="flex flex-wrap justify-between gap-2">
                <Link
                  href={`/store/events/${event.id}?as=${storeId}`}
                  className="font-semibold text-text-primary underline-offset-4 hover:underline"
                >
                  {event.name}
                </Link>
                <span>
                  {formatEventWindow(event.starts_at, event.ends_at, timeZone)}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {/* A store that skipped the page step still has to say where it
          is before the server will take a night from it. */}
      {timeZone === "UTC" && (
        <TimezoneSuggest
          storeId={storeId}
          message={NO_TIMEZONE}
          picker={<TimeZonePicker storeId={storeId} timeZone={timeZone} />}
        />
      )}

      {/* The counter code is the finish line's: it is what a finished
          store prints, whether or not a night was created here. */}
      <Card className="p-5 sm:p-6">
        <SetupEventForm
          storeId={storeId}
          defaultStartsAt={window.startsAt}
          defaultEndsAt={window.endsAt}
          another={events.length > 0}
        />
      </Card>
    </StepFrame>
  );
}

/* -------------------------------------------------------------------- */
/* 5. Your team                                                          */
/* -------------------------------------------------------------------- */

async function TeamStep({ storeId }: { storeId: string }) {
  const staff = await listStaff(storeId);
  const organizers = staff.filter((member) => member.role !== "owner");
  const memberPlayerIds = staff
    .map((member) => member.playerId)
    .filter((id): id is string => id !== null);

  return (
    <StepFrame
      storeId={storeId}
      step="team"
      title={STEP_TITLES.team}
      lede={`${ORGANIZER_DESCRIPTION} Running it alone is fine.`}
    >
      <Card className="flex flex-col gap-4 p-5 sm:p-6">
        <div className="flex items-center gap-2">
          <Users className="size-5 text-accent" aria-hidden="true" />
          <p className="font-semibold text-text-primary">
            {organizers.length === 0
              ? "Hand the timers to a regular"
              : `${organizers.length} ${organizers.length === 1 ? "organizer" : "organizers"}`}
          </p>
        </div>

        {organizers.length > 0 && (
          <OrganizerList storeId={storeId} members={organizers} />
        )}

        <AddOrganizer storeId={storeId} memberPlayerIds={memberPlayerIds} />

        <p className="text-xs text-text-muted">
          They need a cardflare player account first.
        </p>
      </Card>
    </StepFrame>
  );
}

/* -------------------------------------------------------------------- */
/* 6. You're live                                                        */
/* -------------------------------------------------------------------- */

/**
 * The finish line (2026-12-25): "You're live" and three things to do
 * next, each one tap. The counter code is drawn large underneath on the
 * same sheet the console prints, with its PDF and print buttons.
 */
async function DoneStep({
  storeId,
  storeName,
  tier,
  joinCode,
  walkInEnabled,
}: {
  storeId: string;
  storeName: string;
  tier: string;
  joinCode: string | null;
  walkInEnabled: boolean;
}) {
  /* Reaching the end IS finishing: the console stops asking. */
  await markStoreOnboarded(storeId);
  const [counterQr, handle] = await Promise.all([
    joinCode ? joinQrSvg(joinCode) : Promise.resolve(null),
    storeHandleOf(storeId),
  ]);
  const pageUrl = `${siteUrl()}${storePath({ storeId, handle })}`;
  /* Posts are Ultra's. A free store's Posts tab is the Ultra offer
     (the trial card), so the same link is never a dead end. */
  const canPost = tierHasFeature("storePosts", tier);

  return (
    <StepFrame
      storeId={storeId}
      step="done"
      title={YOURE_LIVE}
      lede={`${storeName} is on ${SITE.name}. Three things to do first.`}
    >
      <ul className="grid min-w-0 gap-4 md:grid-cols-3">
        {counterQr && joinCode && (
          <FinishAction
            icon={Printer}
            line="One code on the counter opens whichever room is running."
          >
            <ButtonLink
              href={`/poster/${joinCode}`}
              target="_blank"
              rel="noopener"
              className="w-full"
            >
              {PRINT_COUNTER_CODE}
            </ButtonLink>
            <a
              href="#counter-code"
              className="text-sm text-text-muted underline-offset-4 hover:text-text-secondary hover:underline"
            >
              Or see it below
            </a>
          </FinishAction>
        )}

        <FinishAction
          icon={Share2}
          line="Followers get your nights and posts in their Feed."
        >
          <SetupSharePage name={storeName} url={pageUrl} label={SHARE_YOUR_PAGE} />
        </FinishAction>

        <FinishAction
          icon={Megaphone}
          line={
            canPost
              ? "A restock, a prerelease, a new case: it lands in every follower's Feed."
              : "Posts are part of Ultra. See the free trial."
          }
        >
          <ButtonLink
            href={`/store/posts?as=${storeId}`}
            variant="secondary"
            className="w-full"
          >
            {POST_FIRST_UPDATE}
          </ButtonLink>
        </FinishAction>
      </ul>

      {/* The same sheet the console prints, not a second drawing of
          the code, large enough to scan off the screen. */}
      {counterQr && joinCode && (
        <section
          id="counter-code"
          aria-labelledby="counter-code-heading"
          className="flex min-w-0 scroll-mt-6 flex-col gap-3"
        >
          <h3 id="counter-code-heading" className="font-semibold text-text-primary">
            Your counter code
          </h3>
          <JoinPoster
            kind="counter"
            title={storeName}
            joinCode={joinCode}
            url={joinUrl(joinCode)}
            qrSvg={counterQr}
          />
          {/* Walk-in is on by default. A store that turned it off is
              told the code only opens during events. */}
          {!walkInEnabled && (
            <Card className="p-5 sm:p-6">
              <WalkInSwitch storeId={storeId} enabled={walkInEnabled} />
            </Card>
          )}
        </section>
      )}

      <Link
        href={consoleHref("/store", storeId)}
        className="flex items-center gap-1.5 self-start text-sm font-semibold text-text-secondary underline-offset-4 hover:text-text-primary hover:underline"
      >
        Open your console
        <ArrowRight className="size-4" aria-hidden="true" />
      </Link>
    </StepFrame>
  );
}
