import { useCallback, useEffect, useRef, useState } from "react";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import {
  Linking,
  Platform,
  RefreshControl,
  ScrollView,
  Share,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import Animated, { useAnimatedScrollHandler, useSharedValue } from "react-native-reanimated";

import type { StackParams } from "../../App";
import {
  ApiError,
  clearHomeStore,
  setHomeStore,
  claimStore,
  describeError,
  getStore,
  joinRoom,
  likePost,
  rememberRoom,
  storedAccessToken,
  CLAIM_ROLES,
  type ClaimFields,
  type PublicStore,
} from "../api";
import { STORE_NIGHTS_EMPTY, storeNightsEmptyHint } from "../empty-copy";
import { FollowStoreButton } from "../follow-store-button";
import { gameShortName } from "../games";
import { silentCoords } from "../location";
import { openRoom } from "../open-room";
import { refreshTick } from "../refresh-tick";
import { hoursLines } from "../store-hours";
import { colors, gutter, radius, spacing } from "../theme";
import {
  ACTION_HEIGHT,
  ActionButton,
  LiveDot,
  LivePreview,
  LocalsRow,
  PaneHeading,
  StatRow,
  STORE_INSET,
  StoreAvatar,
  StoreBio,
  StoreTitle,
} from "../store-parts";
import { ActionSheet, type ActionItem } from "../action-menu";
import { MESSAGE } from "../store-inbox-copy";
import { validateClaimFields, type ClaimErrors } from "../claim-validation";
import {
  AsyncButton,
  Body,
  Button,
  Card,
  CardImage,
  ErrorLine,
  Input,
  Loading,
  Muted,
  Tap,
  Title,
  type ZoomCard,
} from "../ui";
import { API_BASE } from "../config";
import { HeaderButton } from "../header";
import { VerifiedMark } from "../verified-mark";
import { CommentsSheet } from "../comments-sheet";
import { NightGoing } from "../night-going";
import { ProfileTabs, type ProfilePane } from "../profile-tabs";
import { StorePostCard } from "../store-post-card";
import { TournamentHelpModal } from "../tournament-help";
import { useStoreHere } from "../youre-here";
import {
  DIRECTIONS,
  directionsUrl,
  groupNights,
  MAKE_HOME_STORE,
  MORE_ACTIONS,
  NO_POSTS,
  NO_SHOWCASE,
  NOTHING_LISTED,
  openStatus,
  regularsParts,
  REMOVE_HOME_STORE,
  SHARE_PROFILE,
  SHOWCASE_HINT,
  SHOWCASE_TAB_ENABLED,
  statItems,
  firstStoreTab,
  STORE_TAB_ICONS,
  ULTRA_HELP_LINES,
  ULTRA_HELP_TITLE,
  VERIFIED_EXPLAINER,
  type StoreTab,
} from "../store-page-copy";

/**
 * A store, as a player sees it — claimed or not.
 *
 * The app's half of the website's /s/[storeId], and it exists because
 * the Nearby card listed shops the app had no way to open. The website
 * put a "View" button on every row from the start; the phone showed the
 * same rows as dead text, which is the parity gap that ships when a
 * feature is built on one platform and translated to the other.
 *
 * FACTUAL INFORMATION ONLY on an unclaimed listing — no logo, no photos,
 * no store-written description, none of which we have a licence to
 * reproduce. A mark, an address, and an honest label saying nobody at
 * the shop has claimed it yet.
 *
 * A CLAIMED store's page is the player profile's shape without the
 * cosmetics, the website's `StorePageHeader` drawn in React Native:
 * the banner as a strip, the logo overlapping its edge, the name with
 * the Verified mark, the Ultra line, the games, the hours with whether
 * it is open right now. No frames, no rings: a business page.
 *
 * Not a browser hand-off. The founder, on being thrown into Safari by a
 * tab that should have been native: a link out of the app is a link out
 * of the app.
 *
 * FOLLOWING is the same row the Room tab lists - joining a room signed
 * in has always written it - with a button here for the player who
 * found the shop before they walked in. A guest's button is the same
 * word, Follow, and it starts sign-up: one look for Follow, whoever is
 * being followed, the website's rule.
 *
 * Pulling down reads the store again.
 */
export function StoreProfileScreen({ storeId }: { storeId: string }) {
  const navigation = useNavigation<NativeStackNavigationProp<StackParams>>();
  const { width } = useWindowDimensions();
  const [store, setStore] = useState<PublicStore | null>(null);
  /* The case as one shelf, so the zoom swipes along it. */
  const caseShelf: ZoomCard[] = (store?.casePicks ?? []).map((pick) => ({
    imageUrl: pick.imageUrl,
    name: pick.cardName,
    cardNumber: pick.cardNumber,
  }));
  /* "Fri, Dec 25 · 5:00 PM" in the store's own zone. */
  const dayOf = (iso: string) =>
    new Intl.DateTimeFormat("en-US", {
      weekday: "short",
      month: "short",
      day: "numeric",
      timeZone: store?.timeZone ?? undefined,
    }).format(new Date(iso));
  const timeOf = (iso: string) =>
    new Intl.DateTimeFormat("en-US", {
      hour: "numeric",
      minute: "2-digit",
      timeZone: store?.timeZone ?? undefined,
    }).format(new Date(iso));
  const whenAt = (iso: string) => `${dayOf(iso)} · ${timeOf(iso)}`;
  const [failed, setFailed] = useState(false);
  const [claiming, setClaiming] = useState(false);
  const [commentsFor, setCommentsFor] = useState<string | null>(null);
  const [ultraHelp, setUltraHelp] = useState(false);
  /* Checked in at this store: the banner's store is this one. */
  const hereStore = useStoreHere();
  const hereNow = hereStore?.storeId === storeId;
  const [joinError, setJoinError] = useState<string | null>(null);

  /*
   * Join the room, remember THAT room, then open it. The Room screen
   * opens whichever room is remembered, so opening before remembering
   * (or without remembering) showed the last room the phone was in. A
   * join that fails is said here, and nothing is opened.
   */
  const join = async (code: string) => {
    setJoinError(null);
    try {
      await joinRoom(code);
      await rememberRoom(code.trim().toUpperCase());
      openRoom(navigation);
    } catch (caught) {
      setJoinError(
        caught instanceof ApiError &&
          (caught.code === "not-open" || caught.status === 404)
          ? "That room is not open any more."
          : `Could not join the room. Try again. (${describeError(caught)})`,
      );
    }
  };
  /* Null until the token has been looked for, so neither word is drawn
     on a guess. */
  const [signedIn, setSignedIn] = useState<boolean | null>(null);

  const load = useCallback(
    async (alive: () => boolean) => {
      try {
        /* A position only if one was already allowed: never a prompt
           for opening a page (location.ts). */
        const position = await silentCoords().catch(() => null);
        const [fresh, token] = await Promise.all([
          getStore(storeId, position),
          storedAccessToken(),
        ]);
        if (alive()) {
          setStore(fresh.store);
          setSignedIn(Boolean(token));
          setFailed(false);
        }
      } catch {
        if (alive()) setFailed(true);
      }
    },
    [storeId],
  );

  useFocusEffect(
    useCallback(() => {
      let live = true;
      void load(() => live);
      return () => {
        live = false;
      };
    }, [load]),
  );

  /* Home store, apart from following (2026-12-24): behind the dots
     now, flipped on the tap and settled on the server's answer. */
  const [home, setHome] = useState<boolean | undefined>(undefined);
  useEffect(() => {
    setHome(store?.home);
  }, [store?.home]);
  const toggleHome = useCallback(async () => {
    if (!store || home === undefined) return;
    const next = !home;
    setHome(next);
    Haptics.selectionAsync().catch(() => {});
    try {
      const answer = next ? await setHomeStore(store.storeId) : await clearHomeStore();
      setHome(answer.ok ? answer.home : !next);
    } catch {
      setHome(!next);
    }
  }, [store, home]);

  const share = useCallback(() => {
    if (!store) return;
    void Share.share({
      message: `${store.name} on cardflare`,
      url: `${API_BASE}/s/${store.handle ?? store.storeId}`,
    });
  }, [store]);

  /* What the three dots hold: only what this viewer can do here. */
  const [menu, setMenu] = useState<ActionItem[] | null>(null);
  const menuItems: ActionItem[] = [];
  if (signedIn && home !== undefined && store && !store.unclaimed) {
    menuItems.push({
      key: "home",
      label: home ? REMOVE_HOME_STORE : MAKE_HOME_STORE,
      icon: home ? "home" : "home-outline",
      onPress: () => void toggleHome(),
    });
  }
  const hasMenu = menuItems.length > 0;
  const menuRef = useRef(menuItems);
  menuRef.current = menuItems;
  const openMenu = useCallback(() => setMenu(menuRef.current), []);

  /* The bar, Instagram's: back, the name with its mark, share and the
     dots. Nothing else up there. */
  const storeName = store?.name;
  const storeVerified = store?.verified ?? false;
  /* The bar says the @handle, Instagram's way; the bio says the name. */
  const storeHandle = store?.handle ? `@${store.handle}` : storeName;
  useEffect(() => {
    if (!storeName) return;
    navigation.setOptions({
      title: storeName,
      headerTitle: () => <StoreTitle name={storeHandle ?? storeName} verified={storeVerified} />,
      headerRight: () => (
        <View style={{ flexDirection: "row" }}>
          <HeaderButton icon="share-outline" label={SHARE_PROFILE} onPress={share} />
          {hasMenu ? <HeaderButton icon="ellipsis-horizontal" label={MORE_ACTIONS} onPress={openMenu} /> : null}
        </View>
      ),
    });
  }, [navigation, storeName, storeHandle, storeVerified, share, hasMenu, openMenu]);

  /* PULL TO REFRESH: the same read the screen makes on arriving. */
  const [refreshing, setRefreshing] = useState(false);
  const refresh = async () => {
    refreshTick();
    setRefreshing(true);
    try {
      await load(() => true);
    } finally {
      setRefreshing(false);
    }
  };

  /* The page's scroll, for the strip that pins under the bar. */
  const scroller = useRef<Animated.ScrollView>(null);
  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler({
    onScroll: (event) => {
      scrollY.value = event.contentOffset.y;
    },
  });
  const [viewport, setViewport] = useState(0);
  const scrollTo = useCallback((y: number) => {
    scroller.current?.scrollTo({ y, animated: false });
  }, []);

  if (failed) {
    return (
      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: gutter,
          paddingVertical: spacing(4),
        }}
      >
        <Card>
          <Title>We could not open that store</Title>
          <Muted>It may not be listed any more. Try again in a moment.</Muted>
          <AsyncButton
            label="Try again"
            pendingLabel="Retrying…"
            onPress={() => load(() => true)}
          />
        </Card>
      </ScrollView>
    );
  }

  if (!store) {
    return <Loading />;
  }

  const page = store.page;
  /* ONE answer to "is it open", for the bio and About alike. */
  const status = openStatus(store.hours ?? null, store.timeZone ?? "UTC");
  const stats = page
    ? statItems({
        followers: page.stats.followers,
        trades: page.stats.trades,
        locals: page.regulars.total,
      })
    : [];
  const place = [store.city, store.region].filter(Boolean).join(", ") || null;
  /* Only with a name in it: a bare count is filler. */
  const locals = page
    ? regularsParts(page.regulars.faces.map((f) => f.displayName), page.regulars.total)
    : null;
  /* Three across in the case, edge inset on both sides. */
  const caseWidth = Math.floor((width - STORE_INSET * 2 - spacing(3) * 2) / 3);
  const openDirections = () =>
    void Linking.openURL(directionsUrl(store.address ?? "", Platform.OS === "ios"));

  const panes: ProfilePane<StoreTab>[] = [
    {
      key: "posts",
      edgeToEdge: true,
      label: "Posts",
      icon: STORE_TAB_ICONS.posts,
      content: (
        <View style={{ gap: spacing(3), paddingHorizontal: STORE_INSET, paddingTop: spacing(4) }}>
          {(page?.posts ?? []).length === 0 ? <EmptyPane icon="megaphone-outline" text={NO_POSTS} /> : null}
          {(page?.posts ?? []).map((post) => (
            <StorePostCard
              key={post.postId}
              item={post}
              quiet
              onOpenStore={() => {}}
              onLike={(liked) => likePost(post.postId, liked)}
              onOpenThread={() => setCommentsFor(post.postId)}
            />
          ))}
        </View>
      ),
    },
    {
      key: "events",
      edgeToEdge: true,
      label: "Events",
      icon: STORE_TAB_ICONS.events,
      content: (
        <View style={{ paddingHorizontal: STORE_INSET }}>
          {(store.upcoming ?? []).length === 0 ? (
            store.unclaimed ? (
              <EmptyPane icon="calendar-outline" text="Nothing on the calendar." />
            ) : (
              <EmptyPane
                icon="calendar-outline"
                text={STORE_NIGHTS_EMPTY}
                hint={storeNightsEmptyHint(store.following === true)}
              />
            )
          ) : (
            groupNights(store.upcoming ?? [], store.timeZone ?? "UTC").map(({ night, every }, index) => (
              <EventRow
                key={night.eventId}
                first={index === 0}
                name={night.name}
                startsAt={night.startsAt}
                timeZone={store.timeZone ?? "UTC"}
                every={every}
                live={night.live}
                boardOpens={
                  !night.live && night.boardOpensAt ? `Board opens ${whenAt(night.boardOpensAt)}` : null
                }
              >
                {night.phase !== null ? (
                  <NightGoing
                    compact
                    eventId={night.eventId}
                    code={night.joinCode}
                    youGoing={night.youGoing ?? false}
                    goingCount={night.goingCount ?? 0}
                  />
                ) : null}
              </EventRow>
            ))
          )}
        </View>
      ),
    },
    ...(SHOWCASE_TAB_ENABLED
      ? [
          {
            key: "showcase" as const,
            edgeToEdge: true,
            label: "Showcase",
            icon: STORE_TAB_ICONS.showcase,
            content: (
              <View style={{ paddingHorizontal: STORE_INSET, gap: spacing(3), paddingTop: spacing(4) }}>
                {(store.casePicks ?? []).length === 0 ? (
                  <EmptyPane icon="albums-outline" text={NO_SHOWCASE} />
                ) : (
                  <>
                    <Text style={{ color: colors.textMuted, fontSize: 13 }}>{SHOWCASE_HINT}</Text>
                    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing(3) }}>
                      {(store.casePicks ?? []).map((pick, index) => (
                        <View key={pick.cardId} style={{ width: caseWidth, gap: spacing(1) }}>
                          <CardImage
                            imageUrl={pick.imageUrl}
                            width={caseWidth}
                            name={pick.cardName}
                            cardNumber={pick.cardNumber}
                            siblings={caseShelf}
                            position={index}
                          />
                          <Text
                            numberOfLines={1}
                            style={{ color: colors.textPrimary, fontSize: 13, fontWeight: "600" }}
                          >
                            {pick.cardName}
                          </Text>
                        </View>
                      ))}
                    </View>
                  </>
                )}
              </View>
            ),
          },
        ]
      : []),
    {
      key: "about",
      edgeToEdge: true,
      label: "About",
      icon: STORE_TAB_ICONS.about,
      content: (
        <View style={{ paddingHorizontal: STORE_INSET, paddingTop: spacing(1) }}>
          {!store.hours &&
          !(store.games ?? []).length &&
          !store.address &&
          !store.phone &&
          !store.website ? (
            <EmptyPane icon="information-circle-outline" text={NOTHING_LISTED} />
          ) : null}
          {/* No description here: the bio above already says it. */}

          {store.hours ? (
            <AboutGroup first>
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                <PaneHeading>Hours</PaneHeading>
                {status ? (
                  <Text
                    style={{
                      color: status.open ? colors.success : colors.textSecondary,
                      fontSize: 13,
                    }}
                  >
                    {status.line}
                  </Text>
                ) : null}
              </View>
              {hoursLines(store.hours).map((line) => (
                <View key={line.days} style={{ flexDirection: "row", gap: spacing(3) }}>
                  <Text style={{ color: colors.textSecondary, fontSize: 14, minWidth: 92 }}>{line.days}</Text>
                  <Text style={{ color: colors.textPrimary, fontSize: 14 }}>{line.hours}</Text>
                </View>
              ))}
            </AboutGroup>
          ) : null}

          {store.games && store.games.length > 0 ? (
            <AboutGroup first={!store.hours}>
              <PaneHeading>Games</PaneHeading>
              <Text style={{ color: colors.textSecondary, fontSize: 14 }}>
                {store.games.map((game) => gameShortName(game)).join(" · ")}
              </Text>
            </AboutGroup>
          ) : null}

          {store.address || store.phone || store.website ? (
            <AboutGroup first={!store.hours && !(store.games ?? []).length}>
              {store.address ? (
                <ContactRow icon="location-outline" text={store.address} onPress={openDirections} />
              ) : null}
              {store.phone ? (
                <ContactRow
                  icon="call-outline"
                  text={store.phone}
                  onPress={() => void Linking.openURL(`tel:${store.phone}`)}
                />
              ) : null}
              {store.website ? (
                <ContactRow
                  icon="globe-outline"
                  text={store.website.replace(/^https?:\/\//, "").replace(/\/$/, "")}
                  onPress={() => void Linking.openURL(store.website!)}
                />
              ) : null}
            </AboutGroup>
          ) : null}

          {store.verified ? (
            <AboutGroup>
              <View style={{ flexDirection: "row", gap: spacing(2), alignItems: "flex-start" }}>
                <VerifiedMark size={14} />
                <Text style={{ flex: 1, color: colors.textMuted, fontSize: 12, lineHeight: 17 }}>
                  {VERIFIED_EXPLAINER}
                </Text>
              </View>
            </AboutGroup>
          ) : null}
        </View>
      ),
    },
  ];

  return (
    <View style={{ flex: 1 }}>
      <Animated.ScrollView
        ref={scroller}
        onScroll={onScroll}
        scrollEventThrottle={16}
        onLayout={(event) => setViewport(Math.round(event.nativeEvent.layout.height))}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingBottom: spacing(10), gap: spacing(5) }}
        refreshControl={
          <RefreshControl refreshing={refreshing} tintColor={colors.accent} onRefresh={() => void refresh()} />
        }
      >
        {/* The profile: picture and numbers, the bio, whose local it is,
            and one row of actions. */}
        <View style={{ paddingHorizontal: STORE_INSET, paddingTop: spacing(2), gap: spacing(3) }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: spacing(4) }}>
            <StoreAvatar store={store} />
            <StatRow items={stats} />
          </View>

          <StoreBio
            name={store.name}
            ultra={store.ultra}
            onUltra={() => setUltraHelp(true)}
            description={store.unclaimed ? "Unclaimed listing" : (store.description ?? null)}
            place={place}
            onPlace={store.address ? openDirections : null}
            status={status}
          />

          {page && locals ? (
            <LocalsRow
              faces={page.regulars.faces.map((face) => ({
                id: face.playerId,
                name: face.displayName,
                avatarUrl: face.avatarUrl,
              }))}
              parts={locals}
            />
          ) : null}

          {/* Follow and Message, equal; everything else is behind the
              dots in the bar. A guest's Follow starts sign-up. */}
          <View style={{ flexDirection: "row", gap: spacing(1.5) }}>
            {signedIn === null ? (
              <View style={{ flex: 1, height: ACTION_HEIGHT }} />
            ) : signedIn && store.following !== undefined ? (
              <FollowStoreButton
                key={`${store.storeId}:${store.following}`}
                storeId={store.storeId}
                initial={store.following}
                size="action"
              />
            ) : (
              <Tap
                onPress={() => navigation.navigate("CreateAccount")}
                accessibilityRole="button"
                accessibilityLabel="Follow"
                style={{
                  flex: 1,
                  height: ACTION_HEIGHT,
                  borderRadius: radius.control,
                  backgroundColor: colors.accent,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Text style={{ color: colors.accentContrast, fontSize: 14, fontWeight: "700" }}>Follow</Text>
              </Tap>
            )}
            {/* Message, not Directions (2026-12-25, the store inbox): the
                founder, "directions should just be message". The way
                there stays on the bio's place and About's address. An
                unclaimed listing has nobody to answer, so it keeps
                Directions. */}
            {!store.unclaimed ? (
              <ActionButton
                label={MESSAGE}
                onPress={() =>
                  signedIn
                    ? navigation.navigate("StoreChat", { storeId: store.storeId })
                    : navigation.navigate("SignIn")
                }
              />
            ) : store.address ? (
              <ActionButton label={DIRECTIONS} onPress={openDirections} />
            ) : null}
          </View>
        </View>

        {/* The room, while one is on: the one thing Instagram has not got. */}
        {store.board?.liveNow && store.board.joinCode ? (
          <View>
            <LivePreview
              store={store}
              code={store.board.joinCode}
              here={hereNow}
              onEnter={() => void join(store.board?.joinCode ?? "")}
            />
            {joinError ? (
              <View style={{ paddingHorizontal: STORE_INSET, paddingTop: spacing(2) }}>
                <ErrorLine message={joinError} />
              </View>
            ) : null}
          </View>
        ) : null}

        {/* Posts · Events · About, the strip pinned under the bar. A
            direct child of the scroll content, which the pin measures. */}
        <ProfileTabs<StoreTab>
          tour={false}
          initial={firstStoreTab(page?.posts.length ?? 0)}
          sticky={viewport > 0 ? { y: scrollY, scrollTo, viewport } : undefined}
          panes={panes}
        />

        {store.unclaimed ? (
          <View style={{ paddingHorizontal: gutter }}>
            <Card>
              <Title>Own or manage this store?</Title>
              <Muted>
                Claiming lets you keep the details right and run rooms from your own counter
                code. cardflare confirms ownership before anything changes.
              </Muted>

              {claiming ? (
                <ClaimForm
                  storeId={store.storeId}
                  onCancel={() => setClaiming(false)}
                  onSent={() => void load(() => true)}
                />
              ) : (
                <Button label="Claim this store" onPress={() => setClaiming(true)} />
              )}
            </Card>
          </View>
        ) : null}

        {/* Attribution travels with the record. Overture Places is a mix
            of licences, so the line comes from the row, not a constant. */}
        {store.attribution ? (
          <View style={{ paddingHorizontal: STORE_INSET }}>
            <Muted>{`Listing data: ${store.attribution}`}</Muted>
          </View>
        ) : null}
      </Animated.ScrollView>
      <TournamentHelpModal
        open={ultraHelp}
        onClose={() => setUltraHelp(false)}
        title={ULTRA_HELP_TITLE}
        lines={ULTRA_HELP_LINES}
      />
      <ActionSheet items={menu} onClose={() => setMenu(null)} />
      {/* A post's comments, the Feed's own sheet. */}
      <CommentsSheet
        postId={commentsFor}
        onClose={() => setCommentsFor(null)}
        onOpenProfile={(playerId) => navigation.navigate("PlayerProfile", { playerId })}
      />
    </View>
  );
}

/** A pane with nothing in it yet: an icon and a line, never a blank. */
function EmptyPane({
  icon,
  text,
  hint,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  text: string;
  hint?: string;
}) {
  return (
    <View style={{ alignItems: "center", gap: spacing(2), paddingVertical: spacing(8) }}>
      <Ionicons name={icon} size={28} color={colors.textMuted} />
      <Text style={{ color: colors.textSecondary, fontSize: 15, fontWeight: "600", textAlign: "center" }}>
        {text}
      </Text>
      {hint ? <Text style={{ color: colors.textMuted, fontSize: 13, textAlign: "center" }}>{hint}</Text> : null}
    </View>
  );
}

/** One group in About, a hairline above it, no box around it. */
function AboutGroup({ first = false, children }: { first?: boolean; children: React.ReactNode }) {
  return (
    <View
      style={{
        gap: spacing(2),
        paddingVertical: spacing(4),
        borderTopWidth: first ? 0 : 1,
        borderTopColor: colors.border,
      }}
    >
      {children}
    </View>
  );
}

/** An address, a number or a site: the whole row is the tap. */
function ContactRow({
  icon,
  text,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  text: string;
  onPress: () => void;
}) {
  return (
    <Tap
      onPress={onPress}
      accessibilityRole="link"
      style={{ flexDirection: "row", gap: spacing(3), alignItems: "center", minHeight: 36 }}
    >
      <Ionicons name={icon} size={18} color={colors.textMuted} />
      <Text style={{ flex: 1, color: colors.textPrimary, fontSize: 15 }}>{text}</Text>
    </Tap>
  );
}

/**
 * One night on a store's calendar (the minimal pass, 2026-12-24): the
 * date in a narrow column, the name, the day and time, and "12 going"
 * with the button at the end. Hairlines between rows, no boxes; the
 * rest lives on the night itself.
 */
function EventRow({
  first,
  name,
  startsAt,
  timeZone,
  every,
  live,
  boardOpens,
  children,
}: {
  first: boolean;
  name: string;
  startsAt: string;
  timeZone: string;
  every: string | null;
  live: boolean;
  /** Said nowhere else: kept, quiet, until the board opens. */
  boardOpens: string | null;
  children?: React.ReactNode;
}) {
  const part = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat("en-US", { ...options, timeZone }).format(new Date(startsAt));
  const minutes = part({ minute: "numeric" });
  const time = part({ hour: "numeric", minute: Number(minutes) === 0 ? undefined : "2-digit" });
  const when = `${every ?? part({ weekday: "long" })} · ${time}`;
  return (
    <View
      style={{
        flexDirection: "row",
        gap: spacing(4),
        paddingVertical: spacing(3.5),
        borderTopWidth: first ? 0 : 1,
        borderTopColor: colors.border,
      }}
    >
      <View accessibilityElementsHidden style={{ width: 36, alignItems: "center", paddingTop: 2 }}>
        <Text style={{ color: colors.accent, fontSize: 11, fontWeight: "700", letterSpacing: 0.6 }}>
          {part({ month: "short" }).toUpperCase()}
        </Text>
        <Text
          style={{ color: colors.textPrimary, fontSize: 20, fontWeight: "700", fontVariant: ["tabular-nums"] }}
        >
          {part({ day: "numeric" })}
        </Text>
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: spacing(2) }}>
          {live ? <LiveDot /> : null}
          <Text style={{ flexShrink: 1, color: colors.textPrimary, fontSize: 15, fontWeight: "600" }}>{name}</Text>
        </View>
        <Text style={{ color: colors.textSecondary, fontSize: 13 }}>{when}</Text>
        {boardOpens ? <Text style={{ color: colors.textMuted, fontSize: 13 }}>{boardOpens}</Text> : null}
        {children ? (
          <View style={{ flexDirection: "row", alignItems: "center", marginTop: spacing(2) }}>{children}</View>
        ) : null}
      </View>
    </View>
  );
}

/**
 * The claim form, same five fields as the website's.
 *
 * Two required, all five answerable from memory at a counter. Anything
 * needing paperwork belongs in the email an admin sends, not in the
 * form that decides whether somebody bothers at all.
 */
function ClaimForm({
  storeId,
  onCancel,
  onSent,
}: {
  storeId: string;
  onCancel: () => void;
  onSent: () => void;
}) {
  const [fields, setFields] = useState<ClaimFields>({
    claimantName: "",
    claimantEmail: "",
    claimantRole: CLAIM_ROLES[0],
    businessEmail: "",
    notes: "",
  });
  const [error, setError] = useState<string | null>(null);
  /* Per field, drawn against the input it belongs to. One line at the
     bottom is how a junk STORE email once read as the founder's own,
     correct email being rejected. */
  const [fieldErrors, setFieldErrors] = useState<ClaimErrors>({});
  const [sent, setSent] = useState(false);

  const set = (key: keyof ClaimFields) => (value: string) => {
    setFields((current) => ({ ...current, [key]: value }));
    /* A field being retyped is a field being fixed. */
    setFieldErrors((current) =>
      current[key] ? { ...current, [key]: undefined } : current,
    );
  };

  const send = async () => {
    setError(null);

    const problems = validateClaimFields(fields);
    setFieldErrors(problems);
    if (Object.keys(problems).some((key) => problems[key as keyof ClaimErrors])) {
      return;
    }

    try {
      await claimStore(storeId, fields);
      setSent(true);
      onSent();
    } catch (problem) {
      setError(
        problem instanceof Error && problem.message
          ? problem.message
          : "Could not send that claim.",
      );
    }
  };

  if (sent) {
    return (
      <View style={{ gap: spacing(2) }}>
        <Body>We have your claim.</Body>
        <Muted>
          {`Someone will email ${fields.claimantEmail}. Nothing on the listing has changed yet.`}
        </Muted>
      </View>
    );
  }

  return (
    <View style={{ gap: spacing(2.5) }}>
      <Muted>
        A person at cardflare reads this and emails you back. Nothing changes until
        we&rsquo;ve confirmed you work there, and it stays free.
      </Muted>

      <Input
        value={fields.claimantName}
        onChangeText={set("claimantName")}
        placeholder="Your name"
        autoCapitalize="words"
        accessibilityLabel="Your name"
      />
      <ErrorLine message={fieldErrors.claimantName ?? null} />
      <Input
        value={fields.claimantEmail}
        onChangeText={set("claimantEmail")}
        placeholder="Your email"
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
        accessibilityLabel="Your email"
      />
      <ErrorLine message={fieldErrors.claimantEmail ?? null} />

      {/* A row of taps rather than a picker: five options fit, and a
          native picker on a phone is a modal for no reason. */}
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing(1.5) }}>
        {CLAIM_ROLES.map((role) => {
          const on = fields.claimantRole === role;

          return (
            <Text
              key={role}
              onPress={() => set("claimantRole")(role)}
              style={{
                color: on ? colors.accentContrast : colors.textSecondary,
                backgroundColor: on ? colors.accent : colors.elevated,
                borderColor: on ? colors.accent : colors.border,
                borderWidth: 1,
                borderRadius: 999,
                paddingHorizontal: spacing(2.5),
                paddingVertical: spacing(1.5),
                fontSize: 13,
                fontWeight: "600",
                overflow: "hidden",
              }}
            >
              {role}
            </Text>
          );
        })}
      </View>

      <Input
        value={fields.businessEmail}
        onChangeText={set("businessEmail")}
        placeholder="Store email (optional)"
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
        accessibilityLabel="Store email, optional"
      />
      <ErrorLine message={fieldErrors.businessEmail ?? null} />
      <Muted>
        An address at the shop&rsquo;s own domain is the fastest way for us to confirm
        this. A personal one is fine too.
      </Muted>

      <ErrorLine message={fieldErrors.notes ?? null} />
      <Input
        value={fields.notes}
        onChangeText={set("notes")}
        placeholder="Anything else (optional)"
        multiline
        maxLength={500}
        accessibilityLabel="Anything else, optional"
      />

      <AsyncButton label="Send this claim" pendingLabel="Sending…" onPress={send} />
      <Button label="Cancel" variant="secondary" onPress={onCancel} />

      <ErrorLine message={error} />
    </View>
  );
}

