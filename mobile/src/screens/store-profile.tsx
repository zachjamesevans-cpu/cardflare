import { useCallback, useEffect, useState } from "react";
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

import type { StackParams } from "../../App";
import {
  ApiError,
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
  ActionButton,
  FaceStack,
  HomeStoreToggle,
  LiveDot,
  LivePreview,
  PaneHeading,
  StatRow,
  STORE_INSET,
  StoreHero,
  StoreName,
} from "../store-parts";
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
import { ProfileTabs } from "../profile-tabs";
import { StorePostCard } from "../store-post-card";
import { TournamentHelpModal } from "../tournament-help";
import { useStoreHere } from "../youre-here";
import {
  DIRECTIONS,
  directionsUrl,
  ENTER_TRADE_ROOM,
  groupNights,
  milesAway,
  NO_POSTS,
  NO_SHOWCASE,
  NOTHING_LISTED,
  openStatus,
  regularsLine,
  SHARE,
  SHOWCASE_HINT,
  statItems,
  firstStoreTab,
  STORE_TAB_ICONS,
  ULTRA_HELP_LABEL,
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

  /* Share lives in the bar, where iOS puts it. */
  const share = useCallback(() => {
    if (!store) return;
    void Share.share({
      message: `${store.name} on cardflare`,
      url: `${API_BASE}/s/${store.storeId}`,
    });
  }, [store]);
  const storeName = store?.name;
  useEffect(() => {
    if (!storeName) return;
    navigation.setOptions({
      title: storeName,
      headerRight: () => <HeaderButton icon="share-outline" label={SHARE} onPress={share} />,
    });
  }, [navigation, storeName, share]);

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
  /* ONE answer to "is it open", for the header and About alike. */
  const status = openStatus(store.hours ?? null, store.timeZone ?? "UTC");
  const stats = page
    ? statItems({
        followers: page.stats.followers,
        trades: page.stats.trades,
        locals: page.regulars.total,
      })
    : [];
  const place = [
    [store.city, store.region].filter(Boolean).join(", "),
    milesAway(store.miles),
  ]
    .filter(Boolean)
    .join(" · ");
  const regulars = page
    ? regularsLine(page.regulars.faces.map((f) => f.displayName), page.regulars.total)
    : null;
  /* Three across in the case, edge inset on both sides. */
  const caseWidth = Math.floor((width - STORE_INSET * 2 - spacing(3) * 2) / 3);
  const openDirections = () =>
    void Linking.openURL(directionsUrl(store.address ?? "", Platform.OS === "ios"));

  return (
    <View style={{ flex: 1 }}>
    <ScrollView
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ paddingBottom: spacing(10), gap: spacing(5) }}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          tintColor={colors.accent}
          onRefresh={() => void refresh()}
        />
      }
    >
      <View style={{ gap: spacing(4) }}>
        <StoreHero store={store} />

        <View style={{ paddingHorizontal: STORE_INSET, gap: spacing(1) }}>
          <StoreName name={store.name} verified={store.verified} />
          {/* Two marks, never one inferred from the other: Verified is
              trust, Ultra is a product tier. */}
          {store.ultra ? (
            <Tap
              onPress={() => setUltraHelp(true)}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={ULTRA_HELP_LABEL}
              style={{ flexDirection: "row", alignItems: "center", gap: spacing(1.5), alignSelf: "flex-start" }}
            >
              <Text
                style={{
                  color: colors.textSecondary,
                  fontSize: 11,
                  fontWeight: "600",
                  letterSpacing: 1.5,
                  textTransform: "uppercase",
                }}
              >
                cardflare <Text style={{ color: colors.accent }}>Ultra</Text> store
              </Text>
              <Ionicons name="help-circle-outline" size={15} color={colors.textMuted} />
            </Tap>
          ) : null}
          {place ? <Text style={{ color: colors.textSecondary, fontSize: 15 }}>{place}</Text> : null}
          {status ? (
            <Text
              style={{
                color: status.open ? colors.success : colors.textSecondary,
                fontSize: 15,
                fontWeight: "600",
              }}
            >
              {status.line}
            </Text>
          ) : null}
          {store.unclaimed ? <Muted>Unclaimed listing</Muted> : null}
        </View>

        {stats.length > 0 ? (
          <View style={{ paddingHorizontal: STORE_INSET }}>
            <StatRow items={stats} />
          </View>
        ) : null}

        {/* Follow · Directions · Share, one row. A guest's Follow starts
            sign-up; Share also sits in the bar. */}
        <View style={{ flexDirection: "row", gap: spacing(2), paddingHorizontal: STORE_INSET }}>
          {signedIn === null ? (
            <View style={{ flex: 1, minHeight: 40 }} />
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
                minHeight: 40,
                borderRadius: radius.control,
                backgroundColor: colors.accent,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Text style={{ color: colors.accentContrast, fontSize: 15, fontWeight: "800" }}>
                Follow
              </Text>
            </Tap>
          )}
          {store.address ? (
            <ActionButton label={DIRECTIONS} icon="navigate-outline" onPress={openDirections} />
          ) : null}
          <ActionButton label={SHARE} icon="share-outline" onPress={share} />
        </View>

        {/* The people who call it home, on the page itself (2026-12-24):
            faces only for people you already follow. */}
        {page && regulars ? (
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: spacing(2.5),
              paddingHorizontal: STORE_INSET,
            }}
          >
            {page.regulars.faces.length > 0 ? (
              <FaceStack
                faces={page.regulars.faces.map((face) => ({
                  id: face.playerId,
                  name: face.displayName,
                  avatarUrl: face.avatarUrl,
                }))}
                size={30}
                max={3}
              />
            ) : (
              <Ionicons name="people-outline" size={18} color={colors.textMuted} />
            )}
            <Text style={{ flex: 1, color: colors.textSecondary, fontSize: 14 }}>{regulars}</Text>
          </View>
        ) : null}
      </View>

      {/* Your home store, apart from following; signed in only. */}
      {signedIn && store.home !== undefined && !store.unclaimed ? (
        <View style={{ paddingHorizontal: STORE_INSET, marginTop: -spacing(2) }}>
          <HomeStoreToggle key={`${store.storeId}:${store.home}`} storeId={store.storeId} initial={store.home} />
        </View>
      ) : null}

      {/* The room, while one is on (LivePreview): why walk in. */}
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

      {/* Posts · Events · Showcase · About (2026-12-24). */}
      <ProfileTabs<StoreTab>
        tour={false}
        initial={firstStoreTab(page?.posts.length ?? 0)}
        panes={[
          {
            key: "posts",
            edgeToEdge: true,
            label: "Posts",
            icon: STORE_TAB_ICONS.posts,
            content: (
        <View style={{ gap: spacing(3), paddingHorizontal: gutter, paddingTop: spacing(4) }}>
          {(page?.posts ?? []).length === 0 ? (
            <EmptyPane icon="megaphone-outline" text={NO_POSTS} />
          ) : null}
          {(page?.posts ?? []).map((post) => (
            <StorePostCard
              key={post.postId}
              item={post}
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
        <View style={{ paddingHorizontal: STORE_INSET, paddingTop: spacing(1) }}>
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
                when={every ? `${every} · ${timeOf(night.startsAt)}` : whenAt(night.startsAt)}
                next={every ? `Next ${dayOf(night.startsAt)}` : null}
                boardOpens={
                  !night.live && night.boardOpensAt ? `Board opens ${whenAt(night.boardOpensAt)}` : null
                }
                live={night.live}
              >
                {night.phase !== null ? (
                  <NightGoing
                    eventId={night.eventId}
                    code={night.joinCode}
                    youGoing={night.youGoing ?? false}
                    goingCount={night.goingCount ?? 0}
                  />
                ) : null}
                {/* The room opens only for someone checked in here. */}
                {night.live && night.joinCode && hereNow ? (
                  <AsyncButton
                    label={ENTER_TRADE_ROOM}
                    pendingLabel="Opening…"
                    onPress={async () => {
                      if (night.joinCode) await join(night.joinCode);
                    }}
                  />
                ) : null}
              </EventRow>
            ))
          )}
        </View>
            ),
          },
          {
            key: "showcase",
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
                    <Text numberOfLines={1} style={{ color: colors.textPrimary, fontSize: 13, fontWeight: "600" }}>
                      {pick.cardName}
                    </Text>
                    <Text numberOfLines={1} style={{ color: colors.textMuted, fontSize: 12 }}>
                      {pick.cardNumber}
                    </Text>
                  </View>
                ))}
              </View>
            </>
          )}
        </View>
            ),
          },
          {
            key: "about",
            edgeToEdge: true,
            label: "About",
            icon: STORE_TAB_ICONS.about,
            content: (
        <View style={{ paddingHorizontal: STORE_INSET, gap: spacing(6), paddingTop: spacing(4) }}>
          {!store.description && !store.hours && !(store.games ?? []).length && !store.address && !store.phone && !store.website ? (
            <EmptyPane icon="information-circle-outline" text={NOTHING_LISTED} />
          ) : null}
          {store.description ? (
            <Text style={{ color: colors.textPrimary, fontSize: 15, lineHeight: 22 }}>
              {store.description}
            </Text>
          ) : null}

          {store.hours ? (
            <View style={{ gap: spacing(2) }}>
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                <PaneHeading>Hours</PaneHeading>
                {status ? (
                  <Text
                    style={{
                      color: status.open ? colors.success : colors.textSecondary,
                      fontWeight: "600",
                      fontSize: 14,
                    }}
                  >
                    {status.line}
                  </Text>
                ) : null}
              </View>
              {hoursLines(store.hours).map((line) => (
                <View key={line.days} style={{ flexDirection: "row", gap: spacing(3) }}>
                  <Text style={{ color: colors.textPrimary, fontSize: 14, minWidth: 92 }}>
                    {line.days}
                  </Text>
                  <Text style={{ color: colors.textSecondary, fontSize: 14 }}>
                    {line.hours}
                  </Text>
                </View>
              ))}
            </View>
          ) : null}

          {store.games && store.games.length > 0 ? (
            <View style={{ gap: spacing(2) }}>
              <PaneHeading>Games</PaneHeading>
              <Text style={{ color: colors.textSecondary, fontSize: 14 }}>
                {store.games.map((game) => gameShortName(game)).join(" · ")}
              </Text>
            </View>
          ) : null}

          {store.address || store.phone || store.website ? (
            <View style={{ gap: spacing(3) }}>
              <PaneHeading>Contact</PaneHeading>
              {store.address ? (
                <ContactRow icon="location-outline" text={store.address} role="link" onPress={openDirections} />
              ) : null}
              {store.phone ? (
                <ContactRow
                  icon="call-outline"
                  text={store.phone}
                  role="link"
                  onPress={() => void Linking.openURL(`tel:${store.phone}`)}
                />
              ) : null}
              {store.website ? (
                <ContactRow
                  icon="globe-outline"
                  text={store.website.replace(/^https?:\/\//, "").replace(/\/$/, "")}
                  role="link"
                  onPress={() => void Linking.openURL(store.website!)}
                />
              ) : null}
            </View>
          ) : null}

          {store.verified ? (
            <View style={{ flexDirection: "row", gap: spacing(2), alignItems: "flex-start" }}>
              <VerifiedMark size={14} />
              <Text style={{ flex: 1, color: colors.textMuted, fontSize: 12, lineHeight: 17 }}>
                {VERIFIED_EXPLAINER}
              </Text>
            </View>
          ) : null}
        </View>
            ),
          },
        ]}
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
    </ScrollView>
    <TournamentHelpModal
      open={ultraHelp}
      onClose={() => setUltraHelp(false)}
      title={ULTRA_HELP_TITLE}
      lines={ULTRA_HELP_LINES}
    />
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
      {hint ? (
        <Text style={{ color: colors.textMuted, fontSize: 13, textAlign: "center" }}>{hint}</Text>
      ) : null}
    </View>
  );
}

/** An address, a number or a site: the whole row is the tap. */
function ContactRow({
  icon,
  text,
  role,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  text: string;
  role: "link";
  onPress: () => void;
}) {
  return (
    <Tap
      onPress={onPress}
      accessibilityRole={role}
      style={{ flexDirection: "row", gap: spacing(3), alignItems: "center", minHeight: 32 }}
    >
      <Ionicons name={icon} size={18} color={colors.textMuted} />
      <Text style={{ flex: 1, color: colors.textPrimary, fontSize: 15 }}>{text}</Text>
      <Ionicons name="chevron-forward" size={15} color={colors.textMuted} />
    </Tap>
  );
}

/**
 * One night on a store's calendar (2026-12-24): a date tile you can
 * read across a room, the name, when, and the Going control. Rows
 * between hairlines, not boxes in boxes.
 */
function EventRow({
  first,
  name,
  startsAt,
  timeZone,
  when,
  next,
  boardOpens,
  live,
  children,
}: {
  first: boolean;
  name: string;
  startsAt: string;
  timeZone: string;
  when: string;
  next: string | null;
  boardOpens: string | null;
  live: boolean;
  children?: React.ReactNode;
}) {
  const part = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat("en-US", { ...options, timeZone }).format(new Date(startsAt));
  return (
    <View
      style={{
        flexDirection: "row",
        gap: spacing(3.5),
        paddingVertical: spacing(4),
        borderTopWidth: first ? 0 : 1,
        borderTopColor: colors.border,
      }}
    >
      <View
        accessibilityElementsHidden
        style={{
          width: 52,
          paddingVertical: spacing(1.5),
          borderRadius: radius.control,
          backgroundColor: colors.elevated,
          alignItems: "center",
        }}
      >
        <Text style={{ color: colors.accent, fontSize: 11, fontWeight: "800", letterSpacing: 0.8 }}>
          {part({ month: "short" }).toUpperCase()}
        </Text>
        <Text style={{ color: colors.textPrimary, fontSize: 22, fontWeight: "800", fontVariant: ["tabular-nums"] }}>
          {part({ day: "numeric" })}
        </Text>
      </View>
      <View style={{ flex: 1, gap: spacing(1) }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: spacing(2) }}>
          {live ? <LiveDot /> : null}
          <Text style={{ flexShrink: 1, color: colors.textPrimary, fontSize: 17, fontWeight: "700" }}>
            {name}
          </Text>
        </View>
        <Text style={{ color: colors.textSecondary, fontSize: 14 }}>{when}</Text>
        {next ? <Text style={{ color: colors.textMuted, fontSize: 13 }}>{next}</Text> : null}
        {boardOpens ? <Text style={{ color: colors.textMuted, fontSize: 13 }}>{boardOpens}</Text> : null}
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            flexWrap: "wrap",
            gap: spacing(3),
            marginTop: spacing(2),
          }}
        >
          {children}
        </View>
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

