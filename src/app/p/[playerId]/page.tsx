import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { BlockControls, BlockProvider } from "@/components/players/block-controls";
import { BlockedProfile } from "@/components/players/blocked-profile";
import { FollowButton } from "@/components/players/follow-button";
import { MessageButton } from "@/components/players/message-button";
import { PeopleList } from "@/components/players/people-list";
import { HuntsPanel } from "@/components/players/hunts-panel";
import { JoinBar } from "@/components/marketing/join-bar";
import { PROFILE_BLOCK, ProfileHeader } from "@/components/players/profile-header";
import { ProfileFlares } from "@/components/players/profile-flares";
import { ProfileTabs } from "@/components/players/profile-tabs";
import { profileTabFrom } from "@/lib/players/profile-tabs";
import { ProfileMenu } from "@/components/players/profile-menu";
import { ShareProfileButton } from "@/components/players/share-profile-button";
import { PlayerAvatar } from "@/components/players/player-avatar";
import { TabPageShell } from "@/components/players/tab-page-shell";
import { TradeBarFor, tradeBinderOf } from "@/components/players/trade-bar";
import { buttonStyles } from "@/components/ui/button";
import { getViewer } from "@/lib/auth/session";
import { cardImagesEnabled } from "@/lib/cards/images";
import { playerForUser } from "@/lib/players/accounts";
import { resolveEquipped } from "@/lib/players/cosmetics";
import { dressedEquipsFor, showcaseArtBySlug, wornArtFor } from "@/lib/players/equips";
import { HUNTS_ENABLED } from "@/lib/players/hunts-enabled";
import { TheirShowcase } from "@/components/players/showcase-shelf";
import { followState, listFollowers, listFollowing } from "@/lib/players/follows";
import { huntLimitFor } from "@/lib/players/hunts";
import { profileName, publicProfile } from "@/lib/players/profile";
import { blockState } from "@/lib/players/safety";
import { profileStats } from "@/lib/players/stats";
import { pageMeta } from "@/lib/page-meta";
import { siteUrl } from "@/lib/site";
import { WornSceneLayer } from "@/components/players/worn";
import { cn } from "@/lib/cn";
import { ProfileCover } from "@/components/players/profile-cover";
import { BinderHighlights } from "@/components/binder/binder-highlights";
import { BinderList } from "@/components/binder/binder-list";
import { CreateBinder } from "@/components/binder/create-binder";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ playerId: string }>;
}): Promise<Metadata> {
  const { playerId } = await params;
  /* The name alone: the page below reads the rest once. */
  const [viewer, name] = await Promise.all([getViewer(), profileName(playerId)]);
  const nobody: Metadata = { title: "Player", robots: { index: false, follow: false } };

  if (!name) return nobody;

  /* Somebody they blocked gets what a missing player gets, the tab's title
     included: the page below is a 404 for them. */
  if (viewer.kind === "player") {
    const block = await blockState(viewer.playerId, playerId);
    if (block.blockedBy && !block.blocked) return nobody;
  }

  /* The name and nothing more: no place, no address. Kept out of search by
     noindex, which only works because robots.txt lets the page be read. */
  return pageMeta(
    `/p/${playerId}`,
    name,
    `${name}'s showcase, binders and the cards they're looking for, on cardflare.`,
    { noindex: true, previewTitle: `${name} on cardflare` },
  );
}

export const dynamic = "force-dynamic";

/**
 * Somebody else's profile: the reason the showcase exists.
 *
 * A shelf nobody can look at is a shelf in a closed room, so a name in a
 * roster links here. What is on show is exactly the founder's public
 * half: the picture, the name, the lifetime Ember badge, the binders
 * they chose to show, and then the tabs that slide in place: the
 * cards they are proud of, wearing whatever they unlocked, first, and
 * the Flares they have up.
 *
 * What is NOT here is the spendable balance, and it is not here
 * structurally rather than by omission: `publicProfile` returns a type
 * with no field to put it in, so this page could not render it if it
 * tried. Nor are their trades, their settings, their collection, or
 * their email: none of that is a fact about a player, it is their
 * account. The strip draws Showcase and Flares for them (and Hunts,
 * while HUNTS_ENABLED is on) and never Trades or Embers.
 *
 * Anyone with the link can open it: Share profile hands the address to
 * people who may not have an account yet. A signed-out visitor sees
 * exactly what a room already shows and a Follow button that starts
 * sign-up, under the JoinBar that says what cardflare is.
 */
export default async function PublicProfilePage({
  params,
  searchParams,
}: {
  params: Promise<{ playerId: string }>;
  searchParams: Promise<{ tab?: string | string[] }>;
}) {
  const viewer = await getViewer();
  const [{ playerId }, { tab }] = await Promise.all([params, searchParams]);

  /* Open to anyone with the link: Share profile hands the address to
     people who may not have an account yet, and a 404 at the other end
     would be the wrong first impression. Nothing here is more than a
     room already shows. */
  /* The viewer's side of the follow relationship. Null hides the
     button: operators without a player account, and your own page.
     Read first, because the profile's binders are theirs to see or
     not, and say how many of their cards are on the viewer's hunts. */
  const me =
    viewer.kind === "player"
      ? viewer.playerId
      : viewer.kind === "anonymous"
        ? null
        : ((await playerForUser(viewer.user.id))?.id ?? null);

  /* A block hides the page both ways. Blocked BY them reads exactly as
     a missing player; the blocker sees the name, the Blocked chip and
     Unblock, and nothing else of theirs. The app does the same. */
  /* Read with the profile, not before it: neither needs the other, and
     the block still decides first what is shown. */
  const [block, profile] = await Promise.all([
    blockState(me, playerId),
    publicProfile(playerId, me),
  ]);
  if (block.blockedBy && !block.blocked) notFound();
  if (!profile) notFound();

  if (block.blocked) {
    return (
      <TabPageShell title={profile.displayName}>
        <BlockedProfile
          playerId={playerId}
          displayName={profile.displayName}
          avatarUrl={profile.avatarUrl}
          initial={block}
        />
      </TabPageShell>
    );
  }

  /* Somebody else's page, seen by an account: the only case with a
     Follow, a Message, a Report and a Block. */
  const other = Boolean(me && me !== playerId);
  const yours = me === playerId;
  /* What they wear and who they know, asked for together. */
  const [worn, dressed, follow, stats, followers, following] = await Promise.all([
    resolveEquipped(profile.equipped),
    dressedEquipsFor(playerId),
    other ? followState(me as string, playerId) : null,
    profileStats(playerId, me),
    listFollowers(playerId, me),
    listFollowing(playerId, me),
  ]);
  const [dressedArt, shelfArt] = await Promise.all([
    wornArtFor(dressed),
    /* The files behind every card's own picks, in one read. */
    showcaseArtBySlug([
      ...Object.values(dressed),
      ...profile.showcase.flatMap((card) => Object.values(card.dress)),
    ]),
  ]);
  const imagesEnabled = cardImagesEnabled();

  /* The Feed's chrome, not the console's: the wordmark with the Feed
     behind it and the tab bar below. The name is drawn once, by
     ProfileHeader, the same block the owner's page draws. */
  return (
    <TabPageShell title={profile.displayName}>
      {/* What cardflare is, for somebody signed out who was sent the
          link; nothing for an account. */}
      <JoinBar viewer={viewer} path={`/p/${playerId}`} wordmark={false} />
      <BlockProvider initial={block}>
        <div className={PROFILE_BLOCK}>
          <ProfileCover coverUrl={profile.coverUrl} short />
          <WornSceneLayer worn={dressed} rive={dressedArt} />

          {/* Share, top right over the cover: the same corner your own
                profile keeps its icons in. The three dots beside it
                hold Report and Block, for an account on somebody
                else's page. */}
          <div className="absolute top-3 right-3 z-10 flex gap-2">
            <ShareProfileButton
              url={`${siteUrl()}/p/${profile.playerId}`}
              title={`${profile.displayName} on cardflare`}
            />
            {other && <ProfileMenu playerId={playerId} name={profile.displayName} />}
          </div>

          {/* The same header the owner sees, with Follow where they
                have Edit profile. Share is a link anybody can open. */}
          <div className="relative mt-16">
            <ProfileHeader
              avatar={
                <PlayerAvatar
                  displayName={profile.displayName}
                  seed={profile.playerId}
                  avatarUrl={profile.avatarUrl}
                  frame={worn.avatarFrame}
                  ring={dressed.ring}
                  aura={dressed.aura}
                  ringArt={dressedArt.ring}
                  auraArt={dressedArt.aura}
                  className="size-20 text-2xl sm:size-24"
                />
              }
              name={profile.displayName}
              handle={profile.handle}
              worn={dressed}
              embersEarned={profile.embersEarned}
              stats={stats}
              organizerAt={profile.organizerAt}
              pronouns={profile.pronouns}
              bio={profile.bio}
              /* Their lists open too, as Instagram's do. The Trade
                   partners mark is theirs, not the viewer's. */
              people={{
                followers: <PeopleList people={followers} empty="Nobody yet." />,
                following: <PeopleList people={following} empty="Nobody yet." />,
              }}
              actions={
                <>
                  {follow ? (
                    /* Follow and Message, or the Blocked chip in their
                     place, or nothing at all when they blocked you. */
                    <BlockControls playerId={playerId}>
                      <FollowButton
                        playerId={playerId}
                        initial={follow}
                        className="flex-1 justify-center"
                      />
                      {/* Message, under the same condition as Follow: an
                        account looking at somebody else's page. The two
                        share the row. */}
                      <MessageButton playerId={playerId} className="flex-1" />
                    </BlockControls>
                  ) : viewer.kind === "anonymous" ? (
                    <Link
                      href={`/signup?next=${encodeURIComponent(`/p/${playerId}`)}`}
                      className={cn(buttonStyles("primary", "sm"), "flex-1")}
                    >
                      Follow
                    </Link>
                  ) : null}
                </>
              }
            />
          </div>

          {/* Their binders, the ones up for trade, in their order. Null
                when there is nothing to open: then there is no row. */}
          <BinderHighlights
            binders={profile.binders}
            yours={yours}
            base={`/p/${playerId}`}
          />

          {/* The sections, as tabs that slide in place under the
                strip: Showcase, then Flares. Never their trades or
                their Embers. */}
          <ProfileTabs
            yours={false}
            initial={profileTabFrom(tab, false)}
            panes={{
              /* Every Flare they have up, newest first. */
              flares: (
                <ProfileFlares
                  flares={profile.flares}
                  yours={yours}
                  imagesEnabled={imagesEnabled}
                  heading={false}
                  ownerName={profile.displayName}
                />
              ),
              /* Their hunts: one binder row each, saying what is left,
                 opening onto the hunt's own page where a visitor picks
                 the cards they have and offers them. */
              hunts: !HUNTS_ENABLED ? null : yours ? (
                <HuntsPanel
                  hunts={profile.hunts}
                  limit={huntLimitFor(profile.tier)}
                  yours
                />
              ) : (
                <HuntsPanel hunts={profile.hunts} />
              ),
              /* Only the binders they chose to show; a visitor whose
                 every door is shut reads so rather than nothing. */
              binders: (
                <div className="flex flex-col gap-3">
                  {yours && (
                    <div className="flex justify-end">
                      <CreateBinder trigger="button" />
                    </div>
                  )}
                  {profile.binders.length === 0 ? (
                    <p className="text-sm text-text-muted">No binders to open.</p>
                  ) : (
                    <BinderList
                      binders={profile.binders}
                      yours={yours}
                      base={`/p/${playerId}`}
                    />
                  )}
                </div>
              ),
              /* The Showcase, where their profile opens: their cards
                 three across, each wearing its own dressing. A tap
                 opens it full size and pages along the rest. */
              showcase: (
                <TheirShowcase
                  cards={profile.showcase}
                  equips={dressed}
                  art={shelfArt}
                  legacy={{ frame: worn.frame, holo: worn.holo, effect: worn.effect }}
                  imagesEnabled={imagesEnabled}
                />
              ),
            }}
          />
        </div>
      </BlockProvider>
      {/* Trade with them, pinned (2026-12-18): an account on somebody
          else's page, and a block already sent both ways off above. */}
      {other && (
        <Suspense fallback={null}>
          <TradeBarFor
            viewerId={me as string}
            playerId={profile.playerId}
            name={profile.displayName}
            binderId={tradeBinderOf(profile.binders)}
          />
        </Suspense>
      )}
    </TabPageShell>
  );
}
