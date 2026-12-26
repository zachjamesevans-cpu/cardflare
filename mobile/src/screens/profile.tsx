import { Ionicons } from "@expo/vector-icons";
import { useTabReset } from "../tab-reset";
import { forgetMyFace, rememberMyFace } from "../my-face";
import { openComposer } from "../open-composer";
import { SHOP_ENABLED } from "../shop-enabled";
import { useNavigation, useFocusEffect } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Animated,
  ScrollView,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import type { StackParams } from "../../App";
import { BINDERS_EMPTY, BINDERS_EMPTY_HINT } from "../empty-copy";
import { cachedPlayerId, readCache, writeCache } from "../cache";
import { handleSeedFrom } from "../handle";
import {
  chooseUsername,
  type FollowedPlayer,
  friendlyError,
  getFollowers,
  getFollowing,
  getProfile,
  getTradeHistory,
  type Profile,
  signOut,
  storedAccessToken,
  type TradeHistory,
  type Wardrobe,
} from "../api";
import { BinderHighlights } from "../binder-highlights";
import { BinderList } from "../binder-list";
import { WornScene } from "../cosmetic-paint";
import { CreateBinderSheet } from "../create-binder-sheet";
import { PlayerAvatar } from "../player-avatar";
import { PeopleSheet } from "../people-sheet";
import { ProfileFlares, stillWanted } from "../profile-flares";
import { HeaderButton } from "../header";
import {
  clearLookMessage,
  lookLanded,
  usePendingLook,
  wearPending,
} from "../look-save";
import { ProfileHeader, ShareProfileIcon } from "../profile-header";
import { ProfileTour, useTourTarget } from "../tour";
import { HuntsPanel } from "../hunts-panel";
import {
  OWN_TABS,
  PROFILE_INSET,
  ProfileTabs,
  type ProfilePane,
  type ProfileTab,
} from "../profile-tabs";
import { CoverBanner } from "../showcase-zoom";
import { OwnShowcase } from "../showcase-grid";
import {
  LockedRows,
  TradeHistoryRow,
  TradeHistoryTotalsRow,
  TradeHistoryWall,
} from "../trade-history";
import {
  AsyncButton,
  Body,
  Button,
  Card,
  Input,
  Loading,
  Muted,
  Tap,
  Title,
} from "../ui";
import { useTabBarInset } from "../glass";
import { colors, gutter, radius, spacing } from "../theme";

/** How far the cover reaches: past the name and the Embers badge. */
const COVER_HEIGHT = 144;
/** How far the header sits down the card, so the picture straddles the cover's edge. */
const HEADER_TOP = 60;

/**
 * The Profile tab, which used to be Account.
 *
 * The founder's call, and it holds up: an account page is housekeeping,
 * and housekeeping is not somewhere anybody visits twice. This is who
 * you are as a trader, and what you are showing off.
 *
 * The profile IA round took the dashboard out of it. The founder: it
 * "feels cluttered and more like a management dashboard than a social
 * profile"; the fix is "a more Instagram-like information architecture
 * where important features are represented as clear destinations/icons
 * and users only see deeper information after tapping into them."
 *
 * The tabs round made those destinations slide in place. The founder,
 * with a recording of Instagram's profile: "The goal is to just have a
 * sliding animation between them that's click and doesn't go into a
 * full screen animation / loading screen so you can still access these
 * buttons." So under the header and the binders as a row of circles
 * sits a strip of six icon tabs, Flares, Hunts, Binders, Showcase,
 * Trades, Embers, and the section under the strip is a pane that
 * slides sideways when a tab is tapped or the pane is swiped. Nothing
 * navigates and nothing reloads; the strip stays on screen. Settings
 * is a screen rather than a section, so the cog is back top right
 * beside Share and the wand. Nothing below the panes. The website's
 * /profile is laid out the same, top to bottom.
 *
 * The balance is not in the header any more: the store, behind the
 * Embers pane's door, is where spending happens and where the number
 * lives. Lifetime earned stays on the badge, which is public.
 *
 * Guests see the honest pitch rather than a wall: the whole room loop
 * works without any of this, and always will.
 */
/**
 * What a profile looks like on disk between visits.
 *
 * The three pieces the screen paints with, and deliberately not
 * `following` — a follow list is small, fast, and the one thing on this
 * screen somebody might change from another device. It loads normally.
 */
interface CachedProfile {
  profile: Profile;
  wardrobe: Wardrobe | null;
  needsSetup: boolean;
}

export function ProfileScreen() {
  const tabInset = useTabBarInset();
  /* No navigator header on this tab: the cover runs up behind the
     status bar, so everything at the top steps down by its height. */
  const insets = useSafeAreaInsets();
  /* The scroll offset, which stretches the cover on a pull past the top. */
  const pull = useRef(new Animated.Value(0)).current;
  const navigation = useNavigation<NativeStackNavigationProp<StackParams>>();

  const [loaded, setProfile] = useState<Profile | null>(null);
  /*
   * A look Edit profile's Done is still saving, worn over what was read
   * so a read that beats the server cannot flash the old one back
   * (look-save.ts). When the save settles this screen reads again.
   */
  const look = usePendingLook();
  const profile = useMemo(
    () => (loaded ? wearPending(loaded, look.pending) : null),
    [loaded, look.pending],
  );
  /* Read inside `load`, which is a stable useCallback — its closure
     would otherwise hold whatever `profile` was at mount. */
  const profileRef = useRef<Profile | null>(null);
  const [wardrobe, setWardrobe] = useState<Wardrobe | null>(null);
  const [checked, setChecked] = useState(false);
  /* A fresh account finishes choosing a name before anything else -
     the website's /welcome, in place. */
  const [needsSetup, setNeedsSetup] = useState(false);
  /* A token exists but the profile fetch failed: say so WITH the error's
     name, never pretend the player is signed out. The generic version of
     this screen cost days of blind debugging; the named version makes a
     screenshot of the failure the diagnosis. Null = no failure. */
  const [loadFailed, setLoadFailed] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);


  /* Who you follow and who follows you - fetched with the profile,
     shown as People. */
  const [following, setFollowing] = useState<FollowedPlayer[]>([]);
  const [followers, setFollowers] = useState<FollowedPlayer[]>([]);

  /* The list open over the page: the followers or following number. */
  const [people, setPeople] = useState<"followers" | "following" | null>(null);
  /* Tapping Profile again: the top, the first section, nothing open
     over it (tab-reset.ts). The section row restarts with a new key. */
  const profileScroll = useRef<React.ComponentRef<typeof Animated.ScrollView>>(null);
  const [tabsKey, setTabsKey] = useState(0);
  useTabReset(() => {
    setPeople(null);
    setTabsKey((key) => key + 1);
    (profileScroll.current as unknown as ScrollView | null)?.scrollTo({ y: 0, animated: true });
  });

  /* The wand's two doors - your look, and the Embers shop - when open. */
  /* The profile tour's stops on this screen (tour.tsx). */
  const tourBinders = useTourTarget("profile", "binders");
  const tourShare = useTourTarget("profile", "share");
  const tourShop = useTourTarget("profile", "shop");
  const tourWand = useTourTarget("profile", "wand");

  /* The new-binder sheet, behind the "+" at the highlights row's end. */
  const [creatingBinder, setCreatingBinder] = useState(false);

  /* The trade history's counts and, for Pro, its three newest rows.
     Fetched the first time the Trades tab comes to the front, not
     with the profile: most visits never turn to it. Null until then;
     `failed` is the one honest line when the fetch did not land. */
  const [history, setHistory] = useState<TradeHistory | null>(null);
  const [historyFailed, setHistoryFailed] = useState(false);
  const historyAsked = useRef(false);
  const loadHistory = useCallback(async () => {
    try {
      const result = await getTradeHistory();
      setHistory(result.history);
      setHistoryFailed(false);
    } catch {
      setHistoryFailed(true);
    }
  }, []);
  const onTab = useCallback(
    (tab: ProfileTab) => {
      if (tab !== "trades" || historyAsked.current) return;
      historyAsked.current = true;
      void loadHistory();
    },
    [loadHistory],
  );

  /* The profile block's inside, measured, for the worn scene. */
  const [blockBox, setBlockBox] = useState({ w: 0, h: 0 });

  const load = useCallback(async () => {
    const token = await storedAccessToken();
    if (!token) {
      setProfile(null);
      setChecked(true);
      return;
    }
    try {
      const result = await getProfile();
      setProfile(result.profile);
      /* The tab bar's face follows what you wear (my-face.ts). */
      rememberMyFace(result.profile);
      setWardrobe(result.wardrobe);
      setNeedsSetup(result.needsSetup);
      setLoadFailed(null);

      /* Remembered for the next open. Written only after a load that
         worked, so the cache can only ever hold a profile that was
         real. See cache.ts. */
      void writeCache("profile", result.profile.playerId, {
        profile: result.profile,
        wardrobe: result.wardrobe,
        needsSetup: result.needsSetup,
      } satisfies CachedProfile);

      getFollowing()
        .then((people) => setFollowing(people.following))
        .catch(() => {});
      getFollowers()
        .then((people) => setFollowers(people.followers))
        .catch(() => {});
      /* Only once the Trades tab has asked for it; a profile re-read
         after a write keeps the rows honest without a fetch nobody
         is looking at. */
      if (historyAsked.current) void loadHistory();
    } catch (caught) {
      /*
       * A failed load no longer empties a screen that already has
       * something on it. Blanking a profile somebody can see because
       * the network blinked takes content away rather than adding it
       * late, which is the complaint in its worst form.
       */
      if (!profileRef.current) {
        setProfile(null);
        setLoadFailed(friendlyError(caught));
      }
    } finally {
      setChecked(true);
    }
  }, [loadHistory]);

  /*
   * Last visit's profile, painted before this one has loaded.
   *
   * The founder: "it takes a full 7 seconds to load the full profile,
   * such as card frames, effects, etc." The wardrobe is the heavy part
   * and it is also the part that almost never changes between two
   * visits, so it is exactly what a cache is for.
   *
   * Once, on first mount, and only if it wins the race with the
   * network — painting over something fresher would be worse than not
   * painting at all.
   */
  useEffect(() => {
    let live = true;

    void (async () => {
      if (!(await storedAccessToken())) return;

      const id = await cachedPlayerId();
      if (!id || !live) return;

      const cached = await readCache<CachedProfile>("profile", id);
      if (!cached || !live || profileRef.current) return;

      setProfile(cached.profile);
      setWardrobe(cached.wardrobe);
      setNeedsSetup(cached.needsSetup);
      setChecked(true);
    })();

    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    profileRef.current = profile;
  }, [profile]);

  /* A look save settled: read the truth. The saved look stays on until
     that read lands, so the old one never shows in between. */
  useEffect(() => {
    if (look.settled === 0) return;
    const round = look.settled;
    void load().then(() => lookLanded(round));
  }, [look.settled, load]);

  /* And say so if it did not take. */
  useEffect(() => {
    if (!look.failed) return;
    setMessage(look.failed);
    clearLookMessage();
  }, [look.failed]);

  useFocusEffect(
    useCallback(() => {
      let live = true;
      void (async () => {
        await load();
        if (!live) return;
      })();
      return () => {
        live = false;
      };
    }, [load]),
  );

  /* Picture, cover, name, handle, pronouns and bio are all edited on
     the Edit profile screen now (src/screens/edit-profile.tsx), the
     website's /profile/edit. The tab re-reads on focus, so whatever
     changed there is on screen by the time Back lands here. */

  const act = async (
    key: string,
    run: () => Promise<unknown>,
    said: string,
  ): Promise<boolean> => {
    setBusy(key);
    setMessage(null);
    try {
      await run();
      await load();
      setMessage(said);
      return true;
    } catch (caught) {
      setMessage(`That did not go through. ${friendlyError(caught)}`);
      return false;
    } finally {
      setBusy(null);
    }
  };

  if (!checked) {
    return <Loading />;
  }

  if (!profile && loadFailed) {
    return (
      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: gutter,
          paddingVertical: spacing(4),
          paddingTop: spacing(4) + insets.top,
          gap: spacing(4),
          /* Clear of the floating tab bar. */
          paddingBottom: spacing(4) + tabInset,
        }}
      >
        <Card>
          <Title>Signed in, but your profile could not load</Title>
          <Body>
            The connection to cardflare.gg did not go through. Check your signal and try
            again.
          </Body>
          <Muted>{loadFailed}</Muted>
          <AsyncButton
            label="Try again"
            pendingLabel="Retrying…"
            onPress={() => load()}
          />
          {/* The way out has to be reachable from the failed state too,
              or a dead session is a screen nobody can leave. */}
          <AsyncButton
            label="Sign out"
            pendingLabel="Signing out…"
            variant="secondary"
            onPress={() =>
              signOut().then(() => {
                forgetMyFace();
                setProfile(null);
                setWardrobe(null);
              })
            }
          />
        </Card>
      </ScrollView>
    );
  }

  if (profile && needsSetup) {
    return (
      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: gutter,
          paddingVertical: spacing(4),
          paddingTop: spacing(4) + insets.top,
          gap: spacing(4),
          /* Clear of the floating tab bar. */
          paddingBottom: spacing(4) + tabInset,
        }}
      >
        <Card>
          <Title>Pick your name</Title>
          <Body>
            This is the name people see next to everything you post. Spaces and capitals
            are fine, and it does not have to be unique.
          </Body>
          <NameField
            current={profile.displayName}
            busy={busy === "setup"}
            onSave={(name) =>
              act(
                "setup",
                /* The handle is derived here rather than asked for
                   twice: this screen is the fallback path for somebody
                   who reached the profile tab before finishing setup,
                   and the welcome flow is where both are chosen. It can
                   be changed in Settings straight after. */
                () => chooseUsername(name, handleSeedFrom(name)),
                "Welcome to cardflare.",
              )
            }
          />
          {message && <Muted>{message}</Muted>}
        </Card>
      </ScrollView>
    );
  }

  if (!profile) {
    return (
      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: gutter,
          paddingVertical: spacing(4),
          paddingTop: spacing(4) + insets.top,
          gap: spacing(4),
          /* Clear of the floating tab bar. */
          paddingBottom: spacing(4) + tabInset,
        }}
      >
        <Card>
          <Title>Have an account?</Title>
          <Body>
            Sign in and your profile follows you between stores: your picture, your
            Embers, and the cards you are showing off.
          </Body>
          <Button label="Sign in" onPress={() => navigation.navigate("SignIn")} />
        </Card>
        <Card>
          <Body>
            No account? Nothing changes. Scan any counter code and trade as a guest,
            same as always.
          </Body>
        </Card>
      </ScrollView>
    );
  }

  /* The Showcase, where the profile opens: your cards three across,
     each wearing its own border, holo and animation. A tap opens the
     Dress view; the "+" at the end adds one. Same as the website's. */
  const showcasePane = (
    <OwnShowcase
      cards={profile.showcase}
      equips={profile.equips}
      legacy={profile.equipped}
      limit={profile.showcaseLimit}
      playerId={profile.playerId}
      onChanged={() => void load()}
      onShop={SHOP_ENABLED ? () => navigation.navigate("Shop") : undefined}
    />
  );

  /* The trade history card's inside, as the website's card draws it:
     the three numbers, three recent rows and the door to the rest;
     locked, the faded rows and the Pro pitch. */
  const tradesPane = (
    <View style={{ gap: spacing(3) }}>
      {historyFailed && !history ? (
        <Muted>Your trade history could not be loaded. Try again in a moment.</Muted>
      ) : !history ? (
        /* Inline, not the full-screen spinner: the pane is as tall as
           its content, and a spinner built to fill a screen has none. */
        <View style={{ alignItems: "center", paddingVertical: spacing(4) }}>
          <ActivityIndicator color={colors.accent} />
        </View>
      ) : history.locked ? (
        <View style={{ gap: spacing(3) }}>
          <TradeHistoryTotalsRow totals={history.totals} />
          <View>
            <LockedRows count={3} />
            <TradeHistoryWall
              count={history.totals.trades}
              onGetPro={() => navigation.navigate("Pro")}
            />
          </View>
        </View>
      ) : history.trades.length === 0 ? (
        <Muted>Nothing traded yet. Confirm a trade in a room and it lands here.</Muted>
      ) : (
        <>
          <TradeHistoryTotalsRow totals={history.totals} />
          <View>
            {history.trades.slice(0, 3).map((trade, index, all) => (
              <TradeHistoryRow
                key={trade.id}
                trade={trade}
                compact
                last={index === all.length - 1}
                onOpenPartner={
                  trade.partnerPlayerId
                    ? () =>
                        navigation.navigate("PlayerProfile", {
                          playerId: trade.partnerPlayerId ?? "",
                        })
                    : undefined
                }
              />
            ))}
          </View>
          <Button
            label="See all"
            variant="secondary"
            onPress={() => navigation.navigate("TradeHistory")}
          />
        </>
      )}
    </View>
  );

  /* The Embers tile and the store's door, as they were on the old
     profile. One tile, the public number: lifetime earned, which only
     trades raise. What is left to spend is on the door, where
     spending happens. */
  const embersPane = (
    <View style={{ gap: spacing(3) }}>
      <View style={{ flexDirection: "row", gap: spacing(3) }}>
        <Stat
          label="Earned, all time"
          value={profile.embersEarned}
          note="Public. The number on your badge. Trades, turning up at your stores and grants raise it, and it never goes down."
        />
      </View>

      {/* The store lives on its own screen, same as the website: this
          is the door, wearing the one number a shopper decides with. */}
      <Tap
        onPress={() => navigation.navigate("Store")}
        style={{
          backgroundColor: colors.surface,
          borderColor: colors.border,
          borderWidth: 1,
          borderRadius: radius.card,
          padding: spacing(4),
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: spacing(2),
        }}
      >
        <View style={{ flex: 1, gap: spacing(1) }}>
          <Text style={{ color: colors.textPrimary, fontWeight: "600", fontSize: 15 }}>
            Embers shop
          </Text>
          <Muted>Frames, holo patterns and effects. Spend what you have earned.</Muted>
          {/* The second line answers the number beside it: where Embers
              to spend come from. The ledger's sources, every one of
              them (src/lib/players/ember-rules.ts, packs/repository.ts). */}
          <Muted>
            Embers to spend come from turning up at your stores, duplicate pack pulls
            and gifts.
          </Muted>
        </View>
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: spacing(1.5),
            borderRadius: 999,
            borderWidth: 1,
            borderColor: colors.border,
            backgroundColor: colors.elevated,
            paddingHorizontal: spacing(3),
            paddingVertical: spacing(1),
          }}
        >
          <Ionicons name="flame" size={13} color={colors.accent} />
          <Text style={{ color: colors.accent, fontWeight: "700", fontSize: 13 }}>
            {profile.embersBalance.toLocaleString()}
          </Text>
          <Text style={{ color: colors.textMuted, fontSize: 12 }}>to spend</Text>
        </View>
        <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
      </Tap>
    </View>
  );

  /* The six panes, in the strip's order. Every one draws from the
     profile already on screen; only Trades fetches, once, when it is
     first turned to. */
  const panes: ProfilePane[] = OWN_TABS.map((tab) => ({
    key: tab,
    content: (() => {
      switch (tab) {
        case "flares":
          /* The cards you are still looking for, three across, and
             nothing else: no list of posts above them (the founder: "it
             would literally just show cards im still actively looking
             for"), no found cards (those are in Trades' history), no
             offers (the TRADES binder is the standing for-trade list). */
          return (
            <ProfileFlares
              flares={stillWanted(profile.flares)}
              yours
              onPost={() => openComposer(navigation)}
            />
          );
        case "hunts":
          /* The panel the Hunts screen draws, with exactly its wiring:
             a row opens the hunt's own screen, "Add cards" lands in the
             composer with the hunt chosen by id, and every write inside
             asks for the truth again. */
          return (
            <HuntsPanel
              hunts={profile.hunts ?? []}
              limit={profile.huntLimit}
              yours
              bare
              onAdd={(huntId) =>
                openComposer(navigation, { hunt: huntId })
              }
              onOpen={(id) => navigation.navigate("Hunt", { huntId: id })}
              onChanged={() => void load()}
            />
          );
        case "binders":
          /* The Binders screen's tiles, "New binder" the last of them
             (2026-12-22). */
          return (
            <View style={{ gap: spacing(3) }}>
              {(profile.binders ?? []).length === 0 ? (
                /* What a binder is for and what filling one takes, above
                   the tile that starts one. Same two lines on the
                   Binders screen and on the website. */
                <View style={{ gap: spacing(1) }}>
                  <Muted>{BINDERS_EMPTY}</Muted>
                  <Muted>{BINDERS_EMPTY_HINT}</Muted>
                </View>
              ) : null}
              <BinderList
                binders={profile.binders ?? []}
                yours
                onOpen={(binderId) => navigation.navigate("Binder", { binderId })}
                onNew={() => setCreatingBinder(true)}
              />
            </View>
          );
        case "showcase":
          return showcasePane;
        case "trades":
          return tradesPane;
        case "embers":
          return embersPane;
      }
    })(),
  }));

  return (
    <Animated.ScrollView
      ref={profileScroll}
      onScroll={Animated.event([{ nativeEvent: { contentOffset: { y: pull } } }], {
        useNativeDriver: true,
      })}
      scrollEventThrottle={16}
      /* One colour from the header to the dock. The page used to be
         canvas black with the surface-coloured block floating in it,
         so a black band showed above the cover and another under the
         last row, behind the dock - the founder: "it doesn't feel
         native, there's a color gap at top and bottom". The scroll
         view is the block's colour now, overscroll included. */
      style={{ backgroundColor: colors.surface }}
      contentContainerStyle={{
        /* No gutter: the block runs to the screen's edges, the
           founder's "extend all the way over to the edges of the
           screen". Its rows keep their own inset. No top padding:
           the cover starts right under the header. */
        gap: spacing(4),
        /* Clear of the floating tab bar. */
        paddingBottom: spacing(4) + tabInset,
      }}
    >
      {/* Your own profile block, laid out exactly as View full profile
          shows anyone else - same cover, same picture, same numbers,
          same name and handle, same stops, same shelf, with Edit
          profile where they see Follow. The founder's rule: what you
          see is what they see. One block, no panels inside it: the
          founder, "fewer giant bordered boxes". */}
      {/* Full screen: no "Profile" bar above, so the block starts under
          the status bar and the cover reaches up behind it. The founder:
          "what if the profile block at the top of the screen was full
          screen and went all the way to the top?" Somebody else's
          profile keeps its back bar, and so its plain padding. */}
      <View
        style={{
          paddingTop: spacing(6) + insets.top,
          paddingBottom: spacing(4),
          gap: spacing(4),
          /* No overflow clip: the cover stretches up out of the block
             on a pull past the top. */
          backgroundColor: colors.surface,
        }}
        onLayout={(event) => {
          /* No border to step inside of: the block is the scene's box. */
          const { width, height } = event.nativeEvent.layout;
          setBlockBox({ w: width, h: height });
        }}
      >
        {/* The cover carries down behind the picture, the name and the
            badge, then fades into the block. No seam: the founder's
            mockup, and the same shape the website draws. */}
        <CoverBanner
          coverUrl={profile.coverUrl}
          height={COVER_HEIGHT + insets.top}
          fade
          corner={0}
          pull={pull}
        />

        {/* The worn profile effect, over the whole block: above the
            cover, below everything that can be tapped, exactly where
            the website's WornSceneLayer sits. Measured off the block;
            takes no touch. */}
        <WornScene
          scene={profile.equips?.scene ?? null}
          width={blockBox.w}
          height={blockBox.h}
          radius={0}
        />

        {/*
         * The block's three controls, riding its corner: Share, the
         * wand that dresses the profile, and the cog that opens
         * Settings. Same spots as the website. Settings is a screen,
         * not a section of the profile, so it lives up here and not in
         * the strip below.
         */}
        <View
          style={{
            position: "absolute",
            top: insets.top + spacing(1),
            right: spacing(1),
            flexDirection: "row",
          }}
        >
          {/* Share, the shop and the wand are stops on the profile tour
              (tour.tsx). */}
          <View ref={tourShare} collapsable={false}>
            <ShareProfileIcon playerId={profile.playerId} name={profile.displayName} />
          </View>
          {/* The Embers shop, its own icon again - the founder: "the
              embers shop should be its own icon along with the top
              right icons on profile". */}
          {SHOP_ENABLED ? (
            <View ref={tourShop} collapsable={false}>
              <HeaderButton
                icon="storefront-outline"
                label="Shop"
                onPress={() => navigation.navigate("Shop")}
              />
            </View>
          ) : null}
          {/* The wand: Edit profile, which holds what you wear now (its
              Look and Showcase tabs). Straight there, no menu. */}
          <View ref={tourWand} collapsable={false}>
            <HeaderButton
              icon="color-wand"
              label="Edit profile"
              onPress={() => navigation.navigate("EditProfile")}
            />
          </View>
          <HeaderButton
            icon="settings-outline"
            label="Settings"
            onPress={() => navigation.navigate("Settings")}
          />
        </View>

        {/*
         * No negative margin here, and that IS the fix.
         *
         * This carried `marginTop: 96 - 48 - (110 + spacing(2))` — minus
         * seventy pixels — left over from a layout where something 110
         * tall sat above it. The cover is `position: absolute` now, so
         * this column is the card's FIRST in-flow child: seventy pixels
         * up from a twenty-four pixel padding put the picture's top edge
         * forty-six pixels above the card, and the card clips its
         * overflow. Half of everybody's face was cut off.
         *
         * The block a player sees of somebody else never had the margin,
         * which is how the two drifted apart. They match again now,
         * which is the founder's own rule for this screen: what you see
         * is what they see.
         */}
        <View style={{ marginTop: HEADER_TOP, paddingHorizontal: PROFILE_INSET }}>
          <ProfileHeader
            avatar={
              /* Your own picture opens Edit profile, the way Instagram's
                 does - one of its two doors now (the wand is the other). */
              <Tap
                onPress={() => navigation.navigate("EditProfile")}
                accessibilityLabel="Edit profile"
              >
                <PlayerAvatar
                  displayName={profile.displayName}
                  seed={profile.playerId}
                  avatarUrl={profile.avatarUrl}
                  frame={profile.equipped.avatarFrame}
                  ring={profile.wear?.ring ?? null}
                  aura={profile.wear?.aura ?? null}
                  ringArt={profile.wear?.ringArt ?? null}
                  auraArt={profile.wear?.auraArt ?? null}
                  size={88}
                />
              </Tap>
            }
            name={profile.displayName}
            handle={profile.handle}
            pronouns={profile.pronouns ?? null}
            bio={profile.bio ?? null}
            equips={profile.equips ?? {}}
            embersEarned={profile.embersEarned}
            stats={profile.stats}
            organizerAt={profile.organizerAt}
            onFollowers={() => setPeople("followers")}
            onFollowing={() => setPeople("following")}
          />
        </View>

        {/* No Pro row here: the website's profile has none. The pitch
            lives in Customize and behind the animated-picture door. */}

        {/* Your binders as a row of circles in your order, the ones up
            for trade with the lime ring, and a dashed "+" at the end
            that starts a new one. Tap one and it opens. */}
        <View ref={tourBinders} collapsable={false}>
          <BinderHighlights
            binders={profile.binders ?? []}
            yours
            onOpen={(binderId) => navigation.navigate("Binder", { binderId })}
            onNew={() => setCreatingBinder(true)}
          />
        </View>

        {/* The strip and the panes under it: Flares, Hunts, Binders,
            Showcase, Trades, Embers. Everything that used to stack down
            this screen, then sat behind a row of doors, slides in place
            now; the header and the circles above stay put. */}
        <ProfileTabs key={tabsKey} panes={panes} onChange={onTab} />
        {/* A new player's first visit: four stops, once. */}
        <ProfileTour />
      </View>

      {message && (
        <View style={{ paddingHorizontal: PROFILE_INSET }}>
          <Muted>{message}</Muted>
        </View>
      )}

      {/* The list behind a tapped number, over the page - the founder:
          "a separate pop up", not a section at the bottom. */}
      <PeopleSheet
        which={people}
        people={people === "followers" ? followers : following}
        onClose={() => setPeople(null)}
        onOpen={(id) => {
          setPeople(null);
          navigation.navigate("PlayerProfile", { playerId: id });
        }}
      />

      {/* A new binder: name it, pick a cover, and it opens. The row
          re-reads on the way back, so the circle is there by then. */}
      <CreateBinderSheet
        visible={creatingBinder}
        onClose={() => setCreatingBinder(false)}
        onCreated={(binderId) => {
          setCreatingBinder(false);
          void load();
          navigation.navigate("Binder", { binderId });
        }}
      />

    </Animated.ScrollView>
  );
}

/** One number in a tile: the Embers pane's lifetime count. */
function Stat({
  label,
  value,
  note,
  accent = false,
}: {
  label: string;
  value: number;
  note: string;
  accent?: boolean;
}) {
  return (
    <View
      style={{
        flex: 1,
        borderRadius: radius.control,
        borderWidth: 1,
        borderColor: colors.border,
        backgroundColor: colors.elevated,
        padding: spacing(3),
        gap: spacing(1),
      }}
    >
      <Text
        style={{
          color: colors.textMuted,
          fontSize: 11,
          fontWeight: "600",
          letterSpacing: 0.6,
        }}
      >
        {label.toUpperCase()}
      </Text>
      <Text
        style={{
          color: accent ? colors.accent : colors.textPrimary,
          fontSize: 22,
          fontWeight: "700",
        }}
      >
        {value.toLocaleString()}
      </Text>
      <Text style={{ color: colors.textMuted, fontSize: 11 }}>{note}</Text>
    </View>
  );
}

export function NameField({
  current,
  busy,
  onSave,
}: {
  current: string;
  busy: boolean;
  onSave: (name: string) => void;
}) {
  const [value, setValue] = useState(current);

  return (
    <View style={{ gap: spacing(2) }}>
      <Input
        value={value}
        onChangeText={setValue}
        maxLength={40}
        autoCapitalize="words"
        placeholder="What people call you"
      />
      <Button
        label="Save"
        variant="secondary"
        busy={busy}
        disabled={value.trim().length === 0 || value.trim() === current}
        onPress={() => onSave(value.trim())}
      />
    </View>
  );
}

