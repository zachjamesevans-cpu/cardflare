import type { ReactNode } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  CalendarDays,
  GalleryVerticalEnd,
  Globe,
  MapPin,
  Megaphone,
  Phone,
} from "lucide-react";

import { CardImageZoom, type ZoomCard } from "@/components/cards/card-image-zoom";
import { NightGoing } from "@/components/events/night-going";
import { JoinBar } from "@/components/marketing/join-bar";
import { TabPageShell } from "@/components/players/tab-page-shell";
import { StorePostCard } from "@/components/feed/store-post-card";
import { FollowStoreButton } from "@/components/stores/follow-store-button";
import {
  STORE_ACTION_BASE,
  STORE_ACTION_FILLED,
  STORE_ACTION_QUIET,
} from "@/components/stores/store-action-class";
import { StorePageTabs } from "@/components/stores/store-page-tabs";
import { StorePageHeader, StoreTopRow } from "@/components/stores/store-page-header";
import {
  AboutGroup,
  EmptyPane,
  EventRow,
  LivePreview,
  LocalsRow,
  PaneHeading,
  StatRow,
} from "@/components/stores/store-parts";
import { VerifiedMark } from "@/components/stores/verified-mark";
import { buttonStyles } from "@/components/ui/button";
import { ahead } from "@/lib/ahead";
import { getViewer } from "@/lib/auth/session";
import { playerForUser } from "@/lib/players/accounts";
import { cardImagesEnabled } from "@/lib/cards/images";
import { STORE_NIGHTS_EMPTY, storeNightsEmptyHint } from "@/lib/copy/empty-copy";
import { gameShortName } from "@/lib/players/games-catalog";
import { pageMeta } from "@/lib/page-meta";
import { hasLocal, storeBoard } from "@/lib/players/locals";
import { homeStoreOf } from "@/lib/players/home-store";
import { hoursLines } from "@/lib/stores/hours";
import { publicStore } from "@/lib/stores/public-profile";
import { publicStoreName } from "@/lib/stores/store-name";
import { parseStoreRef, storePath } from "@/lib/stores/store-handle";
import { storePageExtras } from "@/lib/stores/store-page-extras";
import {
  DIRECTIONS,
  directionsUrl,
  groupNights,
  isStoreTab,
  NO_POSTS,
  NO_SHOWCASE,
  NOTHING_LISTED,
  openStatus,
  regularsParts,
  SHOWCASE_HINT,
  SHOWCASE_TAB_ENABLED,
  statItems,
  firstStoreTab,
  VERIFIED_EXPLAINER,
  type StoreTab,
} from "@/lib/stores/store-page-copy";
import { MESSAGE } from "@/lib/stores/store-inbox-copy";
import {
  CLAIM_IT,
  IS_THIS_YOURS,
  STORE_START_PATH,
} from "@/lib/stores/store-start-copy";
import { storePeek } from "@/lib/stores/store-peek";
import { cn } from "@/lib/cn";

/** The shop's name in the tab and the link's preview; the page reads the rest. */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ storeId: string }>;
}): Promise<Metadata> {
  const { storeId } = await params;
  const found = await publicStoreName(storeId);
  if (!found) return { title: "Store", robots: { index: false, follow: false } };
  const { name, path } = found;

  /* Canonical at /s/<handle>, however the address spelled the store. */
  return pageMeta(
    path,
    name,
    `Events at ${name} and the cards players there are looking for, on cardflare.`,
    { noindex: true, previewTitle: `${name} on cardflare` },
  );
}

export const dynamic = "force-dynamic";

/** "Fri, Dec 25", in the store's own clock. */
function dayLabel(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    timeZone,
  }).format(new Date(iso));
}

/** "5:00 PM", in the store's own clock. */
function timeLabel(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat("en-US", {
    hour: "numeric",
    minute: "2-digit",
    timeZone,
  }).format(new Date(iso));
}

/** "Sat, Dec 26 · 6:00 PM": the app's whenAt. */
function nightLabel(iso: string, timeZone: string): string {
  return `${dayLabel(iso, timeZone)} · ${timeLabel(iso, timeZone)}`;
}

/** "Board opens Sat, Dec 26 · 6:00 PM": the app's line, word for word. */
function boardOpensLine(night: { boardOpensAt: string }, store: { timeZone: string }) {
  return <>Board opens {nightLabel(night.boardOpensAt, store.timeZone)}</>;
}

/** "dragonslair.com": a site as people say it, without the protocol. */
function siteHost(url: string): string {
  return url.replace(/^https?:\/\//, "").replace(/\/$/, "");
}

/**
 * A store, as a player sees it — claimed or not.
 *
 * The point of the directory: "I do NOT want the cardflare store
 * experience to look empty just because an LGS has not personally signed
 * up." So this renders for a shop that has never heard of cardflare, and
 * it is careful about what it says.
 *
 * FACTUAL INFORMATION ONLY on an unclaimed listing. No logo, no photos,
 * no store-written description, no reviews - none of which we have a
 * licence to reproduce. A generic mark, the address, and an honest label
 * saying nobody at the shop has claimed this yet.
 *
 * A CLAIMED store's page is Instagram's mobile profile (the minimal
 * pass, 2026-12-24), top to bottom as the app draws it: a slim row with
 * the name, Share and the dots; the picture beside the numbers; the bio;
 * whose local it is; Follow and Directions; the live room while one is
 * on; then Posts · Events · About on a strip that pins as the page
 * scrolls. No cover. The header is `StorePageHeader`, the same block
 * the console's wizard previews, so what the owner saw while setting it
 * up is what a player sees here.
 *
 * FOLLOWING is the same row the Room tab lists under "Following" -
 * joining a room signed in has always written it - with a button on
 * the page for the player who found the shop before they walked in. A
 * guest's Follow is the same button as a door: it starts sign-up and
 * comes back here, because a Follow that cannot work is a lie.
 *
 * A PLAYER sees it inside the tab-bar chrome, the same shell a
 * player's page wears, so a store is one tap from the Feed and never
 * a dead end on a phone. A visitor without an account keeps the plain
 * page: there is no tab bar to stand on yet. Signed out, the JoinBar
 * on top says what cardflare is.
 */
export default async function StoreProfilePage({
  params,
  searchParams,
}: {
  params: Promise<{ storeId: string }>;
  searchParams: Promise<{ tab?: string }>;
}) {
  const { storeId } = await params;
  const asked = (await searchParams).tab;
  /* A tab off the strip (an old ?tab=showcase) opens on the first. */
  const askedTab: StoreTab | null =
    isStoreTab(asked) && (asked !== "showcase" || SHOWCASE_TAB_ENABLED) ? asked : null;

  /*
   * The store's board asks nothing of the viewer, so it is read while
   * the viewer is worked out, and whether they follow the shop is read
   * beside the store itself. Both are waited for below the 404
   * (`ahead`): for a store that is not there, or not published, the
   * page is still the 404 and nothing of either is drawn.
   */
  /*
   * The address is the store's uuid or its @handle (2026-12-25), in any
   * case. A uuid URL is not redirected to the handle: every link written
   * before handles, and every notification already sent, would pay a
   * second hop (and a streamed redirect under loading.tsx is not a real
   * 3xx). Both are answered; the canonical URL and Share say the handle.
   * The early reads below need a real id, so a handle skips them and is
   * asked again by the id the store comes back with.
   */
  const ref = parseStoreRef(storeId);
  if (!ref) notFound();
  const earlyId = ref.kind === "id" ? ref.id : null;
  const boardRead = ahead(earlyId ? storeBoard(earlyId) : Promise.resolve(null));

  /*
   * The optional account, never required. The same rule as the room
   * page: a player viewer carries its id, and an admin or owner who
   * also holds a player row follows as that player. Resolved before
   * the store, because the store's nights carry whether this viewer
   * is going to each.
   */
  const viewer = await getViewer();
  const playerId =
    viewer.kind === "player"
      ? viewer.playerId
      : viewer.kind === "anonymous"
        ? null
        : ((await playerForUser(viewer.user.id))?.id ?? null);

  const followingRead = ahead(
    playerId && earlyId ? hasLocal(playerId, earlyId) : Promise.resolve(false),
  );
  const store = await publicStore(storeId, playerId);

  if (!store) notFound();

  /*
   * The two reads above asked by the id in the address, lowercased,
   * which is the store's own id. An address by handle had nothing to
   * ask by yet, so they are asked again by the id the store came back
   * with, the way they always were.
   */
  const sameId = store.storeId === earlyId;
  /* /s/<handle>: every link this page writes to itself. */
  const here = storePath(store);
  const [following, board, extras, homeId] = await Promise.all([
    sameId ? followingRead : playerId ? hasLocal(playerId, store.storeId) : false,
    sameId ? boardRead : storeBoard(store.storeId),
    /* Stats, regulars and posts: the tabs (2026-12-01). */
    storePageExtras(store.storeId, playerId),
    /* Your home store, yours alone (2026-12-24). */
    playerId ? homeStoreOf(playerId) : Promise.resolve(null),
  ]);
  /* What the live room is looking for, wants only and no clocks. */
  const peek =
    board?.liveNow && board.joinCode
      ? await storePeek(store.storeId, board.joinCode, [], true).catch(() => null)
      : null;

  const timeZone = store.timeZone;
  const lines = store.hours ? hoursLines(store.hours) : [];
  /* The case as one shelf, so the zoom swipes along it. */
  const shelf: ZoomCard[] = store.casePicks.map((pick) => ({
    imageUrl: pick.imageUrl,
    exactName: pick.cardName,
    cardNumber: pick.cardNumber,
  }));
  /* ONE answer to "is it open", for the header and About alike. */
  const status = openStatus(store.hours, timeZone);
  const stats = statItems({
    followers: extras.stats.followers,
    trades: extras.stats.trades,
    locals: extras.regulars.total,
  });
  /* Only with a name in it: a bare count is filler. */
  const locals = regularsParts(
    extras.regulars.faces.map((face) => face.displayName),
    extras.regulars.total,
  );
  /* What people in the room are looking for, and only that. */
  const wants = (peek?.cards ?? []).filter((card) => card.intent === "want");
  /* Posts first, unless the store has never posted (2026-12-01). */
  const first = firstStoreTab(extras.posts.length);
  /* Distance is left out: the page has no position without asking for
     one, and opening a store's page never asks (the app's silentCoords). */

  /* The page's own h1 is the store's name in the top row; inside the
     shell the shell already announces it, so the row steps down. */
  const content = (
    /* 16px from the screen's edges on a phone: the plain page's main
       has px-4, the shell px-2, so the shell's copy adds the rest. */
    <div className={cn("flex flex-col gap-5", playerId && "px-2 sm:px-0")}>
      <div className="flex flex-col gap-2">
        {/* The name with its mark, then Share and the dots: the app's
            bar. Home store lives behind the dots (2026-12-24). */}
        <StoreTopRow
          storeId={store.storeId}
          handle={store.handle}
          name={store.name}
          verified={store.verified}
          headingLevel={playerId ? "h2" : "h1"}
          homeable={playerId !== null && !store.unclaimed}
          home={homeId === store.storeId}
        />

        <StorePageHeader
          name={store.name}
          ultra={store.ultra}
          founding={false}
          unclaimed={store.unclaimed}
          description={store.description}
          city={store.city}
          region={store.region}
          placeHref={store.address ? directionsUrl(store.address, false) : null}
          status={status}
          logoUrl={store.logoUrl}
          stats={
            /* "1.2k Followers  312 Trades  84 Locals", only numbers worth saying. */
            <StatRow items={stats} />
          }
        >
          {/* Whose local it is, only with a name in it: faces only for
              people you already follow. */}
          {locals && (
            <LocalsRow
              faces={extras.regulars.faces.map((face) => ({
                id: face.playerId,
                name: face.displayName,
                avatarUrl: face.avatarUrl,
              }))}
              parts={locals}
            />
          )}

          {/* Follow and Message, equal; Share is in the top row. A
              guest's Follow starts sign-up and comes back here.
              Message (the store inbox, 2026-12-25) is for a claimed
              store; an unclaimed listing has nobody to answer, so it
              keeps Directions. Directions stays on the bio's place
              link and About's address row either way. */}
          <div className="flex gap-1.5">
            {playerId ? (
              <FollowStoreButton
                storeId={store.storeId}
                initial={following}
                size="action"
              />
            ) : (
              <Link
                href={`/signup?next=${encodeURIComponent(here)}`}
                className={cn(STORE_ACTION_BASE, STORE_ACTION_FILLED)}
              >
                Follow
              </Link>
            )}
            {store.messageable ? (
              <Link
                href={
                  viewer.kind === "anonymous"
                    ? `/login?next=${encodeURIComponent(`${here}/message`)}`
                    : `${here}/message`
                }
                className={cn(STORE_ACTION_BASE, STORE_ACTION_QUIET)}
              >
                {MESSAGE}
              </Link>
            ) : (
              store.address && (
                <a
                  href={directionsUrl(store.address, false)}
                  target="_blank"
                  rel="noreferrer"
                  className={cn(STORE_ACTION_BASE, STORE_ACTION_QUIET)}
                >
                  {DIRECTIONS}
                </a>
              )
            )}
          </div>
        </StorePageHeader>
      </div>

      {/* The room, while one is on: why walk in. From here, only what
          people there are looking for: no clocks, no headcount, no
          names (2026-12-01). */}
      {board?.liveNow && board.joinCode && (
        <LivePreview flareCount={peek?.flareCount ?? 0} wants={wants} />
      )}

      {/* Posts · Events · About (2026-12-24): the profile's own strip,
          swiped or tapped between, pinned as the page scrolls. */}
      <StorePageTabs
        initial={askedTab ?? first}
        first={first}
        panes={{
          posts: (
            <section className="flex flex-col">
              {extras.posts.length === 0 ? (
                <EmptyPane icon={Megaphone} text={NO_POSTS} />
              ) : (
                extras.posts.map((post) => (
                  <StorePostCard key={post.postId} item={post} quiet />
                ))
              )}
            </section>
          ),
          events: (
            <section>
              {store.upcoming.length === 0 ? (
                store.unclaimed ? (
                  <EmptyPane icon={CalendarDays} text="Nothing on the calendar." />
                ) : (
                  <EmptyPane
                    icon={CalendarDays}
                    text={STORE_NIGHTS_EMPTY}
                    hint={storeNightsEmptyHint(following)}
                  />
                )
              ) : (
                <ul>
                  {groupNights(store.upcoming, store.timeZone).map(
                    ({ night, every }) => (
                      <EventRow
                        key={night.eventId}
                        name={night.name}
                        startsAt={night.startsAt}
                        timeZone={timeZone}
                        every={every}
                        boardOpens={
                          !night.live && night.boardOpensAt
                            ? boardOpensLine(
                                { boardOpensAt: night.boardOpensAt },
                                store,
                              )
                            : null
                        }
                        live={night.live}
                      >
                        {/* One Going control everywhere (2026-12-01), compact
                          here: "N going ›" into Who's going, then I'll be
                          there or Going at the end. A guest's button signs
                          in first. The room itself opens in the app at the
                          store. */}
                        {night.phase !== null ? (
                          <NightGoing
                            compact
                            eventId={night.eventId}
                            code={night.joinCode ?? ""}
                            youGoing={night.youGoing}
                            goingCount={night.goingCount}
                            signInHref={
                              playerId
                                ? null
                                : `/login?next=${encodeURIComponent(`${here}?tab=events`)}`
                            }
                          />
                        ) : null}
                      </EventRow>
                    ),
                  )}
                </ul>
              )}
            </section>
          ),
          /* Off the strip while SHOWCASE_TAB_ENABLED is false; the pane
             comes back with it. */
          showcase: SHOWCASE_TAB_ENABLED ? (
            <section className="flex flex-col gap-3 pt-4">
              {store.casePicks.length === 0 ? (
                <EmptyPane icon={GalleryVerticalEnd} text={NO_SHOWCASE} />
              ) : (
                <>
                  <p className="text-[13px] text-text-muted">{SHOWCASE_HINT}</p>
                  <ul className="grid grid-cols-3 gap-3">
                    {store.casePicks.map((pick, index) => (
                      <li key={pick.cardId} className="flex min-w-0 flex-col gap-1">
                        <CardImageZoom
                          imageUrl={pick.imageUrl}
                          exactName={pick.cardName}
                          cardNumber={pick.cardNumber}
                          enabled={cardImagesEnabled()}
                          siblings={shelf}
                          position={index}
                          thumbClassName="w-full"
                          thumbSizes="(min-width: 672px) 210px, 33vw"
                        />
                        <p className="truncate text-[13px] font-semibold text-text-primary">
                          {pick.cardName}
                        </p>
                        <p className="truncate text-xs text-text-muted">
                          {pick.cardNumber}
                        </p>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </section>
          ) : null,
          about: (
            <section className="flex flex-col">
              {/* Never a blank pane: an unclaimed listing may have none of it. */}
              {!store.hours &&
                store.games.length === 0 &&
                !store.address &&
                !store.phone &&
                !store.website && <EmptyPane icon={MapPin} text={NOTHING_LISTED} />}

              {/* No description here: the bio above already says it. */}
              {store.hours && (
                <AboutGroup>
                  <div className="flex items-center justify-between gap-3">
                    <PaneHeading>Hours</PaneHeading>
                    {status && (
                      <p
                        className={cn(
                          "text-[13px]",
                          status.open ? "text-success" : "text-text-secondary",
                        )}
                      >
                        {status.line}
                      </p>
                    )}
                  </div>
                  <dl className="grid grid-cols-[minmax(92px,auto)_1fr] gap-x-3 gap-y-1 text-sm">
                    {lines.map((line) => (
                      <div key={line.days} className="contents">
                        <dt className="text-text-secondary">{line.days}</dt>
                        <dd className="text-text-primary">{line.hours}</dd>
                      </div>
                    ))}
                  </dl>
                </AboutGroup>
              )}

              {store.games.length > 0 && (
                <AboutGroup>
                  <PaneHeading>Games</PaneHeading>
                  <p className="text-sm text-text-secondary">
                    {store.games.map((game) => gameShortName(game)).join(" · ")}
                  </p>
                </AboutGroup>
              )}

              {(store.address || store.phone || store.website) && (
                <AboutGroup>
                  {store.address && (
                    <ContactRow
                      icon={<MapPin className="size-[18px]" aria-hidden />}
                      href={directionsUrl(store.address, false)}
                      text={store.address}
                      external
                    />
                  )}
                  {store.phone && (
                    <ContactRow
                      icon={<Phone className="size-[18px]" aria-hidden />}
                      href={`tel:${store.phone}`}
                      text={store.phone}
                    />
                  )}
                  {store.website && (
                    <ContactRow
                      icon={<Globe className="size-[18px]" aria-hidden />}
                      href={store.website}
                      text={siteHost(store.website)}
                      external
                    />
                  )}
                </AboutGroup>
              )}

              {store.verified && (
                <AboutGroup>
                  <p className="flex items-start gap-2 text-xs leading-[17px] text-text-muted">
                    <VerifiedMark className="mt-px size-3.5" />
                    <span className="flex-1">{VERIFIED_EXPLAINER}</span>
                  </p>
                </AboutGroup>
              )}
            </section>
          ),
        }}
      />

      {/* The one door for shop owners (2026-12-25): it opens straight
          on this shop. /s/<store>/claim still works and lands there. */}
      {store.unclaimed && (
        <div className="flex items-center gap-3 rounded-[var(--radius-card)] border border-border bg-elevated p-4">
          <p className="min-w-0 flex-1 text-sm font-semibold text-text-primary">
            {IS_THIS_YOURS}
          </p>
          <Link
            href={`${STORE_START_PATH}?claim=${store.storeId}`}
            className={buttonStyles("primary", "sm")}
          >
            {CLAIM_IT}
          </Link>
        </div>
      )}

      {/* Attribution travels with the record. Overture Places is a mix of
          licences, so the line comes from the source row rather than from
          a constant. */}
      {store.attribution && (
        <p className="text-xs text-text-muted">Listing data: {store.attribution}</p>
      )}
    </div>
  );

  if (playerId) {
    return <TabPageShell title={store.name}>{content}</TabPageShell>;
  }

  return (
    <main
      id="main"
      className="mx-auto flex min-h-dvh w-full max-w-2xl flex-col gap-4 px-4 pt-6 pb-16"
    >
      {/* What cardflare is, for somebody signed out; an operator with
          no player account sees the page without it. */}
      <JoinBar viewer={viewer} path={here} />
      {content}
    </main>
  );
}

/** An address, a number or a site: the whole row is the link. */
function ContactRow({
  icon,
  href,
  text,
  external = false,
}: {
  icon: ReactNode;
  href: string;
  text: string;
  external?: boolean;
}) {
  return (
    <a
      href={href}
      {...(external ? { target: "_blank", rel: "noreferrer nofollow" } : {})}
      className="flex min-h-9 items-center gap-3 rounded-[var(--radius-control)] text-[15px] text-text-primary hover:text-accent focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
    >
      <span className="shrink-0 text-text-muted">{icon}</span>
      <span className="min-w-0 flex-1 truncate">{text}</span>
    </a>
  );
}
