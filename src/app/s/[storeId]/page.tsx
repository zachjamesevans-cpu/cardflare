import type { ReactNode } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  CalendarDays,
  ChevronRight,
  GalleryVerticalEnd,
  Globe,
  MapPin,
  Megaphone,
  Navigation,
  Phone,
  Users,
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
import { StoreShareButton } from "@/components/stores/store-share-button";
import { StorePageHeader } from "@/components/stores/store-page-header";
import {
  EmptyPane,
  EventRow,
  FaceStack,
  LivePreview,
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
import { HomeStoreToggle } from "@/components/stores/home-store-toggle";
import { hoursLines } from "@/lib/stores/hours";
import { publicStore } from "@/lib/stores/public-profile";
import { publicStoreName } from "@/lib/stores/store-name";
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
  regularsLine,
  SHOWCASE_HINT,
  statItems,
  firstStoreTab,
  VERIFIED_EXPLAINER,
  type StoreTab,
} from "@/lib/stores/store-page-copy";
import { storePeek } from "@/lib/stores/store-peek";
import { cn } from "@/lib/cn";

/** The shop's name in the tab and the link's preview; the page reads the rest. */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ storeId: string }>;
}): Promise<Metadata> {
  const { storeId } = await params;
  const name = await publicStoreName(storeId);
  if (!name) return { title: "Store", robots: { index: false, follow: false } };

  return pageMeta(
    `/s/${storeId}`,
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
 * A CLAIMED store's page is the player's profile shape without the
 * cosmetics: banner, logo, name, the games it runs, its hours with
 * whether it is open right now, and the next nights on its calendar.
 * The header is `StorePageHeader`, the same block the console's wizard
 * previews, so what the owner saw while setting it up is what a player
 * sees here.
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
  const askedTab: StoreTab | null = isStoreTab(asked) ? asked : null;

  /*
   * The store's board asks nothing of the viewer, so it is read while
   * the viewer is worked out, and whether they follow the shop is read
   * beside the store itself. Both are waited for below the 404
   * (`ahead`): for a store that is not there, or not published, the
   * page is still the 404 and nothing of either is drawn.
   */
  const boardRead = ahead(storeBoard(storeId));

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
    playerId ? hasLocal(playerId, storeId) : Promise.resolve(false),
  );
  const store = await publicStore(storeId, playerId);

  if (!store) notFound();

  /*
   * The two reads above asked by the id in the address, which is the
   * store's own id letter for letter unless the address spells it
   * another way (in capitals, say). Then they are asked again by the
   * id the store came back with, the way they always were.
   */
  const sameId = store.storeId === storeId;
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
  const regulars = regularsLine(
    extras.regulars.faces.map((face) => face.displayName),
    extras.regulars.total,
  );
  /* What people in the room are looking for, and only that. */
  const wants = (peek?.cards ?? []).filter((card) => card.intent === "want");
  /* Posts first, unless the store has never posted (2026-12-01). */
  const first = firstStoreTab(extras.posts.length);
  /* Distance is left out: the page has no position without asking for
     one, and opening a store's page never asks (the app's silentCoords). */

  /* The page's own h1 is the store's name in the header; inside the
     shell the shell already announces it, so the header steps down. */
  const content = (
    <>
      <StorePageHeader
        name={store.name}
        verified={store.verified}
        ultra={store.ultra}
        founding={false}
        unclaimed={store.unclaimed}
        city={store.city}
        region={store.region}
        status={status}
        logoUrl={store.logoUrl}
        coverUrl={store.coverUrl}
        headingLevel={playerId ? "h2" : "h1"}
        edges={playerId ? "shell" : "page"}
      >
        {/* "1.2k Followers  312 Trades  84 Locals", only numbers worth saying. */}
        <StatRow items={stats} />

        {/* Follow · Directions · Share, one row (2026-12-24). A guest's
            Follow starts sign-up and comes back here. */}
        <div className="flex gap-2">
          {playerId ? (
            <FollowStoreButton
              storeId={store.storeId}
              initial={following}
              size="action"
            />
          ) : (
            <Link
              href={`/signup?next=${encodeURIComponent(`/s/${store.storeId}`)}`}
              className={cn(STORE_ACTION_BASE, STORE_ACTION_FILLED)}
            >
              Follow
            </Link>
          )}
          {store.address && (
            <a
              href={directionsUrl(store.address, false)}
              target="_blank"
              rel="noreferrer"
              className={cn(STORE_ACTION_BASE, STORE_ACTION_QUIET)}
            >
              <Navigation className="size-4" aria-hidden />
              {DIRECTIONS}
            </a>
          )}
          <StoreShareButton
            name={store.name}
            path={`/s/${store.storeId}`}
            size="action"
          />
        </div>

        {/* The people who call it home (2026-12-24): faces only for
            people you already follow. */}
        {regulars && (
          <div className="flex items-center gap-2.5">
            {extras.regulars.faces.length > 0 ? (
              <FaceStack
                faces={extras.regulars.faces.map((face) => ({
                  id: face.playerId,
                  name: face.displayName,
                  avatarUrl: face.avatarUrl,
                }))}
              />
            ) : (
              <Users className="size-[18px] shrink-0 text-text-muted" aria-hidden />
            )}
            <p className="flex-1 text-sm text-text-secondary">{regulars}</p>
          </div>
        )}
        {/* Your home store, apart from following; signed in only. */}
        {playerId && !store.unclaimed ? (
          <HomeStoreToggle
            key={`${store.storeId}:${homeId === store.storeId}`}
            storeId={store.storeId}
            initial={homeId === store.storeId}
          />
        ) : null}
      </StorePageHeader>

      {/* The room, while one is on: why walk in. From here, only what
          people there are looking for: no clocks, no headcount, no
          names (2026-12-01). */}
      {board?.liveNow && board.joinCode && (
        <LivePreview
          storeName={store.name}
          flareCount={peek?.flareCount ?? 0}
          wants={wants}
        />
      )}

      {/* Posts · Events · Showcase · About (2026-12-24): the profile's
          own strip, swiped or tapped between. */}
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
                  <StorePostCard key={post.postId} item={post} />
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
                        when={
                          every
                            ? `${every} · ${timeLabel(night.startsAt, timeZone)}`
                            : nightLabel(night.startsAt, timeZone)
                        }
                        next={
                          every ? `Next ${dayLabel(night.startsAt, timeZone)}` : null
                        }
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
                        {/* One Going control everywhere (2026-12-01): I'll be
                          there, then Going, and "N going ›" into Who's going.
                          The room itself opens in the app at the store. */}
                        {night.phase !== null && playerId ? (
                          <NightGoing
                            eventId={night.eventId}
                            code={night.joinCode ?? ""}
                            youGoing={night.youGoing}
                            goingCount={night.goingCount}
                          />
                        ) : night.phase !== null ? (
                          <Link
                            href={`/login?next=${encodeURIComponent(`/s/${store.storeId}?tab=events`)}`}
                            className={buttonStyles("primary", "sm")}
                          >
                            I&rsquo;ll be there
                          </Link>
                        ) : null}
                      </EventRow>
                    ),
                  )}
                </ul>
              )}
            </section>
          ),
          showcase: (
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
          ),
          about: (
            <section className="flex flex-col gap-6 pt-4">
              {store.description && (
                <p className="text-[15px] leading-[22px] text-text-primary">
                  {store.description}
                </p>
              )}

              {store.hours && (
                <div className="flex flex-col gap-2">
                  <div className="flex items-center justify-between gap-3">
                    <PaneHeading>Hours</PaneHeading>
                    {status && (
                      <p
                        className={cn(
                          "text-sm font-semibold",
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
                        <dt className="text-text-primary">{line.days}</dt>
                        <dd className="text-text-secondary">{line.hours}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
              )}

              {store.games.length > 0 && (
                <div className="flex flex-col gap-2">
                  <PaneHeading>Games</PaneHeading>
                  <p className="text-sm text-text-secondary">
                    {store.games.map((game) => gameShortName(game)).join(" · ")}
                  </p>
                </div>
              )}

              {(store.address || store.phone || store.website) && (
                <div className="flex flex-col gap-1">
                  <PaneHeading>Contact</PaneHeading>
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
                </div>
              )}

              {store.verified && (
                <p className="flex items-start gap-2 text-xs leading-[17px] text-text-muted">
                  <VerifiedMark className="mt-px size-3.5" />
                  <span className="flex-1">{VERIFIED_EXPLAINER}</span>
                </p>
              )}

              {/* Never a blank pane: an unclaimed listing may have none of it. */}
              {!store.description &&
                !store.hours &&
                store.games.length === 0 &&
                !store.address &&
                !store.phone &&
                !store.website &&
                !store.verified && <EmptyPane icon={MapPin} text={NOTHING_LISTED} />}
            </section>
          ),
        }}
      />

      {store.unclaimed && (
        <div className="flex flex-col gap-2 rounded-lg border border-border bg-elevated p-4">
          <p className="text-sm font-semibold text-text-primary">
            Own or manage this store?
          </p>
          <p className="text-xs text-text-muted">
            Claiming lets you keep the details right and run rooms from your own counter
            code. cardflare confirms ownership before anything changes.
          </p>
          <Link
            href={`/s/${store.storeId}/claim`}
            className={buttonStyles("secondary", "sm")}
          >
            Claim this store
          </Link>
        </div>
      )}

      {/* Attribution travels with the record. Overture Places is a mix of
          licences, so the line comes from the source row rather than from
          a constant. */}
      {store.attribution && (
        <p className="text-xs text-text-muted">Listing data: {store.attribution}</p>
      )}
    </>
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
      <JoinBar viewer={viewer} path={`/s/${store.storeId}`} />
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
      className="flex min-h-10 items-center gap-3 text-[15px] text-text-primary hover:text-accent"
    >
      <span className="shrink-0 text-text-muted">{icon}</span>
      <span className="min-w-0 flex-1 truncate">{text}</span>
      <ChevronRight className="size-4 shrink-0 text-text-muted" aria-hidden />
    </a>
  );
}
