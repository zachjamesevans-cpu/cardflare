import { Ionicons } from "@expo/vector-icons";
import { useNavigation, useRoute, type RouteProp } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useEffect, useRef, useState } from "react";
import { Image as ExpoImage } from "expo-image";
import {
  ActivityIndicator,
  Animated,
  Modal,
  Pressable,
  ScrollView,
  Text,
  View,
} from "react-native";

import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { StackParams } from "../../App";
import { ActionSheet, DotsButton, SheetBackdrop } from "../action-menu";
import {
  ApiError,
  blockPlayer,
  getPlayerPeople,
  openDirectThread,
  peekPlayer,
  serverMessage,
  storedAccessToken,
  unblockPlayer,
  type FollowedPlayer,
  type PeekProfile,
} from "../api";
import { BinderHighlights } from "../binder-highlights";
import { BinderList } from "../binder-list";
import { WornScene } from "../cosmetic-paint";
import { FollowButton } from "../follow-button";
import { TradeBar } from "../trade-bar";
import { formatHandle } from "../handle";
import { HuntsPanel } from "../hunts-panel";
import { PeopleSheet } from "../people-sheet";
import { PlayerAvatar } from "../player-avatar";
import { ProfileFlares, stillWanted } from "../profile-flares";
import {
  ProfileActionButton,
  ProfileHeader,
  ShareProfileIcon,
} from "../profile-header";
import {
  PROFILE_INSET,
  ProfileTabs,
  THEIR_TABS,
  type ProfilePane,
} from "../profile-tabs";
import { ReportSheet, type ReportTarget } from "../report-sheet";
import { CoverBanner } from "../showcase-zoom";
import { TheirShowcase } from "../showcase-grid";
import { Body, Button, Card, ErrorLine, Loading, Muted, Tap } from "../ui";
import { readCache, writeCache } from "../cache";
import { colors, gutter, radius, spacing } from "../theme";

/** The header's banner: a strip the picture overlaps, the website's short cover. */
const COVER_HEIGHT = 144;
/** How far the header sits down the card, so the picture straddles the cover's edge. */
const HEADER_TOP = 60;

/**
 * Somebody else's profile, the full page — where the popup's "View full
 * profile" lands. One block, the layout the website uses and your own
 * profile shares: their cover as a strip with the picture overlapping
 * it, the three numbers beside the picture, the name and handle under,
 * Follow and Message, their binders as a row of circles, then a strip
 * of icon tabs, Showcase then Flares, with the
 * section under it sliding in place when a tab is tapped or the pane
 * is swiped. Tapping a card opens the standard full view. The server
 * builds this from a type with no balance field, so this screen could
 * not leak one.
 *
 * The profile IA round took the hunts panel and the binder panel off
 * the page; the tabs round brought them back as panes under the strip,
 * the way Instagram's profile keeps its header while the grid slides.
 * Never their trades, their Embers or their settings. What you see of
 * them is what they see of you, minus the controls only an owner gets.
 */
/** Under "You blocked …"; the website's BlockedProfile says the same. */
const BLOCKED_LINE = "You won't see each other's posts or messages.";

/* How long the shelf waits for its art before showing what it has. */
const WARM_MS = 700;

export function PlayerProfileScreen() {
  const route = useRoute<RouteProp<StackParams, "PlayerProfile">>();
  const navigation = useNavigation<NativeStackNavigationProp<StackParams>>();
  const { playerId } = route.params;
  /* The scroll offset, which stretches the cover on a pull past the top. */
  const pull = useRef(new Animated.Value(0)).current;

  const [profile, setProfile] = useState<PeekProfile | null>(null);
  const [failed, setFailed] = useState(false);
  /* A guest sees Follow too; theirs starts sign-up, the website's
     Follow link for a visitor without an account. */
  const [guest, setGuest] = useState(false);
  /* Their lists, fetched the first time a number is tapped. */
  const [people, setPeople] = useState<"followers" | "following" | null>(null);
  const [lists, setLists] = useState<{
    followers: FollowedPlayer[];
    following: FollowedPlayer[];
  } | null>(null);

  const openPeople = (which: "followers" | "following") => {
    setPeople(which);
    if (!lists) {
      getPlayerPeople(playerId)
        .then(setLists)
        .catch(() => setLists({ followers: [], following: [] }));
    }
  };

  useEffect(() => {
    let live = true;
    storedAccessToken()
      .then((token) => {
        if (live) setGuest(!token);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);

  /* The header names who this is once it is known: "@kaito", not
     "Player". Until then the route's own title stands. */
  const handle = profile?.handle;
  useEffect(() => {
    if (handle) navigation.setOptions({ title: formatHandle(handle) });
  }, [handle, navigation]);
  /*
   * Full screen once there is a profile to show, as your own runs: the
   * cover goes up behind the status bar and a round back button rides
   * it. The founder: "should do the same when looking at someone
   * else's profile". While it loads or fails, the bar and its back
   * arrow stay, so there is always a way out.
   */
  const insets = useSafeAreaInsets();
  /* Declared here, used by `shown`: a hidden profile is not shown, even
     when the profile itself is still in hand from before the block. */
  const [hidden, setHidden] = useState<"blocked" | "gone" | null>(null);
  const shown = profile !== null && hidden === null;
  useEffect(() => {
    navigation.setOptions({ headerShown: !shown });
  }, [shown, navigation]);
  /*
   * Message, beside Follow. The founder: "I should be able to go on
   * someone's profile and message them directly about anything." The
   * server opens (or finds) the one direct conversation between the
   * two of you and the thread screen is the composer; a refusal comes
   * back in the server's words and sits under the buttons.
   */
  const [messaging, setMessaging] = useState(false);
  const [messageError, setMessageError] = useState<string | null>(null);
  /** `draft`: words to start with, from "Ask what they're after". */
  const message = async (draft?: string) => {
    if (messaging) return;
    setMessaging(true);
    setMessageError(null);
    try {
      const result = await openDirectThread(playerId);
      if (result.ok && result.threadId) {
        navigation.navigate("LocalThread", { threadId: result.threadId, draft });
        return;
      }
      setMessageError(result.message ?? "Could not start the conversation.");
    } catch (caught) {
      setMessageError(serverMessage(caught) ?? "Could not start the conversation.");
    } finally {
      setMessaging(false);
    }
  };

  /*
   * Report and block, behind the three dots beside Share. A block is
   * two steps (the sheet, then the confirm) and quiet: the other
   * person is never told. Once made, Follow and Message give way to a
   * "Blocked" chip and Unblock. When THEY blocked you, the buttons go
   * and nothing says why. The website's profile menu does the same.
   */
  const [menu, setMenu] = useState(false);
  const [report, setReport] = useState<ReportTarget | null>(null);
  const [confirmBlock, setConfirmBlock] = useState(false);
  /* Null until a block or unblock has been made here; the server's
     word from `peekPlayer` stands until then. */
  const [blockedHere, setBlockedHere] = useState<boolean | null>(null);
  const [blockError, setBlockError] = useState<string | null>(null);
  /*
   * A block hides the profile both ways, as the website's does. The
   * server answers 404 for it: "blocked" when YOU blocked them (the
   * screen offers Unblock and nothing else), and the plain not-found
   * when they blocked you, so it reads exactly as a missing player.
   */
  const [reload, setReload] = useState(0);
  const setBlock = async (next: boolean) => {
    setBlockError(null);
    try {
      await (next ? blockPlayer(playerId) : unblockPlayer(playerId));
      setBlockedHere(next);
      if (next) {
        setHidden("blocked");
      } else if (hidden) {
        setHidden(null);
        setProfile(null);
        setReload((count) => count + 1);
      }
    } catch (caught) {
      setBlockError(
        serverMessage(caught) ??
          (next
            ? "Could not block them right now."
            : "Could not unblock them right now."),
      );
    }
  };

  /* Cards render together once their art is warm, not one by one. */
  const [shelfReady, setShelfReady] = useState(false);
  /* The profile block's inside, measured, for the worn scene. */
  const [blockBox, setBlockBox] = useState({ w: 0, h: 0 });

  useEffect(() => {
    let live = true;
    /*
     * THE LAST LOOK, FIRST. A profile seen before is painted from the
     * cache the instant the screen opens, and the fresh one lands over
     * it. The founder: "when clicking a profile... it just feels like it
     * takes a second too long." The second was the network, and a
     * repeat visit no longer waits for it.
     */
    void readCache<PeekProfile>("peek", playerId).then((cached) => {
      if (live && cached) {
        setProfile((current) => current ?? cached);
        setShelfReady(true);
      }
    });
    peekPlayer(playerId)
      .then(async (result) => {
        if (!live) return;
        setProfile(result);
        void writeCache("peek", playerId, result);

        /* Warm the shelf's art so the cards land together, but only
           briefly: cached art is instant, and the rest fades in. Into
           expo-image's cache, the one the cards are drawn from
           (remote-image.tsx); React Native's own prefetch filled a
           cache nothing here reads, so the wait warmed nothing. */
        const warm = Promise.all(
          result.showcase.map((entry) =>
            entry.imageUrl
              ? ExpoImage.prefetch(entry.imageUrl, "memory-disk").catch(() => false)
              : null,
          ),
        );
        await Promise.race([warm, new Promise((done) => setTimeout(done, WARM_MS))]);
        if (live) setShelfReady(true);
      })
      .catch((caught) => {
        if (!live) return;
        if (caught instanceof ApiError && caught.status === 404) {
          setHidden(caught.code === "blocked" ? "blocked" : "gone");
          return;
        }
        setFailed(true);
      });
    return () => {
      live = false;
    };
  }, [playerId, reload]);

  if (hidden === "blocked") {
    /*
     * Nothing of the profile, from the top. Build 120 kept the
     * full-screen profile's chrome (no header, content under the status
     * bar) after a block, so slivers of the page sat past the screen's
     * edges with Unblock below them. Now the header comes back (see
     * `shown`), and this is a fresh, fixed-width column: their picture
     * dimmed, one line saying what you did, one muted line, Unblock.
     * The website's /p/[id] draws the same block.
     */
    const name = profile?.displayName ?? null;
    return (
      <View
        style={{
          flex: 1,
          width: "100%",
          overflow: "hidden",
          alignItems: "center",
          justifyContent: "center",
          paddingHorizontal: gutter,
          paddingBottom: spacing(10),
          gap: spacing(3),
        }}
      >
        {profile ? (
          <PlayerAvatar
            displayName={profile.displayName}
            seed={profile.playerId}
            avatarUrl={profile.avatarUrl}
            size={88}
            dimmed
          />
        ) : null}
        <Text
          numberOfLines={2}
          style={{
            color: colors.textPrimary,
            fontSize: 18,
            fontWeight: "700",
            textAlign: "center",
          }}
        >
          {name ? `You blocked ${name}` : "You blocked this player"}
        </Text>
        <Text style={{ color: colors.textMuted, fontSize: 14, textAlign: "center" }}>
          {BLOCKED_LINE}
        </Text>
        <View style={{ width: "100%", maxWidth: 320 }}>
          <Button
            label="Unblock"
            variant="secondary"
            onPress={() => void setBlock(false)}
          />
        </View>
        <ErrorLine message={blockError} />
      </View>
    );
  }

  if (hidden) {
    return (
      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: gutter,
          paddingVertical: spacing(4),
          gap: spacing(3),
        }}
      >
        <Card>
          <Body>This profile is unavailable.</Body>
        </Card>
      </ScrollView>
    );
  }

  if (failed) {
    return (
      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: gutter,
          paddingVertical: spacing(4),
        }}
      >
        <Card>
          <Body>Could not load this profile right now. Try again in a moment.</Body>
        </Card>
      </ScrollView>
    );
  }

  if (!profile) {
    return <Loading />;
  }

  /* Somebody else's profile, seen signed in: the only case with a
     relationship to act on. A guest can follow (by signing up) but has
     no account to report or block from, and your own profile has
     nobody to report. An older server sends neither flag. */
  const other = !guest && profile.follow !== null;
  const blocked = blockedHere ?? profile.blocked ?? false;
  const blockedBy = profile.blockedBy ?? false;
  const menuItems = other
    ? [
        {
          key: "report",
          label: "Report",
          icon: "flag-outline" as const,
          onPress: () => setReport({ kind: "player", targetId: profile.playerId }),
        },
        blocked
          ? {
              key: "unblock",
              label: "Unblock",
              icon: "lock-open-outline" as const,
              onPress: () => void setBlock(false),
            }
          : {
              key: "block",
              label: "Block",
              icon: "ban-outline" as const,
              onPress: () => setConfirmBlock(true),
            },
      ]
    : null;

  /* The Showcase, where their profile opens: their cards three
     across, each in its own dressing; a tap opens it full size. Cards
     render together once their art is warm, not one by one. */
  const showcasePane = !shelfReady && profile.showcase.length > 0 ? (
    <View style={{ flexDirection: "row", alignItems: "center", gap: spacing(2) }}>
      <ActivityIndicator color={colors.accent} size="small" />
      <Muted>Loading showcase…</Muted>
    </View>
  ) : (
    <TheirShowcase
      cards={profile.showcase}
      equips={profile.equips}
      legacy={{ frame: null, holo: null, effect: profile.effect }}
    />
  );

  /* The four panes, in the strip's order, all drawn from the profile
     already on screen. */
  const panes: ProfilePane[] = THEIR_TABS.map((tab) => ({
    key: tab,
    content: (() => {
      switch (tab) {
        case "flares":
          /* Every Flare they have up, newest first, three across. */
          return (
            <ProfileFlares
              flares={stillWanted(profile.flares)}
              yours={false}
              ownerName={profile.displayName}
              /* An empty grid says what to do next: ask, if you follow
                 them (Message is already up top; this one starts the
                 conversation for you), or follow, if you do not. */
              following={profile.follow?.following ?? false}
              onAsk={() => void message("What are you hunting for right now?")}
              followButton={
                profile.follow ? (
                  <FollowButton
                    playerId={profile.playerId}
                    initial={profile.follow}
                    fill
                  />
                ) : undefined
              }
            />
          );
        case "hunts":
          /* The panel the Hunts screen draws for a visitor: a row opens
             the hunt's own screen. */
          return (
            <HuntsPanel
              hunts={profile.hunts ?? []}
              ownerName={profile.displayName}
              onOpen={(id) => navigation.navigate("Hunt", { huntId: id })}
            />
          );
        case "binders":
          /* The Binders screen's rows: only the ones you may open. */
          return (profile.binders ?? []).length === 0 ? (
            <Muted>No binders to open.</Muted>
          ) : (
            <BinderList
              binders={profile.binders ?? []}
              yours={false}
              onOpen={(binderId) =>
                navigation.navigate("Binder", { playerId, binderId })
              }
            />
          );
        default:
          return showcasePane;
      }
    })(),
  }));

  return (
    <View style={{ flex: 1, backgroundColor: colors.surface }}>
    <Animated.ScrollView
      onScroll={Animated.event([{ nativeEvent: { contentOffset: { y: pull } } }], {
        useNativeDriver: true,
      })}
      scrollEventThrottle={16}
      /* One colour from the header to the bottom edge, as on your own
         profile: no canvas-black bands above the cover or under the
         last row. */
      style={{ backgroundColor: colors.surface }}
      contentContainerStyle={{
        /* No gutter: the block runs to the screen's edges, the
           founder's "extend all the way over to the edges of the
           screen". Its rows keep their own inset. No top padding:
           the cover starts right under the header. */
        gap: spacing(4),
        /* Room for the trade bar pinned over the foot. */
        paddingBottom: other ? spacing(24) + insets.bottom : spacing(4),
      }}
    >
      {/* The profile block: cover, picture, name, badge, shelf. Full
          screen, so it starts under the status bar, as your own does. */}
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
            badge, then fades into the block. The same block your own
            profile shows: what you see is what they see. */}
        <CoverBanner
          coverUrl={profile.coverUrl}
          height={COVER_HEIGHT + insets.top}
          fade
          corner={0}
          pull={pull}
        />

        {/* Their worn profile effect, over the whole block: above the
            cover, below everything that can be tapped, where the
            website's WornSceneLayer sits. Takes no touch. */}
        <WornScene
          scene={profile.equips?.scene ?? null}
          width={blockBox.w}
          height={blockBox.h}
          radius={0}
        />

        {/* Share, top right over the cover: the same corner your own
            profile keeps its icons in. The three dots sit beside it
            on somebody else's profile, with Report and Block behind. */}
        {/* Back, top left over the cover: the bar that held it is
            gone. The same round chip as the dots across the way. */}
        <Tap
          onPress={() => navigation.goBack()}
          accessibilityLabel="Back"
          hitSlop={6}
          style={{
            position: "absolute",
            top: insets.top + spacing(3),
            left: spacing(3),
            width: 40,
            height: 40,
            borderRadius: 999,
            borderWidth: 1,
            borderColor: colors.border,
            backgroundColor: colors.surface,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Ionicons name="chevron-back" size={22} color={colors.textPrimary} />
        </Tap>

        <View
          style={{
            position: "absolute",
            top: insets.top + spacing(3),
            right: spacing(3),
            flexDirection: "row",
            alignItems: "center",
            gap: spacing(2),
          }}
        >
          <ShareProfileIcon playerId={profile.playerId} name={profile.displayName} />
          {menuItems ? (
            <View
              style={{
                width: 40,
                height: 40,
                borderRadius: 999,
                borderWidth: 1,
                borderColor: colors.border,
                backgroundColor: colors.surface,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <DotsButton
                onPress={() => setMenu(true)}
                label="More about this profile"
              />
            </View>
          ) : null}
        </View>
        <ActionSheet items={menu ? menuItems : null} onClose={() => setMenu(false)} />

        {/* The same header the owner sees, with Follow where they have
            Edit profile. Share is a link anybody can open. */}
        <View style={{ marginTop: HEADER_TOP, paddingHorizontal: PROFILE_INSET }}>
          <ProfileHeader
            avatar={
              <PlayerAvatar
                displayName={profile.displayName}
                seed={profile.playerId}
                avatarUrl={profile.avatarUrl}
                frame={profile.frame}
                ring={profile.ring}
                aura={profile.aura}
                ringArt={profile.ringArt}
                auraArt={profile.auraArt}
                size={88}
              />
            }
            name={profile.displayName}
            handle={profile.handle}
            pronouns={profile.pronouns ?? null}
            bio={profile.bio ?? null}
            equips={profile.equips ?? {}}
            embersEarned={profile.embersEarned}
            stats={profile.stats}
            organizerAt={profile.organizerAt}
            onFollowers={() => openPeople("followers")}
            onFollowing={() => openPeople("following")}
            actions={
              <>
                {blockedBy ? null : blocked ? (
                  <>
                    {/* The muted chip says what you did; Unblock is the
                        ghost beside it. Nothing to follow or message. */}
                    <View
                      style={{
                        flex: 1,
                        alignItems: "center",
                        justifyContent: "center",
                        borderRadius: radius.control,
                        borderWidth: 1,
                        borderColor: colors.border,
                        paddingHorizontal: spacing(3),
                        paddingVertical: spacing(2),
                      }}
                    >
                      <Text
                        style={{
                          color: colors.textMuted,
                          fontWeight: "600",
                          fontSize: 13,
                        }}
                      >
                        Blocked
                      </Text>
                    </View>
                    <ProfileActionButton
                      label="Unblock"
                      onPress={() => void setBlock(false)}
                    />
                  </>
                ) : profile.follow ? (
                  <>
                    <FollowButton
                      playerId={profile.playerId}
                      initial={profile.follow}
                      fill
                    />
                    <ProfileActionButton
                      label="Message"
                      icon="chatbubble-outline"
                      disabled={messaging}
                      onPress={() => void message()}
                    />
                  </>
                ) : guest ? (
                  <ProfileActionButton
                    label="Follow"
                    primary
                    onPress={() => navigation.navigate("CreateAccount")}
                  />
                ) : null}
              </>
            }
          />
          <ErrorLine message={messageError} />
          <ErrorLine message={blockError} />
        </View>

        {/* Their binders up for trade, each with the lime ring. None
            up for trade: no row at all. */}
        <BinderHighlights
          binders={profile.binders ?? []}
          yours={false}
          onOpen={(binderId) => navigation.navigate("Binder", { playerId, binderId })}
        />

        {/* The strip and the panes under it: Showcase, then Flares.
            What anybody may see, sliding in place. */}
        <ProfileTabs panes={panes} />
      </View>


      <ReportSheet target={report} onClose={() => setReport(null)} />
      <BlockConfirm
        name={confirmBlock ? profile.displayName : null}
        onKeep={() => setConfirmBlock(false)}
        onBlock={() => {
          setConfirmBlock(false);
          void setBlock(true);
        }}
      />

      <PeopleSheet
        which={people}
        people={
          lists ? (people === "followers" ? lists.followers : lists.following) : null
        }
        onClose={() => setPeople(null)}
        onOpen={(id) => {
          setPeople(null);
          navigation.push("PlayerProfile", { playerId: id });
        }}
      />
    </Animated.ScrollView>
    {/* Trade with them, pinned (2026-12-18): not on your own profile,
        not across a block, not for a guest. */}
    {other && !profile.blocked && !profile.blockedBy ? (
      <TradeBar
        playerId={profile.playerId}
        name={profile.displayName}
        tradeBinderId={(profile.binders ?? []).find((binder) => binder.forTrade)?.id ?? null}
      />
    ) : null}
    </View>
  );
}

/**
 * The second step of a block, in the website's words. "Keep" rather
 * than "Cancel", because the question is whether to keep seeing them.
 */
function BlockConfirm({
  name,
  onKeep,
  onBlock,
}: {
  /** Null while closed. */
  name: string | null;
  onKeep: () => void;
  onBlock: () => void;
}) {
  if (name === null) return null;
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onKeep}>
      <SheetBackdrop />
      <Pressable
        onPress={onKeep}
        style={{
          flex: 1,
          alignItems: "center",
          justifyContent: "center",
          padding: spacing(4),
        }}
      >
        <Pressable
          onPress={() => {}}
          style={{
            alignSelf: "stretch",
            borderRadius: radius.card,
            borderWidth: 1,
            borderColor: colors.border,
            backgroundColor: colors.surface,
            padding: spacing(4),
            gap: spacing(3),
          }}
        >
          <Text style={{ color: colors.textPrimary, fontWeight: "700", fontSize: 16 }}>
            {`Block ${name}?`}
          </Text>
          <Body>
            {
              "You will not see their posts, and neither of you can message the other. They are not told."
            }
          </Body>
          <View style={{ flexDirection: "row", gap: spacing(2) }}>
            <View style={{ flex: 1 }}>
              <Button label="Block" onPress={onBlock} />
            </View>
            <View style={{ flex: 1 }}>
              <Button label="Keep" variant="secondary" onPress={onKeep} />
            </View>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}
