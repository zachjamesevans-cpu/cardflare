import { useCallback, useEffect, useState } from "react";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { Linking, Platform, RefreshControl, ScrollView, Share, Text, View } from "react-native";
import { Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";

import type { StackParams } from "../../App";
import {
  ApiError,
  claimStore,
  describeError,
  getStore,
  getStorePeek,
  joinRoom,
  likePost,
  rememberRoom,
  storedAccessToken,
  CLAIM_ROLES,
  type ClaimFields,
  type PublicStore,
  type StorePeek,
} from "../api";
import { STORE_NIGHTS_EMPTY, storeNightsEmptyHint } from "../empty-copy";
import { FollowStoreButton } from "../follow-store-button";
import { gameShortName } from "../games";
import { GoingButton } from "../going-button";
import { RemoteImage } from "../remote-image";
import { CoverBanner } from "../showcase-zoom";
import { openRoom } from "../open-room";
import { refreshTick } from "../refresh-tick";
import { hoursLines } from "../store-hours";
import { colors, gutter, radius, spacing } from "../theme";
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
} from "../ui";
import { API_BASE } from "../config";
import { VerifiedMark } from "../verified-mark";
import { CommentsSheet } from "../comments-sheet";
import { PlayerAvatar } from "../player-avatar";
import { RoomTimersCard } from "../room-timers";
import { StorePostCard } from "../store-post-card";
import {
  DIRECTIONS,
  directionsUrl,
  groupNights,
  NO_POSTS,
  OPEN_TRADE_ROOM,
  PAST_EVENTS,
  regularsLine,
  SHARE,
  statsLine,
  STORE_TABS,
  TRADE_ROOM_OPEN,
  type StoreTab,
} from "../store-page-copy";

/** The header's banner: a strip the logo overlaps, the website's short cover. */
const COVER_HEIGHT = 144;
/** How far the header sits down the card, so the logo straddles the cover's edge. */
const HEADER_TOP = 88;
const LOGO = 64;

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
/** A round button with a word under it: Directions, Share. */
function IconAction({
  icon,
  label,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
}) {
  return (
    <Tap
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={{
        width: 48,
        height: 48,
        borderRadius: radius.control,
        borderWidth: 1,
        borderColor: colors.border,
        backgroundColor: colors.elevated,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Ionicons name={icon} size={20} color={colors.textPrimary} />
    </Tap>
  );
}

/** Events · Posts · About. */
function StoreTabsBar({
  current,
  onChange,
}: {
  current: StoreTab;
  onChange: (tab: StoreTab) => void;
}) {
  return (
    <View
      style={{
        flexDirection: "row",
        gap: spacing(1),
        borderRadius: 999,
        borderWidth: 1,
        borderColor: colors.border,
        backgroundColor: colors.elevated,
        padding: spacing(1),
      }}
    >
      {STORE_TABS.map((entry) => {
        const on = entry.id === current;
        return (
          <Tap
            key={entry.id}
            onPress={() => onChange(entry.id)}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            style={{
              flex: 1,
              alignItems: "center",
              borderRadius: 999,
              paddingVertical: spacing(2),
              backgroundColor: on ? colors.accent : "transparent",
            }}
          >
            <Text
              style={{
                color: on ? colors.accentContrast : colors.textSecondary,
                fontWeight: "700",
                fontSize: 14,
              }}
            >
              {entry.label}
            </Text>
          </Tap>
        );
      })}
    </View>
  );
}

/** The room behind the page, while one is on: its clocks and the door. */
function LiveStrip({
  storeId,
  code,
  onOpen,
}: {
  storeId: string;
  code: string;
  onOpen: () => void;
}) {
  const [peek, setPeek] = useState<StorePeek | null>(null);
  useFocusEffect(
    useCallback(() => {
      let live = true;
      const load = () =>
        getStorePeek(storeId, code)
          .then((next) => {
            if (live) setPeek(next);
          })
          .catch(() => {});
      load();
      const id = setInterval(load, 20_000);
      return () => {
        live = false;
        clearInterval(id);
      };
    }, [storeId, code]),
  );
  return (
    <View
      style={{
        gap: spacing(3),
        borderRadius: radius.panel,
        borderWidth: 1,
        borderColor: colors.accent,
        backgroundColor: colors.surface,
        padding: spacing(3),
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: spacing(2) }}>
        <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: colors.accent }} />
        <Text style={{ flex: 1, color: colors.textPrimary, fontSize: 16, fontWeight: "800" }}>
          {TRADE_ROOM_OPEN}
        </Text>
        {peek && peek.flareCount > 0 ? (
          <Muted>{`${peek.flareCount} looking for`}</Muted>
        ) : null}
      </View>
      <RoomTimersCard timers={peek?.timers} />
      <Button label={`${OPEN_TRADE_ROOM} →`} onPress={onOpen} />
    </View>
  );
}

export function StoreProfileScreen({ storeId }: { storeId: string }) {
  const navigation = useNavigation<NativeStackNavigationProp<StackParams>>();
  const [store, setStore] = useState<PublicStore | null>(null);
  /* The case as one shelf, so the zoom swipes along it. */
  const caseShelf = (store?.casePicks ?? []).map((pick) => ({
    imageUrl: pick.imageUrl,
    name: pick.cardName,
    cardNumber: pick.cardNumber,
  }));
  /* "Fri, Sep 25, 6:30 PM" in the store's own zone, for the nights list. */
  const whenAt = (iso: string) =>
    new Intl.DateTimeFormat("en-US", {
      weekday: "short",
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
      timeZone: store?.timeZone ?? undefined,
    }).format(new Date(iso));
  const [failed, setFailed] = useState(false);
  const [claiming, setClaiming] = useState(false);
  /* Events · Posts · About (2026-12-01), Events first. */
  const [tab, setTab] = useState<StoreTab>("events");
  const [showPast, setShowPast] = useState(false);
  const [commentsFor, setCommentsFor] = useState<string | null>(null);
  /* The store's name in the bar, once it is known. */
  const storeName = store?.name;
  useEffect(() => {
    if (storeName) navigation.setOptions({ title: storeName });
  }, [navigation, storeName]);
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
        const [fresh, token] = await Promise.all([
          getStore(storeId),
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
  const stats = page ? statsLine(page.stats) : null;
  const zone = store.timeZone ?? undefined;

  return (
    <View style={{ flex: 1 }}>
    <ScrollView
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{
        paddingHorizontal: gutter,
        paddingVertical: spacing(4),
        gap: spacing(4),
      }}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          tintColor={colors.accent}
          onRefresh={() => void refresh()}
        />
      }
    >
      <Card style={{ paddingTop: spacing(6), overflow: "hidden" }}>
        {/* The banner carries down behind the logo and the name, then
            fades into the card: the player cover's short strip. With no
            photo, the store's own green wash instead of an empty box. */}
        {store.coverUrl ? (
          <CoverBanner coverUrl={store.coverUrl} height={COVER_HEIGHT} fade />
        ) : (
          <View
            pointerEvents="none"
            style={{
              position: "absolute",
              left: 0,
              right: 0,
              top: 0,
              height: COVER_HEIGHT,
              backgroundColor: "rgba(206,252,132,0.10)",
              borderBottomWidth: 1,
              borderBottomColor: colors.border,
            }}
          />
        )}

        <View style={{ marginTop: HEADER_TOP, gap: spacing(1) }}>
          <View
            style={{
              width: LOGO,
              height: LOGO,
              borderRadius: radius.card,
              borderWidth: 4,
              borderColor: colors.surface,
              backgroundColor: colors.elevated,
              overflow: "hidden",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            {store.logoUrl ? (
              <RemoteImage uri={store.logoUrl} style={{ width: "100%", height: "100%" }} />
            ) : (
              <MaterialCommunityIcons
                name="storefront-outline"
                size={28}
                color={colors.textMuted}
              />
            )}
          </View>

          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              flexWrap: "wrap",
              gap: spacing(2),
              marginTop: spacing(2),
            }}
          >
            <Title>{store.name}</Title>
            {/* Two marks, never one inferred from the other: Verified is
                trust, Ultra is a product tier. */}
            {store.verified ? <VerifiedMark size={20} /> : null}
          </View>

          {store.ultra || store.founding ? (
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                flexWrap: "wrap",
                gap: spacing(2),
              }}
            >
              {store.ultra ? (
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
              ) : null}
              {store.founding ? <FoundingMark /> : null}
            </View>
          ) : null}

          {store.city || store.region ? (
            <Body>{[store.city, store.region].filter(Boolean).join(", ")}</Body>
          ) : null}
          {store.unclaimed ? <Muted>Unclaimed listing</Muted> : null}
          {/* "1.2k followers · 312 trades here", only numbers worth saying. */}
          {stats ? <Muted>{stats}</Muted> : null}
        </View>

        {/* Follow, Directions, Share. A guest's Follow starts sign-up. */}
        <View style={{ flexDirection: "row", alignItems: "center", gap: spacing(2) }}>
          <View style={{ flex: 1 }}>
            {signedIn === null ? null : signedIn && store.following !== undefined ? (
              <FollowStoreButton
                key={`${store.storeId}:${store.following}`}
                storeId={store.storeId}
                initial={store.following}
              />
            ) : (
              <Button label="Follow" onPress={() => navigation.navigate("CreateAccount")} />
            )}
          </View>
          {store.address ? (
            <IconAction
              icon="navigate-outline"
              label={DIRECTIONS}
              onPress={() =>
                void Linking.openURL(
                  directionsUrl(store.address ?? "", Platform.OS === "ios"),
                )
              }
            />
          ) : null}
          <IconAction
            icon="share-outline"
            label={SHARE}
            onPress={() =>
              void Share.share({ message: `${store.name} on cardflare`, url: `${API_BASE}/s/${store.storeId}` })
            }
          />
        </View>
      </Card>

      {/* The room, while one is on: its clocks, how many are looking for
          something, and the door. The banner's strip, on the page. */}
      {store.board?.liveNow && store.board.joinCode ? (
        <LiveStrip
          storeId={store.storeId}
          code={store.board.joinCode}
          onOpen={() => void join(store.board?.joinCode ?? "")}
        />
      ) : null}
      <ErrorLine message={joinError} />

      <StoreTabsBar current={tab} onChange={setTab} />

      {tab === "events" ? (
        <View style={{ gap: spacing(3) }}>
          {(store.upcoming ?? []).length === 0 ? (
            store.unclaimed ? (
              <Muted>Nothing on the calendar.</Muted>
            ) : (
              <Card>
                <Muted>{STORE_NIGHTS_EMPTY}</Muted>
                <Muted>{storeNightsEmptyHint(store.following === true)}</Muted>
              </Card>
            )
          ) : (
            groupNights(store.upcoming ?? [], store.timeZone ?? "UTC").map(({ night, every }) => (
              <Card key={night.eventId}>
                <Text style={{ color: colors.textPrimary, fontSize: 16, fontWeight: "700" }}>
                  {night.name}
                </Text>
                <Muted>
                  {every ? `${every} · next ${whenAt(night.startsAt)}` : whenAt(night.startsAt)}
                </Muted>
                {!night.live && night.boardOpensAt ? (
                  <Muted>{`Board opens ${whenAt(night.boardOpensAt)}`}</Muted>
                ) : null}
                <View
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    flexWrap: "wrap",
                    gap: spacing(3),
                  }}
                >
                  {night.goingCount !== undefined && night.phase !== null ? (
                    <GoingButton
                      eventId={night.eventId}
                      youGoing={night.youGoing ?? false}
                      goingCount={night.goingCount}
                      size="chip"
                    />
                  ) : null}
                  {night.joinCode ? (
                    <Tap
                      onPress={() =>
                        navigation.navigate("WhosGoing", { code: night.joinCode ?? "" })
                      }
                      accessibilityRole="link"
                    >
                      <Text style={{ color: colors.accent, fontSize: 13, fontWeight: "700" }}>
                        {"Who's going ›"}
                      </Text>
                    </Tap>
                  ) : null}
                </View>
                {night.live && night.joinCode ? (
                  <AsyncButton
                    label={OPEN_TRADE_ROOM}
                    pendingLabel="Opening…"
                    onPress={async () => {
                      if (night.joinCode) await join(night.joinCode);
                    }}
                  />
                ) : null}
              </Card>
            ))
          )}

          {(page?.past ?? []).length > 0 ? (
            <View style={{ gap: spacing(2) }}>
              <Tap onPress={() => setShowPast(!showPast)} accessibilityRole="button">
                <Text style={{ color: colors.textSecondary, fontSize: 14, fontWeight: "700" }}>
                  {`${PAST_EVENTS} (${page?.past.length ?? 0}) ${showPast ? "▾" : "▸"}`}
                </Text>
              </Tap>
              {showPast
                ? page?.past.map((night) => (
                    <Muted key={night.eventId}>{`${night.name} · ${whenAt(night.startsAt)}`}</Muted>
                  ))
                : null}
            </View>
          ) : null}
        </View>
      ) : null}

      {tab === "posts" ? (
        <View style={{ gap: spacing(3) }}>
          {(page?.posts ?? []).length === 0 ? <Muted>{NO_POSTS}</Muted> : null}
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
      ) : null}

      {tab === "about" ? (
        <Card>
          {store.description ? <Body>{store.description}</Body> : null}

          {store.hours ? (
            <View style={{ gap: spacing(0.5) }}>
              <Text
                style={{
                  color: store.openNow ? colors.success : colors.textSecondary,
                  fontWeight: "600",
                  fontSize: 14,
                }}
              >
                {store.openNow ? "Open now" : "Closed now"}
              </Text>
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
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing(1.5) }}>
              {store.games.map((game) => (
                <Text
                  key={game}
                  style={{
                    color: colors.textSecondary,
                    backgroundColor: colors.elevated,
                    borderColor: colors.border,
                    borderWidth: 1,
                    borderRadius: 999,
                    paddingHorizontal: spacing(2.5),
                    paddingVertical: spacing(0.5),
                    fontSize: 12,
                    fontWeight: "600",
                    overflow: "hidden",
                  }}
                >
                  {gameShortName(game)}
                </Text>
              ))}
            </View>
          ) : null}

          {/* Regulars: faces only for people you already follow. */}
          {page && regularsLine(page.regulars.faces.map((f) => f.displayName), page.regulars.total) ? (
            <View style={{ flexDirection: "row", alignItems: "center", gap: spacing(2) }}>
              <View style={{ flexDirection: "row" }}>
                {page.regulars.faces.slice(0, 4).map((face, index) => (
                  <View key={face.playerId} style={{ marginLeft: index === 0 ? 0 : -8 }}>
                    <PlayerAvatar
                      displayName={face.displayName}
                      seed={face.playerId}
                      avatarUrl={face.avatarUrl}
                      size={28}
                    />
                  </View>
                ))}
              </View>
              <Text style={{ flex: 1, color: colors.textSecondary, fontSize: 13 }}>
                {regularsLine(page.regulars.faces.map((f) => f.displayName), page.regulars.total)}
              </Text>
            </View>
          ) : null}

          {store.casePicks && store.casePicks.length > 0 ? (
            <View style={{ gap: spacing(1.5) }}>
              <Text style={{ color: colors.textPrimary, fontWeight: "600", fontSize: 14 }}>
                In the case this week
              </Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ gap: spacing(2) }}
              >
                {store.casePicks.map((pick, index) => (
                  <CardImage
                    key={pick.cardId}
                    imageUrl={pick.imageUrl}
                    width={64}
                    name={pick.cardName}
                    cardNumber={pick.cardNumber}
                    siblings={caseShelf}
                    position={index}
                  />
                ))}
              </ScrollView>
            </View>
          ) : null}

          {store.address ? (
            <Tap
              onPress={() =>
                void Linking.openURL(directionsUrl(store.address ?? "", Platform.OS === "ios"))
              }
              accessibilityRole="link"
              style={{ flexDirection: "row", gap: spacing(2), alignItems: "flex-start" }}
            >
              <Ionicons name="location-outline" size={16} color={colors.textMuted} />
              <Text style={{ flex: 1, color: colors.textSecondary, fontSize: 14 }}>
                {store.address}
              </Text>
            </Tap>
          ) : null}
          {store.phone ? (
            <Text
              style={{ color: colors.accent }}
              onPress={() => void Linking.openURL(`tel:${store.phone}`)}
            >
              {store.phone}
            </Text>
          ) : null}
          {store.website ? (
            <Text
              style={{ color: colors.accent }}
              onPress={() => void Linking.openURL(store.website!)}
            >
              {store.website}
            </Text>
          ) : null}

          {store.verified ? (
            <Muted>
              cardflare Verified means cardflare has confirmed that this profile is
              controlled by the listed business. It is not an endorsement or guarantee
              of the business.
            </Muted>
          ) : null}
        </Card>
      ) : null}

      {store.unclaimed ? (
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
      ) : null}

      {/* Attribution travels with the record. Overture Places is a mix
          of licences, so the line comes from the row, not a constant. */}
      {store.attribution ? <Muted>{`Listing data: ${store.attribution}`}</Muted> : null}
    </ScrollView>
    {/* A post's comments, the Feed's own sheet. */}
    <CommentsSheet
      postId={commentsFor}
      onClose={() => setCommentsFor(null)}
      onOpenProfile={(playerId) => navigation.navigate("PlayerProfile", { playerId })}
    />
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

/**
 * The Founding Store mark: one of the ten stores that got cardflare off
 * the ground, Ultra for life. An accent outline rather than a fill, so it
 * sits beside the Ultra line without shouting over the name.
 */
function FoundingMark() {
  return (
    <View
      accessibilityLabel="Founding Store"
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: spacing(1),
        borderColor: colors.accent,
        borderWidth: 1,
        borderRadius: 999,
        paddingHorizontal: spacing(2),
        paddingVertical: 2,
      }}
    >
      <Ionicons name="sparkles" size={12} color={colors.accent} />
      <Text
        style={{
          color: colors.accent,
          fontSize: 11,
          fontWeight: "700",
          letterSpacing: 0.6,
        }}
      >
        Founding Store
      </Text>
    </View>
  );
}
