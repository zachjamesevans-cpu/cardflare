import { Fragment } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Clock, Globe, MapPin, Navigation, Phone } from "lucide-react";

import { CardImageZoom, type ZoomCard } from "@/components/cards/card-image-zoom";
import { GoingButton } from "@/components/nights/going-button";
import { TabPageShell } from "@/components/players/tab-page-shell";
import { RoomTimers } from "@/components/event-hub/room-timers";
import { StorePostCard } from "@/components/feed/store-post-card";
import { PlayerAvatar } from "@/components/players/player-avatar";
import { FollowStoreButton } from "@/components/stores/follow-store-button";
import { StoreShareButton } from "@/components/stores/store-share-button";
import { StorePageHeader } from "@/components/stores/store-page-header";
import { buttonStyles } from "@/components/ui/button";
import { ahead } from "@/lib/ahead";
import { getViewer } from "@/lib/auth/session";
import { playerForUser } from "@/lib/players/accounts";
import { cardImagesEnabled } from "@/lib/cards/images";
import { STORE_NIGHTS_EMPTY, storeNightsEmptyHint } from "@/lib/copy/empty-copy";
import { gameShortName } from "@/lib/players/games-catalog";
import { hasLocal, storeBoard } from "@/lib/players/locals";
import { hoursLines, openNow } from "@/lib/stores/hours";
import { publicStore } from "@/lib/stores/public-profile";
import { storePageExtras } from "@/lib/stores/store-page-extras";
import {
  DIRECTIONS,
  directionsUrl,
  groupNights,
  isStoreTab,
  NO_POSTS,
  OPEN_TRADE_ROOM,
  PAST_EVENTS,
  regularsLine,
  statsLine,
  STORE_TABS,
  TRADE_ROOM_OPEN,
  type StoreTab,
} from "@/lib/stores/store-page-copy";
import { storePeek } from "@/lib/stores/store-peek";
import { cn } from "@/lib/cn";

export const metadata: Metadata = {
  title: "Store",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

/** "Sat, Oct 4, 7:00 PM", in the store's own clock. */
function nightLabel(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone,
  }).format(new Date(iso));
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
 * page: there is no tab bar to stand on yet.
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
  const tab: StoreTab = isStoreTab(asked) ? asked : "events";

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
  const [following, board, extras] = await Promise.all([
    sameId ? followingRead : playerId ? hasLocal(playerId, store.storeId) : false,
    sameId ? boardRead : storeBoard(store.storeId),
    /* Stats, regulars, past nights and posts: the tabs (2026-12-01). */
    storePageExtras(store.storeId, playerId),
  ]);
  /* The live room's clocks and how many are looking, for the strip. */
  const peek =
    board?.liveNow && board.joinCode
      ? await storePeek(store.storeId, board.joinCode, []).catch(() => null)
      : null;

  const lines = store.hours ? hoursLines(store.hours) : [];
  /* The case as one shelf, so the zoom swipes along it. */
  const shelf: ZoomCard[] = store.casePicks.map((pick) => ({
    imageUrl: pick.imageUrl,
    exactName: pick.cardName,
    cardNumber: pick.cardNumber,
  }));
  const open = store.hours ? openNow(store.hours, new Date(), store.timeZone) : null;

  const stats = statsLine(extras.stats);
  const regulars = regularsLine(
    extras.regulars.faces.map((face) => face.displayName),
    extras.regulars.total,
  );
  const tabHref = (id: StoreTab) =>
    `/s/${store.storeId}${id === "events" ? "" : `?tab=${id}`}`;

  /* The page's own h1 is the store's name in the header; inside the
     shell the shell already announces it, so the header steps down. */
  const content = (
    <>
      <StorePageHeader
        name={store.name}
        verified={store.verified}
        ultra={store.ultra}
        founding={store.founding}
        unclaimed={store.unclaimed}
        city={store.city}
        region={store.region}
        logoUrl={store.logoUrl}
        coverUrl={store.coverUrl}
        headingLevel={playerId ? "h2" : "h1"}
      >
        {/* "1.2k followers · 312 trades here", only numbers worth saying. */}
        {stats && <p className="text-sm text-text-muted">{stats}</p>}

        {/* Follow, Directions, Share. A guest's Follow starts sign-up. */}
        <div className="flex flex-wrap items-center gap-2">
          {playerId ? (
            <FollowStoreButton storeId={store.storeId} initial={following} />
          ) : (
            <Link
              href={`/signup?next=${encodeURIComponent(`/s/${store.storeId}`)}`}
              className={buttonStyles("primary", "sm")}
            >
              Follow
            </Link>
          )}
          {store.address && (
            <a
              href={directionsUrl(store.address, false)}
              target="_blank"
              rel="noreferrer"
              className={cn(buttonStyles("secondary", "sm"), "gap-1.5")}
            >
              <Navigation className="size-4" aria-hidden />
              {DIRECTIONS}
            </a>
          )}
          <StoreShareButton name={store.name} path={`/s/${store.storeId}`} />
        </div>
      </StorePageHeader>

      {/* The room, while one is on: its clocks, how many are looking for
          something, and the door. The banner's strip, on the page. */}
      {board?.liveNow && board.joinCode && (
        <section className="flex flex-col gap-3 rounded-[var(--radius-panel)] border border-accent bg-surface p-4">
          <div className="flex items-center gap-2">
            <span className="size-2 rounded-full bg-accent" aria-hidden />
            <h2 className="flex-1 font-bold text-text-primary">{TRADE_ROOM_OPEN}</h2>
            {peek && peek.flareCount > 0 && (
              <span className="text-sm text-text-muted">
                {peek.flareCount} looking for
              </span>
            )}
          </div>
          <RoomTimers initial={peek?.timers ?? []} code={board.joinCode} />
          <Link href={`/e/${board.joinCode}`} className={buttonStyles("primary", "md")}>
            {OPEN_TRADE_ROOM} →
          </Link>
        </section>
      )}

      {/* Events · Posts · About (2026-12-01), Events first. */}
      <nav
        aria-label="Store sections"
        className="flex gap-1 rounded-full border border-border bg-elevated p-1"
      >
        {STORE_TABS.map((entry) => (
          <Link
            key={entry.id}
            href={tabHref(entry.id)}
            scroll={false}
            aria-current={entry.id === tab ? "page" : undefined}
            className={cn(
              "flex-1 rounded-full py-2 text-center text-sm font-bold transition-colors",
              entry.id === tab
                ? "bg-accent text-accent-contrast"
                : "text-text-secondary hover:text-text-primary",
            )}
          >
            {entry.label}
          </Link>
        ))}
      </nav>

      {tab === "events" && (
        <section className="flex flex-col gap-3">
          {store.upcoming.length === 0 ? (
            store.unclaimed ? (
              <p className="text-sm text-text-muted">Nothing on the calendar.</p>
            ) : (
              <div className="flex flex-col gap-0.5 rounded-[var(--radius-panel)] border border-border bg-surface p-4 text-sm text-text-muted">
                <p>{STORE_NIGHTS_EMPTY}</p>
                <p>{storeNightsEmptyHint(following)}</p>
              </div>
            )
          ) : (
            groupNights(store.upcoming, store.timeZone).map(({ night, every }) => (
              <article
                key={night.eventId}
                className="flex flex-col gap-2 rounded-[var(--radius-panel)] border border-border bg-surface p-4"
              >
                <h3 className="font-bold text-text-primary">{night.name}</h3>
                <p className="text-sm text-text-muted">
                  {every
                    ? `${every} · next ${nightLabel(night.startsAt, store.timeZone)}`
                    : nightLabel(night.startsAt, store.timeZone)}
                </p>
                {!night.live && night.boardOpensAt && (
                  <p className="text-xs text-text-muted">
                    Board opens {nightLabel(night.boardOpensAt, store.timeZone)}
                  </p>
                )}
                <div className="flex flex-wrap items-center gap-3">
                  {night.live && night.joinCode ? (
                    <Link
                      href={`/e/${night.joinCode}`}
                      className={buttonStyles("primary", "sm")}
                    >
                      {OPEN_TRADE_ROOM}
                    </Link>
                  ) : (
                    <GoingButton
                      eventId={night.eventId}
                      youGoing={night.youGoing}
                      goingCount={night.goingCount}
                      signedIn={Boolean(playerId)}
                      next={
                        night.joinCode ? `/e/${night.joinCode}` : `/s/${store.storeId}`
                      }
                    />
                  )}
                  {night.joinCode && (
                    <Link
                      href={`/e/${night.joinCode}/going`}
                      className="text-sm font-bold text-accent hover:underline"
                    >
                      Who&rsquo;s going ›
                    </Link>
                  )}
                </div>
              </article>
            ))
          )}
          {extras.past.length > 0 && (
            <details className="text-sm text-text-muted">
              <summary className="cursor-pointer font-bold text-text-secondary">
                {PAST_EVENTS} ({extras.past.length})
              </summary>
              <ul className="mt-2 flex flex-col gap-1">
                {extras.past.map((night) => (
                  <li key={night.eventId}>
                    {night.name} · {nightLabel(night.startsAt, store.timeZone)}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </section>
      )}

      {tab === "posts" && (
        <section className="flex flex-col">
          {extras.posts.length === 0 ? (
            <p className="text-sm text-text-muted">{NO_POSTS}</p>
          ) : (
            extras.posts.map((post) => <StorePostCard key={post.postId} item={post} />)
          )}
        </section>
      )}

      {tab === "about" && (
        <section className="flex flex-col gap-3 rounded-[var(--radius-panel)] border border-border bg-surface p-4 text-sm text-text-secondary">
          {store.description && <p>{store.description}</p>}

          {lines.length > 0 && (
            <div className="flex items-start gap-2">
              <Clock className="mt-0.5 size-4 shrink-0 text-text-muted" aria-hidden />
              <div className="flex flex-col gap-0.5">
                <p className={open ? "font-semibold text-success" : "font-semibold"}>
                  {open ? "Open now" : "Closed now"}
                </p>
                <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5">
                  {lines.map((line) => (
                    <Fragment key={line.days}>
                      <dt className="text-text-primary">{line.days}</dt>
                      <dd>{line.hours}</dd>
                    </Fragment>
                  ))}
                </dl>
              </div>
            </div>
          )}

          {store.games.length > 0 && (
            <ul className="flex flex-wrap gap-1.5" aria-label="Games">
              {store.games.map((game) => (
                <li
                  key={game}
                  className="rounded-full border border-border bg-elevated px-2.5 py-0.5 text-xs font-medium text-text-secondary"
                >
                  {gameShortName(game)}
                </li>
              ))}
            </ul>
          )}

          {/* Regulars: faces only for people you already follow. */}
          {regulars && (
            <div className="flex items-center gap-2">
              <span className="flex -space-x-2">
                {extras.regulars.faces.slice(0, 4).map((face) => (
                  <PlayerAvatar
                    key={face.playerId}
                    displayName={face.displayName}
                    seed={face.playerId}
                    avatarUrl={face.avatarUrl}
                    size="sm"
                  />
                ))}
              </span>
              <span>{regulars}</span>
            </div>
          )}

          {store.casePicks.length > 0 && (
            <div className="flex flex-col gap-2">
              <p className="font-semibold text-text-primary">In the case this week</p>
              <ul className="flex gap-2 overflow-x-auto pb-1">
                {store.casePicks.map((pick, index) => (
                  <li key={pick.cardId} className="w-16 shrink-0">
                    <CardImageZoom
                      imageUrl={pick.imageUrl}
                      exactName={pick.cardName}
                      cardNumber={pick.cardNumber}
                      enabled={cardImagesEnabled()}
                      siblings={shelf}
                      position={index}
                    />
                  </li>
                ))}
              </ul>
            </div>
          )}

          {store.address && (
            <a
              href={directionsUrl(store.address, false)}
              target="_blank"
              rel="noreferrer"
              className="flex items-start gap-2 hover:text-text-primary"
            >
              <MapPin className="mt-0.5 size-4 shrink-0 text-text-muted" aria-hidden />
              {store.address}
            </a>
          )}
          {store.phone && (
            <p className="flex items-center gap-2">
              <Phone className="size-4 shrink-0 text-text-muted" aria-hidden />
              {store.phone}
            </p>
          )}
          {store.website && (
            <p className="flex items-center gap-2">
              <Globe className="size-4 shrink-0 text-text-muted" aria-hidden />
              <a
                href={store.website}
                rel="noreferrer nofollow"
                target="_blank"
                className="truncate text-accent"
              >
                {store.website}
              </a>
            </p>
          )}
          {store.verified && (
            <p className="text-xs text-text-muted">
              cardflare Verified means cardflare has confirmed that this profile is
              controlled by the listed business. It is not an endorsement or guarantee
              of the business.
            </p>
          )}
        </section>
      )}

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
      {content}
    </main>
  );
}
