import { Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import { mentionCardsOf } from "../card-mention-input";
import { openOfferThread } from "../view-offer";
import { toTab } from "../to-tab";
import { useTabReset } from "../tab-reset";
import { openComposer } from "../open-composer";
import { FirstFlareCard } from "../first-flare-card";
import { TRADERS_STRIP_ON_NEARBY, TradersStrip } from "../traders-strip";
import { useLabFlag } from "../lab-flags";
import { LabNearbyMutual, MUTUAL_ON_NEARBY } from "../lab/mutual-card";
import { LabYoursLink, labNearbyRank } from "../lab/nearby-lab";
import { LabPostMatch } from "../lab/feed-lab";
import { UI_EXPERIMENT } from "../ui-experiment";
import {
  type RouteProp,
  useFocusEffect,
  useIsFocused,
  useNavigation,
  useRoute,
} from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Animated, {
  interpolate,
  runOnJS,
  runOnUI,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";
import { Tour, useTourTarget } from "../tour";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  ActivityIndicator,
  Alert,
  Image,
  Linking,
  ScrollView,
  Text,
  View,
} from "react-native";

import type { StackParams, TabParams } from "../../App";
import { LOCAL_ENABLED } from "../local-enabled";
import { GoingButton } from "../going-button";
import { openRoom } from "../open-room";
import { followHref } from "../follow-href";
import {
  belongsToTab,
  blockPlayer,
  getFeed,
  listBinders,
  setLocalRadius,
  type BinderSummary,
  sectionHeading,
  type FeedEntry,
  type FeedTab,
  getMe,
  likePost,
  offerItemsOnPost,
  openLocalThread,
  rememberRoom,
  restorePost,
  serverMessage,
  storedAccessToken,
  takeDownPost,
  unblockPlayer,
  type Me,
} from "../api";
import { CardRail, tileWidth } from "../card-rail";
import { MatchMark } from "../match-mark";
import { FlareFeedCard } from "../flare-feed-card";
import { FlareFeedCardCompact } from "../flare-feed-card-compact";
import { feedViewFrom } from "../feed-views";
import { FlareCardsSheet, type FlareSheetPost } from "../flare-cards-sheet";
import { FlareProgressSheet } from "../flare-progress-sheet";

import { NightsCodeButton } from "./nights";
import { ReportSheet, type ReportTarget } from "../report-sheet";
import { SharePostSheet, type SharedPost } from "../share-post-sheet";
import { PostSocialRow, haveFor, type PostRef } from "../post-social";
import { PickupCards, PickupLine } from "../pickup-card";
import { SEE_EVENT, eventUpdateTitle, eventUpdateWhen } from "../event-update-copy";
import { StorePostCard } from "../store-post-card";
import {
  Body,
  Button,
  Card,
  CardImage,
  ErrorLine,
  Loading,
  Muted,
  Tap,
  Title,
  type ZoomPicks,
  type ZoomCard,
} from "../ui";
import { lastKnownCoords, silentCoords, type Coords } from "../location";
import { keepSame, movedEnough } from "../quiet-refresh";
import { FeedPerson } from "../feed-person";
import { agoFrom } from "../ago";
import { cachedPlayerId, readCache, rememberAccount, writeCache } from "../cache";
import { feedKeys } from "../feed-keys";
import { FILM_STEP } from "../film-window";
import { NearFilms, useFilmWindow } from "../near-films";
import { postSubject } from "../flare-copy";
import { prefetchComments } from "../comment-cache";
import { CommentsSheet } from "../comments-sheet";
import { PostedSpark } from "../ember-burst";
import { markFeedStale, onFeedStale } from "../feed-refresh";
import { UndoToast, type UndoOffer } from "../undo-toast";
import { refreshTick } from "../refresh-tick";
import {
  CollapsingHeader,
  HEADER_CONTENT_HEIGHT,
  onHeaderScroll,
  settleHeader,
  useHeaderScroll,
} from "../collapsing-header";
import { NearbyLocationAsk } from "../nearby-location-ask";
import { Spotlight, useSpotlightUp } from "../spotlight";
import { ReferralPopupOnFeed } from "../referrals";
import { FounderNoteOnFeed } from "../welcome-notes";
import { NearbyHeader } from "../nearby-parts";
import { planNearby } from "../nearby-plan";
import { answerDraft } from "../nearby-shared";
import {
  MatchesEntry,
  MessageIcon,
  WANTED_SUMMARY_ON_FEED,
  WantedSummaryCard,
} from "../wanted-near-you";
import { PlayerAvatar } from "../player-avatar";
import { VerifiedMark } from "../verified-mark";
import { API_BASE } from "../config";
import { colors, FEED_LOOK, gutter, radius, spacing } from "../theme";
import { useTabBarInset } from "../glass";
import { HUNTS_ENABLED } from "../hunts-enabled";
import { useUnread } from "../unread";
import { YoureHereBanner } from "../youre-here";

/**
 * The Feed tab — what is on, and who needs what you are holding.
 *
 * Scanning is not here. It used to be the card at the bottom of this
 * screen, and the founder cut it: "move the qr code scanner/code entry
 * to Room. No need to have that in the feed." Room is the tab you are
 * already opening when you are standing at a counter, and this one is
 * for reading. The stores a player follows are listed on the Room tab,
 * the one place that list lives; here a live one is a banner.
 */
/**
 * When the doors open, in the store's own clock — the website's `doorsAt`.
 *
 * A board days out needs a day and an hour and nothing else, and "open
 * since" is what the room's own formatter would say, which is true of an
 * event underway and wrong about every board this line is drawn for.
 */
function doorsAt(startsAt: string | null, timeZone: string): string {
  if (!startsAt) return "Taking Flares early";

  return `Doors ${new Intl.DateTimeFormat("en-US", {
    weekday: "long",
    hour: "numeric",
    minute: "2-digit",
    timeZone,
  }).format(new Date(startsAt))}`;
}

/**
 * What the two starter items say — the website's copy, word for word.
 *
 * Kept as data rather than two more branches below, because the pair are
 * the same card with different words in it and the shape is the
 * argument: a question, why it is worth answering, and one button.
 */
const STARTERS = {
  store: {
    icon: "map-marker-outline",
    headline: "Where do you play?",
    body: "Follow the store you play at and its events show up here, with who is going and who has the cards you want.",
    label: "Find your store",
  },
} as const;

/**
 * How wide a card is drawn, given how many are in the row.
 *
 * The founder, looking at a lone Flare in the deployed feed: "it looks a
 * little silly to have one single card on a thing." He was right - a
 * thumbnail the size of a thumbnail, marooned in a full-width card, reads
 * as a mistake rather than as one card.
 *
 * The art carries the weight of what is in the row. One card gets a
 * picture worth looking at; a row of them gets a rail of readable tiles.
 *
 * Two sizes, not three. There used to be a third, 48, that a row dropped
 * to once it held four or more - because the row WRAPPED, and four small
 * tiles were what fitted on one line at phone width. Rows scroll
 * sideways now, so nothing has to fit, and shrinking the art was only
 * ever paying for the wrap. A card at 48 was too small to recognise,
 * which on a row about which cards somebody is chasing is the point of
 * the row.
 *
 * The same numbers as the website's, pinned together by
 * tests/unit/app-feed-parity.test.ts: one product, one set of sizes.
 */

/**
 * How far past the top a thumb has to drag before releasing asks for a
 * new feed. Far enough to be deliberate, short enough to reach.
 */
const PULL_TRIGGER = 80;

/**
 * How much room the list keeps open under the header while a refresh
 * runs, with the spinner in the middle of it. The founder: "when
 * refreshing, it should 'hang' at the top of the screen and it won't go
 * back to normal view until its done refreshing" - the way iOS's own
 * control holds the content down, which the hand-drawn one never did:
 * the list snapped home on release and the spinner sat over the top of
 * whatever scrolled under it.
 */
const PULL_HOLD = 56;

/** The spinner's own height (ActivityIndicator "small"). */
const SPINNER_SIZE = 20;

/** The toast after a block lands, in the website's words. */
const BLOCKED_LINE = "Blocked. Their posts are hidden and they cannot message you.";

/* No picks yet on a post: one frozen object, so a card with nothing in
   its offer is handed the same props every paint. */
const NO_PICKS: ZoomPicks = Object.freeze({}) as ZoomPicks;

/**
 * The pull-to-refresh spinner, drawn rather than asked for.
 *
 * Grows and fades in with the drag, so the gesture has an answer while
 * it is still happening, and turns into a real spinner once the load
 * starts. It lives in the GAP the pull opens between the header and the
 * first post, centred in it, so it never sits over a post or the
 * header's logo; while the load runs the list holds that gap open
 * (PULL_HOLD) and the spinner stays in the middle of it.
 */
function PullSpinner({
  pull,
  hold,
  refreshing,
  top,
}: {
  pull: SharedValue<number>;
  hold: SharedValue<number>;
  refreshing: boolean;
  top: number;
}) {
  const style = useAnimatedStyle(() => {
    /* The gap is however far the content has come down: the pull, plus
       the spacer that holds it open while the load runs. */
    const gap = pull.value + hold.value;
    return {
      opacity: refreshing
        ? interpolate(gap, [SPINNER_SIZE, PULL_HOLD], [0, 1], "clamp")
        : interpolate(pull.value, [8, PULL_TRIGGER], [0, 1], "clamp"),
      transform: [
        {
          translateY: Math.max(0, (gap - SPINNER_SIZE) / 2),
        },
        {
          scale: refreshing
            ? 1
            : interpolate(pull.value, [8, PULL_TRIGGER], [0.6, 1], "clamp"),
        },
      ],
    };
  });

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        {
          position: "absolute",
          top,
          left: 0,
          right: 0,
          height: SPINNER_SIZE,
          alignItems: "center",
          zIndex: 5,
        },
        style,
      ]}
    >
      <ActivityIndicator size="small" color={colors.accent} />
    </Animated.View>
  );
}

/** How long ago, in the shortest form that is still true. */
/**
 * One person who asked for a card you hold, and the one thing to do
 * about it. The founder: "I should be able to DM them immediately -
 * with pressing a green DM button on that screen and it'll say
 * something like 'I have (insert card name here)' and it'll open a DM
 * with that card as a convo."
 *
 * The CARD leads this row, not the person: it answers "which of my
 * wants is out there", and the name is how you find them once you
 * know. The face still opens a profile. Every entry is an account,
 * because the button needs an inbox on the other end; the server
 * leaves a guest's want out rather than showing a row nobody can act
 * on.
 */
function WantedRow({
  entry,
  onOpenProfile,
  onOpenThread,
  onCompose,
}: {
  entry: Extract<FeedEntry, { kind: "wanted" }>["entries"][number];
  onOpenProfile: () => void;
  onOpenThread: (threadId: string) => void;
  /*
   * No conversation yet: a new one opens, inbox-style, with "I have
   * <card>. Are you looking to trade for it?" in the box - the same as
   * "Wanted near you". With a conversation already open the icon is
   * filled and opens it: nothing is said twice.
   */
  onCompose: () => void;
}) {

  return (
    <View style={{ gap: spacing(1.5) }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: spacing(2.5) }}>
        <View>
          <CardImage
            imageUrl={entry.card.imageUrl}
            width={44}
            name={entry.card.cardName}
            cardNumber={entry.card.cardNumber}
            youHave={
              entry.card.match ? { kind: entry.card.match, count: 0 } : undefined
            }
          />
          <MatchMark match={entry.card.match} />
        </View>
        {/* Whose it is. "Who do I walk over to" is half the question,
            and a name without a face is the half of it nobody
            recognises across a shop. */}
        <Tap
          accessibilityLabel={`Open ${entry.displayName ?? "this player"}'s profile`}
          onPress={onOpenProfile}
        >
          <PlayerAvatar
            displayName={entry.displayName ?? "A player"}
            seed={entry.playerId}
            avatarUrl={entry.avatarUrl}
            frame={entry.frame}
            ring={entry.ring}
            aura={entry.aura}
            size={28}
          />
        </Tap>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text
            numberOfLines={1}
            style={{ color: colors.textPrimary, fontWeight: "600" }}
          >
            {entry.card.cardName}
          </Text>
          <Text numberOfLines={1} style={{ color: colors.textMuted, fontSize: 12 }}>
            {[entry.displayName ?? "A player", entry.storeName, agoFrom(entry.when)]
              .filter(Boolean)
              .join(" · ")}
          </Text>
        </View>
        <MessageIcon
          messaged={Boolean(entry.threadId)}
          label={
            entry.threadId
              ? "Open the conversation"
              : `Message ${entry.displayName ?? "this player"} about ${entry.card.cardName}`
          }
          onPress={() => (entry.threadId ? onOpenThread(entry.threadId) : onCompose())}
        />
      </View>
    </View>
  );
}

/**
 * The CF mark, the logo since the soft look (theme.ts BRAND) - the
 * flame card it replaced was still drawn here. Wider than tall, so it
 * is sized by width and its height follows the artwork. The founder:
 * "the logo ... needs to be the new logo png, it still has the old card
 * logo."
 */
const CF_MARK = require("../../assets/cf-mark.png");
const CF_MARK_SOURCE = Image.resolveAssetSource(CF_MARK);
const CF_MARK_RATIO = CF_MARK_SOURCE.height / CF_MARK_SOURCE.width;

/** What the Feed keeps between visits: the header, and the items. */
interface CachedFeed {
  me: Me | null;
  items: FeedEntry[];
}

/**
 * How long a load waits for a first fix when the phone has no last
 * known place at all. With one, the Feed never waits (see `feedPlace`).
 * Without one, asking with no place can come back as the "tell us
 * where you are" card for somebody who already said yes, so the load
 * gives the fix this long, and no longer, before it goes without.
 */
const FIX_WAIT_MS = 2_500;

/*
 * WHERE THE FEED IS ASKED FROM, WITHOUT WAITING ON GPS.
 *
 * This used to be `await silentCoords()`, which takes a fix only when
 * it is under two minutes old and otherwise waits for a new one: the
 * whole Feed waited on the GPS for however long that took. Now a load
 * asks with the last place the phone already knows (up to a day old,
 * location.ts `lastKnownCoords`), at once, and a fresh fix is read
 * behind it; the load asks again only if the phone has really moved
 * (quiet-refresh.ts `movedEnough`).
 *
 * Still silent, as it always was: this reads a position we already
 * have permission for and shows no dialog to anybody who has not
 * granted one. The prompt belongs to a tap on the Nearby card, where
 * the words beside it say what it is for - iOS gives one chance at
 * that dialog forever, and spending it on a cold start spends it
 * badly. A null simply sends no coordinates, and the server falls
 * back to the player's ZIP.
 */
/* One fresh fix at a time, shared by whichever loads want it: the Feed
   and Nearby are two of this screen, and a pull can overlap a focus.
   Nothing is kept once it has answered. */
let fixing: Promise<Coords | null> | null = null;
function freshFix(): Promise<Coords | null> {
  if (!fixing) {
    fixing = silentCoords()
      .catch(() => null)
      .finally(() => {
        fixing = null;
      });
  }
  return fixing;
}

/** The place a load asks with, and whether a position may be read at all. */
async function feedPlace(): Promise<{ permitted: boolean; coords: Coords | null }> {
  const known = await lastKnownCoords();
  if (known.coords || !known.permitted) return known;
  /* Allowed, but the phone has no fix to hand (a restart, a long
     sleep). Rare; and the one case worth a short wait, because asking
     with no place can answer with the "tell us where you are" card. */
  const coords = await Promise.race([
    freshFix(),
    new Promise<null>((resolve) => setTimeout(() => resolve(null), FIX_WAIT_MS)),
  ]);
  return { permitted: true, coords };
}

/**
 * A post's name for itself, so a re-read can hand a row the object it
 * already drew (`keepSame`). Posts are what the list is made of and
 * what arrives above one another; every other kind is matched by where
 * it sits.
 */
const feedRowKey = (entry: unknown): string | null => {
  const item = entry as { kind?: unknown; postId?: unknown } | null;
  if (!item || typeof item.postId !== "string") return null;
  return item.kind === "hunt" || item.kind === "storePost"
    ? `${item.kind}:${item.postId}`
    : null;
};

/** A Feed post, in the shape both sheets read. */
const sheetPost = (item: Extract<FeedEntry, { kind: "hunt" }>): FlareSheetPost => ({
  postId: item.postId,
  posterName: item.displayName,
  direction: item.direction ?? "want",
  yours: item.yours,
  completed: item.completed ?? false,
  cards: item.cards,
  total: item.total,
});

/**
 * Everything a post on the Feed can ask the screen to do. One object,
 * the same one on every render (each door is a stable callback), so a
 * post's row is handed the props it already has and does not draw
 * again when something else on the screen changes.
 */
interface PostDoors {
  postRef: (item: { postId: string; yours: boolean; displayName: string }) => PostRef;
  toSignUp: () => void;
  setSharing: (post: SharedPost | null) => void;
  setCardsSheet: (post: (FlareSheetPost & { mode: "view" | "offer" }) | null) => void;
  setProgressSheet: (post: FlareSheetPost | null) => void;
  setReport: (target: ReportTarget | null) => void;
  takeDown: (postId: string) => Promise<void>;
  block: (playerId: string, name: string) => void;
  setPicksFor: (postId: string, next: ZoomPicks) => void;
  /** Opens a post's comments in the sheet (comments-sheet.tsx). */
  setCommentsFor: (postId: string) => void;
}

/**
 * One post on the Feed, in whichever of the three ways this viewer
 * reads it: a guest's read-only card, the compact view, or the card.
 *
 * MEMOISED, AND THAT IS THE POINT OF IT BEING ITS OWN COMPONENT. The
 * Feed holds up to 120 of these, and they were drawn inline in the
 * screen's own render: opening a sheet, ticking a card on one post, the
 * bell's dot changing, a pull starting and ending each drew all 120
 * again. Here a post draws again only when its own item, its own picks
 * or its own "5m ago" changes. `ago` is not drawn from: the card works
 * the label out itself, and this prop is how a post that has not
 * changed still gets its label moved on.
 */
const FeedPost = memo(function FeedPost({
  item,
  guest,
  view,
  picks,
  doors,
}: {
  item: Extract<FeedEntry, { kind: "hunt" }>;
  guest: boolean;
  view: ReturnType<typeof feedViewFrom>;
  picks: ZoomPicks;
  doors: PostDoors;
  /** The post's age as it reads now: see above. */
  ago: string;
}) {
  const navigation = useNavigation<NativeStackNavigationProp<StackParams>>();
  const {
    postRef,
    toSignUp,
    setSharing,
    setCardsSheet,
    setProgressSheet,
    setReport,
    takeDown,
    block,
    setPicksFor,
    setCommentsFor,
  } = doors;

  return guest ? (
    /*
     * The guest's read-only post. `post.yours` is set so the
     * card offers no "I have this" anywhere inside it (see
     * haveFor), and every door it does draw - heart, comments,
     * message, the face, Report - goes to sign-up rather than
     * to a call that would only answer 401. The heart's
     * promise rejects so it springs back unliked.
     */
    <FlareFeedCard
      item={item}
      post={{ ...postRef(item), yours: true }}
      onOpenProfile={toSignUp}
      onLike={async () => {
        toSignUp();
        throw new Error("guest");
      }}
      onOpenThread={toSignUp}
      onShare={toSignUp}
      onReport={toSignUp}
      picks={NO_PICKS}
      onPicks={() => {}}
    />
  ) : view === "compact" ? (
    /* The founder's compact view: art and a needed-count,
       everything else a tap away. See flare-feed-card-compact. */
    <FlareFeedCardCompact
      item={item}
      post={postRef(item)}
      onOpenProfile={(id) => navigation.navigate("PlayerProfile", { playerId: id })}
      onLike={(liked) => likePost(item.postId, liked)}
      onOpenThread={() => setCommentsFor(item.postId)}
      onShare={() =>
        setSharing({
          postId: item.postId,
          posterName: item.displayName,
          subject: postSubject(item),
        })
      }
      /* The same two doors the classic card keeps behind its
         three dots, so the menu is one menu in both views. */
      onViewAll={() => setCardsSheet({ ...sheetPost(item), mode: "view" })}
      onProgress={item.yours ? () => setProgressSheet(sheetPost(item)) : undefined}
      onTakeDown={item.yours ? () => void takeDown(item.postId) : undefined}
      onReport={
        item.yours
          ? undefined
          : () => setReport({ kind: "post", targetId: item.postId })
      }
      onBlock={
        item.yours || !item.playerId
          ? undefined
          : () => block(item.playerId, item.displayName)
      }
    />
  ) : (
    <FlareFeedCard
      item={item}
      post={postRef(item)}
      onOpenProfile={(id) => navigation.navigate("PlayerProfile", { playerId: id })}
      onLike={(liked) => likePost(item.postId, liked)}
      onOpenThread={() => setCommentsFor(item.postId)}
      onShare={() =>
        setSharing({
          postId: item.postId,
          posterName: item.displayName,
          subject: postSubject(item),
        })
      }
      onViewAll={() => setCardsSheet({ ...sheetPost(item), mode: "view" })}
      onProgress={item.yours ? () => setProgressSheet(sheetPost(item)) : undefined}
      onTakeDown={item.yours ? () => void takeDown(item.postId) : undefined}
      onReport={
        item.yours
          ? undefined
          : () => setReport({ kind: "post", targetId: item.postId })
      }
      /* Only a post with a player behind it: a store's has nobody to block. */
      onBlock={
        item.yours || !item.playerId
          ? undefined
          : () => block(item.playerId, item.displayName)
      }
      onOpenHunt={
        HUNTS_ENABLED ? (huntId) => navigation.navigate("Hunt", { huntId }) : undefined
      }
      picks={picks}
      onPicks={(next) => setPicksFor(item.postId, next)}
    />
  );
});


/*
 * The Feed's other posts drawn the way a Flare post is (FEED_LOOK
 * "open"): no panel and no line, edge to edge, only space between
 * posts (2026-12-22, the founder: "the posts should be
 * borderless to allow for more horizontal space").
 */
const OPEN_POST =
  FEED_LOOK === "open"
    ? {
        backgroundColor: "transparent",
        borderWidth: 0,
        borderRadius: 0,
        paddingHorizontal: 0,
        paddingTop: spacing(1),
        paddingBottom: spacing(4),
      }
    : undefined;

/** Off (2026-12-26): your binders and Flares live on your profile. */
const YOURS_ON_NEARBY = false;

export function HomeScreen({ mode = "following" }: { mode?: "following" | "nearby" }) {
  const navigation = useNavigation<NativeStackNavigationProp<StackParams>>();
  /* Tapping Feed (or Nearby) again: back to the top (tab-reset.ts). */
  const feedScroll = useRef<React.ComponentRef<typeof Animated.ScrollView>>(null);
  /* The list's top is -headerRoom, not 0: it starts under the floating
     header (contentOffset below). 0 left the first post half under it. */
  const toTop = (animated: boolean) =>
    feedScroll.current?.scrollTo({ y: -headerRoom, animated });
  useTabReset(() => toTop(true));
  /* Arrived from posting a Flare: the top, where it is (hub.tsx). */
  const arrivalParams = useRoute<RouteProp<TabParams, "Feed">>().params;
  const arrival = arrivalParams?.posted;
  useEffect(() => {
    if (arrival) toTop(false);
  }, [arrival]);
  const [me, setMe] = useState<Me | null>(null);
  /* /me has answered since this screen opened. `me` can be last visit's,
     painted or kept through a refresh that failed: good enough for how
     the Feed is drawn, not for saying something once (the note, the
     invite card), which may have been said since. */
  const [meFresh, setMeFresh] = useState(false);
  /* The founder's note (welcome-notes.tsx): /me says it is owed; closed
     here, it stays closed whatever a refresh of /me says after. */
  const focused = useIsFocused();
  const [founderNoteDone, setFounderNoteDone] = useState(false);
  /* The Nearby tour's stops (tour.tsx): Wanted near you, the ZIP ask. */
  const tourWanted = useTourTarget("nearby", "wanted");
  const tourLocation = useTourTarget("nearby", "location");
  /* What is on at the places you go, and who needs what you have. The
     website's Feed, from the same server answer. */
  const [feed, setFeed] = useState<FeedEntry[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  /* Which half of the server's feed this screen is: the Feed tab draws
     Following, the Nearby tab draws Nearby. They were two tabs at the
     top of one screen until Nearby took the Rooms slot in the bar; the
     founder: "this nearby feature, if it works, could be extremely
     helpful for people looking for cards." */
  const tab: FeedTab = mode;
  /* Nearby's reach in miles, from the server; null until it says. */
  const [nearbyMiles, setNearbyMiles] = useState<number | null>(null);
  /* The last distance the server said it has, to go back to when a new
     one does not save, and what the screen says then. */
  const savedMiles = useRef<number | null>(null);
  const [milesError, setMilesError] = useState<string | null>(null);
  const milesAsk = useRef(0);
  const labNearby = useLabFlag("nearby");
  const labFeed = useLabFlag("feed");
  /* Traders near you, once counted: the empty state says the right thing. */
  const [tradersCount, setTradersCount] = useState<number | null>(null);
  /* How this player wants the Feed drawn. Anything this build does not
     recognise reads as the original card - see feedViewFrom. */
  const view = feedViewFrom(me?.player.feedView);

  /*
   * Posts taken down this session, by id. The one the server has just
   * withdrawn leaves the list the moment it says ok, and STAYS gone
   * through the reload behind it, which may still read the old rows:
   * the audit of 2026-10-02 saw the toast at 0.6s and the post for 3
   * to 5s more. Undo takes the id back out before it restores.
   */
  const [hidden, setHidden] = useState<ReadonlySet<string>>(() => new Set());
  /*
   * No account on this phone: the Feed is the server's public sample
   * (guestSampleFeed), drawn read-only under a "How cardflare works"
   * card. A guest has nothing to filter, so the three tabs go and the
   * sample shows whole; every action on it is a door to sign-up.
   */
  const [guest, setGuest] = useState(false);
  /* The Feed tab only, never Nearby, and never for a guest. */
  const founderNoteOwed =
    mode === "following" &&
    !guest &&
    meFresh &&
    Boolean(me?.player.founderNote) &&
    !founderNoteDone;
  /*
   * "Know other collectors?" (referrals.tsx), once, after 3 active days.
   * Queued like the spotlight: it waits while the founder's note or the
   * + spotlight is up and comes after, never on top of either.
   */
  const spotlightUp = useSpotlightUp();
  const referralOwed =
    mode === "following" &&
    !guest &&
    meFresh &&
    Boolean(me?.player.referralPopup) &&
    !founderNoteOwed &&
    !spotlightUp;
  /* Your binders up for trade: Nearby's "Yours" (NearbyYours). */
  const [tradeBinders, setTradeBinders] = useState<BinderSummary[]>([]);
  const readTradeBinders = useCallback(() => {
    if (guest) return;
    listBinders()
      .then(({ binders }) => setTradeBinders(binders.filter((binder) => binder.forTrade)))
      .catch(() => {});
  }, [guest]);
  useEffect(() => {
    readTradeBinders();
  }, [readTradeBinders]);
  /* Which filter an item belongs under is decided in one place for both
     platforms, version skew and all. See `belongsToTab`. */
  const shownFor = (which: FeedTab) =>
    guest
      ? feed
      : feed.filter(
          (item) =>
            belongsToTab(item, which) &&
            !(item.kind === "hunt" && hidden.has(item.postId)),
        );
  const shown = shownFor(tab);
  /* The post whose comments are open in the sheet (comments-sheet.tsx). */
  const [commentsFor, setCommentsFor] = useState<string | null>(null);
  /* A friend's pickup opens its binder, its new cards marked NEW
     (2026-11-29). Null with no binder to open: the Trade binder of an
     older server, or no binder at all. */
  const openPickupBinder = (item: {
    playerId: string;
    binderId?: string | null;
    cardIds?: string[];
    cards: { cardId: string }[];
  }): (() => void) | null =>
    item.binderId
      ? () =>
          navigation.navigate("Binder", {
            playerId: item.playerId,
            binderId: item.binderId ?? "",
            fresh: (item.cardIds ?? item.cards.map((card) => card.cardId)).join(","),
          })
      : null;
  /* The threads of the first posts with comments, fetched quietly, so
     the comments sheet opens already full (comment-cache.ts). */
  const threadsAhead = shown
    .flatMap((item) =>
      "postId" in item &&
      typeof item.postId === "string" &&
      "comments" in item &&
      typeof item.comments === "number" &&
      item.comments > 0
        ? [item.postId]
        : [],
    )
    .slice(0, 10)
    .join(",");
  useEffect(() => {
    /* A guest's sample Feed has no threads to read: the server says no. */
    if (threadsAhead && !guest) prefetchComments(threadsAhead.split(","));
  }, [threadsAhead, guest]);
  const toSignUp = useCallback(
    () => navigation.navigate("CreateAccount"),
    [navigation],
  );
  /* The Flare being messaged from its paper plane, or null. */
  const [sharing, setSharing] = useState<SharedPost | null>(null);
  /* The post whose cards are open in the sheet, to read or to offer on. */
  const [cardsSheet, setCardsSheet] = useState<
    (FlareSheetPost & { mode: "view" | "offer" }) | null
  >(null);
  /*
   * ONE PICK STORE PER POST. Every offer in progress on the Feed, by
   * postId, flareId -> copies. A post's card reads and writes its own
   * entry, and the full-list sheet reads and writes the entry of the
   * post it is open on, so a card ticked in the viewer is the same pick
   * the sheet shows and the "N in your offer · Review" line counts.
   * For the page's life only; nothing stored.
   */
  const [picksByPost, setPicksByPost] = useState<Record<string, ZoomPicks>>({});
  const picksFor = (postId: string): ZoomPicks => picksByPost[postId] ?? NO_PICKS;
  const setPicksFor = useCallback(
    (postId: string, next: ZoomPicks) =>
      setPicksByPost((current) => ({ ...current, [postId]: next })),
    [],
  );
  /* Your own post, with its copies-found stepper open. */
  const [progressSheet, setProgressSheet] = useState<FlareSheetPost | null>(null);
  /* "Report" behind the three dots on somebody else's post. */
  const [report, setReport] = useState<ReportTarget | null>(null);
  /* "Taken down. Undo", for the minute the server allows. */
  const [undo, setUndo] = useState<UndoOffer | null>(null);
  const dismissUndo = useCallback(() => setUndo(null), []);

  /*
   * Refs beside the state, because `load` is a stable useCallback with
   * no dependencies — reading `feed` or `me` from its closure would
   * read whatever they were when the screen mounted. These are only
   * ever read, never rendered from.
   */
  /* False until the cached read has resolved, so nothing that means
     "you have nothing" is drawn before we know that is true. */
  const [hydrated, setHydrated] = useState(false);
  /*
   * False until the first real feed fetch has answered, either way. A
   * first run has no cache, so `hydrated` alone let "Nothing from people
   * yet" flash at somebody whose feed was still on its way.
   */
  const [feedSettled, setFeedSettled] = useState(false);
  /* The fetch failed and there was nothing to keep on screen: an error
     with a way to try again, never the empty state's "you have nothing". */
  const [feedFailed, setFeedFailed] = useState(false);
  /*
   * Which load is the newest. Focus, a pull, a post elsewhere and a sheet
   * closing each start one, and their answers land in any order; only
   * the newest may write, so an older response cannot paint over it.
   */
  const loadSeq = useRef(0);
  const feedReady = hydrated && feedSettled && !feedFailed;

  /*
   * The header follows the thumb, on the UI thread.
   *
   * The founder wanted Instagram's behaviour: the bar leaves as you go
   * down and comes back the moment you go up, from anywhere in the
   * list. Driving that from JavaScript stutters against the very
   * scroll it is following, which reads worse than not animating at
   * all — so the whole thing is worklets. See collapsing-header.tsx.
   */
  const insets = useSafeAreaInsets();
  const tabInset = useTabBarInset();
  const header = useHeaderScroll();
  /* Unread notices, for the dot on the bell (src/unread.ts). */
  const unread = useUnread();

  /*
   * How much of the top of the list the floating header covers. Named
   * once because four things have to agree about it: the inset, the
   * opening offset, the scrollbar, and the refresh spinner's perch.
   */
  const headerRoom = insets.top + HEADER_CONTENT_HEIGHT;

  /*
   * PULL TO REFRESH, DRAWN BY HAND.
   *
   * React Native's RefreshControl does not render in this app at all -
   * not here and not on Room, which also asks for one. Pinning
   * `refreshing` true produced no spinner AND no content displacement,
   * at any `progressViewOffset`, on a plain ScrollView as well as this
   * one. Measured on the simulator, not reasoned about.
   *
   * So the gesture is read off the scroll already being followed for
   * the header: how far past the top the thumb has dragged, and what to
   * do when it lets go.
   */
  const pull = useSharedValue(0);
  /*
   * THE HOLD: a spacer at the top of the list, 0 at rest and PULL_HOLD
   * while a pulled refresh runs. It pushes the content down rather than
   * asking the scroll view to rest lower - a changed contentInset does
   * not move the content in this app (measured on the simulator), the
   * same way RefreshControl never drew. Grows as the thumb lets go, so
   * the bounce lands on the gap; shrinks when the load is done, so the
   * content glides home.
   */
  const hold = useSharedValue(0);
  /* Worked out on the JS side: a worklet cannot call `spacing`. */
  const spacing4 = spacing(4);
  const holdStyle = useAnimatedStyle(() => ({
    height: hold.value,
    /* Cancels the container's gap, so at rest the spacer adds nothing. */
    marginBottom: -spacing4,
  }));

  const askForRefresh = useCallback(() => {
    if (refreshingRef.current) return;
    void refresh();
  }, []);

  /* Which posts are near enough to draw their live rings
     (film-window.ts): told in steps, not every frame, because that half
     runs in JavaScript and the scroll does not. */
  const films = useFilmWindow();
  const filmStep = useSharedValue(0);
  const filmsScrolledTo = films.scrolledTo;

  /* Whether the pull has crossed the trigger on this drag, so the tick
     fires once at the crossing and not on every frame past it. */
  const armed = useSharedValue(false);

  const onScroll = useAnimatedScrollHandler({
    onScroll: (event) => {
      onHeaderScroll(header, event.contentOffset.y);
      const step = Math.round(event.contentOffset.y / FILM_STEP);
      if (step !== filmStep.value) {
        filmStep.value = step;
        runOnJS(filmsScrolledTo)(event.contentOffset.y);
      }
      /* Past the top is a negative offset, and the inset puts the top at
         `-headerRoom` rather than at zero. */
      pull.value = Math.max(0, -(event.contentOffset.y + headerRoom));
      /* The tick, the instant the indicator becomes solid: the founder
         asked for "a small haptic vibration when it pulls all the way
         up to refresh". Re-arms if the thumb backs off, so a wobble at
         the line does not buzz twice. */
      if (pull.value >= PULL_TRIGGER && !armed.value) {
        armed.value = true;
        runOnJS(refreshTick)();
      } else if (pull.value < PULL_TRIGGER * 0.75 && armed.value) {
        armed.value = false;
      }
    },
    /* On release. The threshold is the distance the indicator takes to
       become solid, so it commits exactly when it looks committed. */
    onEndDrag: () => {
      armed.value = false;
      if (pull.value >= PULL_TRIGGER) runOnJS(askForRefresh)();
    },
  });

  const settle = () => {
    runOnUI(settleHeader)(header);
  };
  /* Read from a worklet's callback, where state would be a frame late
     and could start a second load over the first. */
  const refreshingRef = useRef(false);
  const feedRef = useRef<FeedEntry[]>([]);
  const meRef = useRef<Me | null>(null);

  useEffect(() => {
    feedRef.current = feed;
    meRef.current = me;
  }, [feed, me]);

  /*
   * The cached feed, painted once on the very first mount.
   *
   * Separate from `load` and deliberately fire-and-forget: it races the
   * network on purpose and loses gracefully. If the real feed lands
   * first, `feedRef` is no longer empty and this does nothing rather
   * than replacing fresh content with old.
   */
  useEffect(() => {
    let live = true;

    void (async () => {
      const token = await storedAccessToken();
      if (!token || !live) return;

      const id = await cachedPlayerId();
      if (!id || !live) return;

      const cached = await readCache<CachedFeed>("feed", id);
      if (!cached || !live || feedRef.current.length > 0) return;

      if (cached.me) setMe((current) => current ?? cached.me);
      setFeed(cached.items);
    })().finally(() => {
      /* Hit or miss, the question has been asked and answered — so
         anything that depends on "is the feed really empty" can now
         be trusted to mean it. */
      if (live) setHydrated(true);
    });

    return () => {
      live = false;
    };
  }, []);

  /*
   * One loader, shared by arriving at the screen and by pulling it down.
   *
   * `alive` rather than a bare boolean so a pull that resolves after the
   * tab has been left does not set state on a gone screen - and so the
   * two entry points cannot drift into two slightly different loads.
   */
  const loadOnce = useCallback(async (alive: () => boolean) => {
    if (!(await storedAccessToken())) {
      if (alive()) {
        setGuest(true);
        setMe(null);
        setMeFresh(false);
      }
      /* The public sample, never cached: it is nobody's feed, and the
         cache is keyed to an account a guest does not have. */
      try {
        const fresh = await getFeed((await feedPlace()).coords);
        if (alive()) {
          setFeed(fresh.items);
          setFeedFailed(false);
        }
      } catch {
        /* The same as an account's: what is up stays, and a screen with
           nothing on it says it could not load. */
        if (alive()) setFeedFailed(feedRef.current.length === 0);
      }
      return;
    }
    if (alive()) setGuest(false);

    /*
     * The account and the feed are asked for TOGETHER. They were one
     * after the other, so the Feed's own request did not leave until
     * /me had come back; neither needs the other's answer to be asked.
     */
    const meRequest = getMe();
    const placeRequest = feedPlace();
    const feedRequest = placeRequest.then((place) => getFeed(place.coords));
    /* Awaited in its own try below. This only stops a feed that failed
       while /me was still out from being reported as unhandled. */
    feedRequest.catch(() => {});

    /*
     * Last open's feed, painted before this one has loaded.
     *
     * The founder: "it is quite disorienting opening the app and it
     * slowly loads all of the elements and they all kinda pop down."
     * The layout is settled before the network is, and the real load
     * below overwrites it a moment later.
     *
     * Only when there is nothing on screen yet. A pull-to-refresh must
     * never replace what somebody is looking at with an older copy of
     * it, and neither must returning to the tab.
     */
    const account = (async (): Promise<Me | null> => {
      try {
        const fresh = await meRequest;
        if (alive()) {
          setMe(fresh);
          setMeFresh(true);
        }
        /* The signed-in account's own id: the one place the cache's
           pointer is set (cache.ts). */
        void rememberAccount(fresh.player.id);
        return fresh;
      } catch {
        /* Offline or mid-refresh. The account on screen stays, the way
           the feed does: dropping it redrew every post in the other view
           for somebody who had picked Compact, over one bad request. The
           cache still knows who it belongs to, so a feed can be painted
           from it even when `me` failed - which is the case where
           painting matters most. */
        return null;
      }
    })();

    /* Its own try: the feed is the screen's headline, but a feed that
       failed must not take the locals list down with it. */
    try {
      const place = await placeRequest;
      const fresh = await feedRequest;
      /* With no account on screen yet (a first run, nothing cached) the
         Feed waits for /me as it always did: the view it is drawn in is
         the player's own setting, and drawing first and switching after
         is the pop-in this screen exists to avoid. */
      if (!meRef.current) await account;
      if (alive()) {
        /* Rows that say what they said keep the object they were drawn
           from, so only what changed draws again (see FeedPost). */
        setFeed((current) => keepSame(current, fresh.items, feedRowKey));
        setFeedFailed(false);
        if (typeof fresh.radius === "number") {
          savedMiles.current = fresh.radius;
          setNearbyMiles(fresh.radius);
        }
      }

      /* Written after a load that worked, so the cache can only ever
         hold a feed that was real. */
      const mine = await account;
      if (mine)
        void writeCache("feed", mine.player.id, {
          me: mine,
          items: fresh.items,
        } satisfies CachedFeed);

      /*
       * The fresh fix, behind what is already on screen. Asked again
       * once, and only when the phone is more than about a mile from
       * where the request above said it was; under that the answer is
       * the same list. Not a pull, so no spinner, and dropped if a
       * newer load has started (that one asks with the newer place).
       */
      if (place.permitted) {
        void freshFix().then(async (fix) => {
          if (!alive() || !movedEnough(place.coords, fix)) return;
          try {
            const again = await getFeed(fix);
            if (!alive()) return;
            setFeed((current) => keepSame(current, again.items, feedRowKey));
            if (typeof again.radius === "number") {
              savedMiles.current = again.radius;
              setNearbyMiles(again.radius);
            }
            if (mine)
              void writeCache("feed", mine.player.id, {
                me: mine,
                items: again.items,
              } satisfies CachedFeed);
          } catch {
            /* What is on screen is a real feed; it stays. */
          }
        });
      }
    } catch {
      /*
       * A failed feed no longer empties the screen when there is
       * something cached to keep. Blanking a feed somebody can see
       * because the network blinked is the pop-in complaint in its
       * worst form — it removes content rather than adding it late.
       */
      if (alive() && feedRef.current.length === 0) setFeed([]);
      if (alive()) setFeedFailed(feedRef.current.length === 0);
    }
    /* Both answers are in before the load is called done, as before. */
    await account;
  }, []);

  /* Every load goes through here: newest wins, and the first answer,
     whichever way it went, lets the empty states speak. */
  const load = useCallback(
    async (alive: () => boolean) => {
      const seq = ++loadSeq.current;
      const newest = () => alive() && seq === loadSeq.current;
      try {
        await loadOnce(newest);
      } finally {
        if (newest()) setFeedSettled(true);
      }
    },
    [loadOnce],
  );

  /*
   * How far Nearby looks. The chip changes at once; a distance that did
   * not save goes back to the one that did, and says so. It used to stay
   * on the new one over a list still drawn to the old.
   */
  const changeMiles = useCallback(
    async (miles: number) => {
      const ask = ++milesAsk.current;
      setMilesError(null);
      setNearbyMiles(miles);
      try {
        await setLocalRadius(miles);
        savedMiles.current = miles;
      } catch {
        /* A later tap is the one that counts now. */
        if (ask !== milesAsk.current) return;
        setNearbyMiles(savedMiles.current);
        setMilesError("Could not change the distance. Try again in a moment.");
        return;
      }
      await load(() => true);
    },
    [load],
  );

  /*
   * Arrived from posting: a line at the top says the Flare is going up,
   * then that it is up, so the Feed never sits there looking unchanged.
   * The founder: "there should be some type of loading thing or visual
   * context that your flare is posting so you're not like wtf where is
   * my flare." The fresh read is the one that brings the post in.
   */
  const [posting, setPosting] = useState<"posting" | "up" | null>(null);
  /* The latest load, read when the post arrives: the line's timers do not
     restart every time the Feed's own loader is rebuilt. */
  const loadRef = useRef(load);
  loadRef.current = load;
  useEffect(() => {
    if (!arrival) return;
    let live = true;
    setPosting("posting");
    void loadRef.current(() => live).finally(() => {
      if (!live) return;
      setPosting("up");
      /* The fresh Feed is in: its top, where the new post is. */
      toTop(true);
      setTimeout(() => {
        if (live) setPosting(null);
      }, 3200);
    });
    return () => {
      live = false;
    };
  }, [arrival]);

  useFocusEffect(
    useCallback(() => {
      let live = true;
      void load(() => live);

      return () => {
        live = false;
      };
    }, [load]),
  );

  /*
   * Reload the moment something worth showing happens, rather than
   * waiting to be looked at.
   *
   * A tab screen stays mounted behind whichever tab is on top, so
   * posting a Flare and then tapping Feed used to start the fetch AT
   * the tap. The founder wanted the opposite: "when I post a flare, it
   * immediately begins a refresh on the main feed so i can click feed
   * instantly and itll already be there."
   *
   * Not a pull, so `refreshing` stays false and no spinner appears for
   * something the viewer did not ask to watch.
   */
  useEffect(() => onFeedStale(() => void load(() => true)), [load]);

  /*
   * Pull to refresh, which the most-reopened screen in the app did not
   * have. Without it there is no way to ask for new content, which
   * quietly teaches that reopening is pointless - the exact opposite of
   * what a feed is for.
   */
  const refresh = async () => {
    refreshingRef.current = true;
    setRefreshing(true);
    /* Open the gap as the list springs back, so it comes to rest held. */
    hold.value = withTiming(PULL_HOLD, { duration: 220 });
    try {
      await load(() => true);
    } finally {
      /* Close it, and only then call the refresh over, so the spinner
         stays in the gap until the content has slid home. */
      hold.value = withTiming(0, { duration: 260 });
      await new Promise((resolve) => setTimeout(resolve, 260));
      refreshingRef.current = false;
      setRefreshing(false);
    }
  };

  /**
   * The post behind a hunt, with the one call "Offer" makes: one send
   * for one card or for every pick, so the poster gets one notice.
   *
   * The server's answer comes back FIRST and the Feed reloads behind
   * it. It used to await the reload, and the reload is the four to
   * seven seconds the founder felt: "the tap still takes over five
   * seconds". The review's "Sending…" now settles when the server
   * answers; the viewer marks its cards from the result, and the
   * reload only repaints the carousel later so the card reads OFFERED
   * and the count under it moves without a pull.
   */
  const postRef = useCallback(
    (item: {
      postId: string;
      yours: boolean;
      displayName: string;
      playerId?: string | null;
      acceptsTrade?: boolean;
      acceptsCash?: boolean;
    }): PostRef => ({
      postId: item.postId,
      yours: item.yours,
      posterName: item.displayName,
      accepts: { trade: item.acceptsTrade !== false, cash: item.acceptsCash === true },
      /* An offer is a message in your conversation with the poster now
         (posts.ts offerItems); a guest's post keeps it in its thread. */
      viewOffer: () =>
        item.playerId
          ? void openOfferThread(navigation, item.playerId)
          : setCommentsFor(item.postId),
      offer: async (items, message) => {
        const result = await offerItemsOnPost(item.postId, items, message);
        /* OFFERED at once. The founder: "immediately visually show that
         I've made an offer on it without having to refresh the feed."
         The cards the server took are patched on this post here, so the
         carousel's badge, the line under the card and the viewer's strip
         all read offered before the reload confirms it. */
        const taken = new Set(
          items
            .map((line) => line.flareId)
            .filter((id) => !result.refused.includes(id)),
        );
        if (taken.size > 0) {
          setFeed((current) =>
            current.map((entry) =>
              entry.kind === "hunt" && entry.postId === item.postId
                ? {
                    ...entry,
                    cards: entry.cards.map((card) =>
                      card.flareId && taken.has(card.flareId)
                        ? { ...card, state: "offered" as const, youOffered: true }
                        : card,
                    ),
                  }
                : entry,
            ),
          );
        }
        void load(() => true);
        return result;
      },
    }),
    [load],
  );

  const enter = async (raw: string) => {
    await rememberRoom(raw.trim().toUpperCase());
    openRoom(navigation);
  };

  /**
   * "Take down" on your own post: the cards withdrawn everywhere and
   * nothing announced. The post leaves the list the moment the server
   * says yes (hidden by id, so a reload that still carries it cannot
   * bring it back), the Feed is marked stale so the next read agrees,
   * and the toast holds the undo for a minute. Undo unhides, puts the
   * same rows back and reloads.
   */
  const takeDown = useCallback(
    async (postId: string) => {
      try {
        const result = await takeDownPost(postId);
        if (!result.ok) throw new Error("refused");
        setHidden((current) => new Set(current).add(postId));
        setFeed((current) =>
          current.filter(
            (entry) => !(entry.kind === "hunt" && entry.postId === postId),
          ),
        );
        markFeedStale();
        if (result.flareIds.length === 0) return;
        setUndo({
          key: `${postId}:${Date.now()}`,
          message: "Taken down.",
          onUndo: async () => {
            setHidden((current) => {
              const next = new Set(current);
              next.delete(postId);
              return next;
            });
            await restorePost(postId, result.flareIds).catch(() =>
              Alert.alert("Could not put that back"),
            );
            await load(() => true);
          },
        });
      } catch {
        /* The post is still up, so it is said: the menu had closed and
           nothing else on screen would. */
        Alert.alert("Could not take that down", "Try again in a moment.");
      }
    },
    [load],
  );

  /**
   * "Block" on somebody else's post: the profile's question in the
   * profile's words, then `blockPlayer`, and every post of theirs
   * leaves the list at once, the way a take-down does. The toast says
   * what happened in the website's words and holds an undo, because a
   * block from a menu is one tap from a slip and Unblock is otherwise
   * a trip to Settings.
   */
  const blockNow = useCallback(
    async (playerId: string) => {
      try {
        await blockPlayer(playerId);
        setFeed((current) =>
          current.filter(
            (entry) => !(entry.kind === "hunt" && entry.playerId === playerId),
          ),
        );
        markFeedStale();
        setUndo({
          key: `block:${playerId}:${Date.now()}`,
          message: BLOCKED_LINE,
          onUndo: async () => {
            await unblockPlayer(playerId).catch(() =>
              Alert.alert(
                "Could not unblock them",
                "Unblock is also in Settings, under Privacy & safety.",
              ),
            );
            await load(() => true);
          },
        });
      } catch {
        /* A block that did not happen must never look like one that did.
           The words the chat screen uses (thread.tsx). */
        Alert.alert("Could not block them", "Try again in a moment.");
      }
    },
    [load],
  );
  const block = useCallback(
    (playerId: string, name: string) => {
      Alert.alert(
        `Block ${name}?`,
        "You will not see their posts, and neither of you can message the other. They are not told.",
        [
          { text: "Keep", style: "cancel" },
          {
            text: "Block",
            style: "destructive",
            onPress: () => void blockNow(playerId),
          },
        ],
      );
    },
    [blockNow],
  );

  /* The doors every post is handed: see PostDoors. Each one is stable,
     so this object is the same one for the screen's life. */
  const doors = useMemo<PostDoors>(
    () => ({
      postRef,
      toSignUp,
      setSharing,
      setCardsSheet,
      setProgressSheet,
      setReport,
      takeDown,
      block,
      setPicksFor,
      setCommentsFor,
    }),
    [postRef, toSignUp, takeDown, block, setPicksFor],
  );

  /*
   * Where a notice's button goes on a phone.
   *
   * The link is stored as a website path, because that is the one form
   * both platforms can read and the only form the database accepts. The
   * handful the app has a screen for are routed to it; anything else
   * opens the website, which is honest — the button always ends up
   * where its label said it would.
   */
  const follow = (href: string) => {
    void followHref(navigation, href).catch(() => {});
  };

  /*
   * One tab's list: what is loading, what failed, the items under
   * their headings, and the tab's own empty state. Drawn once per page
   * of the pager, so each tab keeps its items and its place.
   */
  const tabContent = (tab: FeedTab) => {
    /* Nearby is a trade room, not the whole of what the server files
       under it: see nearby-plan.ts. */
    const all = shownFor(tab);
    const plan = tab === "nearby" && !guest ? planNearby(all) : null;
    /*
     * YOURS, FIRST. Nearby only ever showed other players, so a Flare
     * posted from here never appeared here - the founder: "when you post
     * a flare it doesn't even go in this screen so kinda seems
     * redundant." Your open Flares (the three newest) lead the tab under
     * "Yours", with your trade binders: what players near you see of you.
     */
    const mine = plan
      ? feed
          .filter(
            (item) =>
              item.kind === "hunt" &&
              item.yours &&
              !item.completed &&
              !hidden.has(item.postId),
          )
          .slice(0, 3)
      : [];
    /* Your own binders and Flares are not on Nearby (2026-12-26): they
       live on your profile, and Nearby is what is around you. */
    const showsYours =
      YOURS_ON_NEARBY &&
      !labNearby &&
      plan !== null &&
      !plan.ask &&
      (mine.length > 0 || tradeBinders.length > 0);
    /* Experiment "nearby" (src/lab-flags.ts): who to trade with first,
       your own Flares and binders behind one quiet link instead. */
    const listed = plan
      ? labNearby
        ? [...plan.items].sort((a, b) => labNearbyRank(a) - labNearbyRank(b))
        : [...mine, ...plan.items]
      : all;
    /* The old "Wanted near you" card is off (Nearby matches has one home,
       the row at the top of Nearby), and with it its section heading. */
    const shown = WANTED_SUMMARY_ON_FEED
      ? listed
      : listed.filter((item) => item.kind !== "nearbyMatch");
    const sectionsShown = new Set(shown.map((item) => item.section)).size;
    /* Rows keyed by what they are, not where they sit: see feed-keys.ts. */
    const shownKeys = feedKeys(shown);
    return (
      <View
        style={{ gap: spacing(4) }}
        onLayout={(event) => films.listAt(event.nativeEvent.layout.y)}
      >
        {/*
         * Where, then who, then what: the distance first, as the tab's one
         * filter; traders near you under it (the UI experiment,
         * src/ui-experiment.ts); the Flares after. No boxes - the founder,
         * of this tab: "weird to have those text blocks then more text
         * between them." The store banner above all of it stays first.
         */}
        {/* No All / Matches row over the Feed (2026-12-25): the founder,
            "too cluttered imo". */}
        {plan ? (
          <NearbyHeader
            miles={nearbyMiles}
            onRadius={(miles) => void changeMiles(miles)}
          />
        ) : null}
        {plan && milesError ? <ErrorLine message={milesError} /> : null}
        {/* Nearby matches' one home (2026-12-26): a row, into the list. */}
        {plan && !plan.ask ? (
          <View ref={tourWanted} collapsable={false}>
            <MatchesEntry onOpen={() => navigation.navigate("WantedNearYou")} />
          </View>
        ) : null}
        {/* The Mutual matches cards are off on Nearby (2026-12-26): Nearby
            matches puts two-way trades first, behind the Matches row. */}
        {plan && !plan.ask && MUTUAL_ON_NEARBY ? <LabNearbyMutual radius={nearbyMiles} /> : null}
        {/* Traders near you is off on Nearby (2026-12-26): the Matches row
            above is the same people, in one place. */}
        {plan && UI_EXPERIMENT && TRADERS_STRIP_ON_NEARBY && !plan.ask ? (
          <TradersStrip onCount={setTradersCount} />
        ) : null}
        {/* Nothing here works without a place, so the ask comes first. */}
        {plan?.ask ? (
          <View ref={tourLocation} collapsable={false}>
          <Card>
            <Title>See Flares near you</Title>
            <NearbyLocationAsk
              intro="Tell us roughly where you are and we’ll show what players around you are looking for and trading."
              saveLabel="Show Flares near me"
              onDone={() => void load(() => true)}
            />
          </Card>
          </View>
        ) : null}
            {/*
             * The Feed leads. Everything here is derived - nobody posts to it -
             * so a pilot with six players still opens something worth reading.
             * The website's two item kinds, in the website's order: people
             * before places, because a board will still be there tomorrow and
             * somebody needing a card you are holding will not.
             */}
            {/*
             * A kind this build has never heard of draws NOTHING.
             *
             * The server ships on Vercel's clock and the app on TestFlight's, so
             * a phone meets item kinds newer than itself as a matter of routine.
             * This chain used to end in the board branch, so an unknown kind was
             * rendered AS a board - a card with an undefined title and a button
             * to an undefined room. That is how the website and the app came to
             * show different feeds the week the new kinds landed.
             */}
            {/*
             * Until the cached read has answered, the list area is a spinner,
             * not an empty column. The founder: "the 'loading' screen
             * everywhere needs to be updated." Nothing that means "you have
             * nothing" is drawn before we know that is true.
             */}
            {(!hydrated || !feedSettled) && !feedFailed && shown.length === 0 && (
              <Loading />
            )}

            {/* The first load failed and nothing was cached to keep. */}
            {feedFailed && shown.length === 0 && (
              <Card>
                <Title>Couldn&rsquo;t load the Feed</Title>
                <Body>Check your connection and try again.</Body>
                <Button
                  label="Try again"
                  variant="secondary"
                  onPress={() => void refresh()}
                />
              </Card>
            )}

            {YOURS_ON_NEARBY && labNearby && plan && !plan.ask && (mine.length > 0 || tradeBinders.length > 0) ? (
              <LabYoursLink
                flares={mine.length}
                binders={tradeBinders.length}
                onPress={() => navigation.navigate("Binders")}
              />
            ) : null}
            {showsYours ? (
              <NearbyYours
                binders={tradeBinders}
                onBinder={(binderId) => navigation.navigate("Binder", { binderId })}
              />
            ) : null}
            {shown.map((item, index) => {
              const body =
                item.kind === "nearbyMatch" ? (
                  /* WANTED NEAR YOU: the top cards, a few faces each,
                     and the way into everybody (screens/wanted.tsx).
                     Nothing from a server too old to send the summary. */
                  item.summary && WANTED_SUMMARY_ON_FEED ? (
                    <View key={`nearby-match-${index}`} collapsable={false}>
                      <WantedSummaryCard
                        summary={item.summary}
                        onOpen={(cardId) =>
                          navigation.navigate(
                            "WantedNearYou",
                            cardId ? { cardId } : undefined,
                          )
                        }
                      />
                    </View>
                  ) : null
                ) : item.kind === "wanted" ? (
                  <Card
                    key={`wanted-${index}`}
                    style={{ borderColor: `${colors.accent}66` }}
                  >
                    {/* The number IS the item. It moves on its own, which is the
                    whole reason to open the app again on a Tuesday. */}
                    <Title>
                      {`${item.total} ${
                        item.total === 1 ? "player wants" : "players want"
                      } a card you're holding`}
                    </Title>
                    <Muted>They already asked. Tell them you have it.</Muted>

                    <View style={{ gap: spacing(2.5) }}>
                      {item.entries.map((entry) => (
                        <WantedRow
                          key={`${entry.playerSessionId}-${entry.card.cardId}`}
                          entry={entry}
                          onOpenProfile={() =>
                            navigation.navigate("PlayerProfile", {
                              playerId: entry.playerId,
                            })
                          }
                          onOpenThread={(threadId) =>
                            navigation.navigate("LocalThread", { threadId })
                          }
                          onCompose={() =>
                            navigation.navigate("NewMessage", {
                              ask: { kind: "flare", id: entry.flareId },
                              withName: entry.displayName ?? "A player",
                              withPlayerId: entry.playerId,
                              withAvatarUrl: entry.avatarUrl,
                              cardName: entry.card.cardName,
                              imageUrl: entry.card.imageUrl,
                              draft: answerDraft(entry.card.cardName),
                            })
                          }
                        />
                      ))}
                    </View>

                    {item.total > item.entries.length ? (
                      <Muted>
                        {`+${item.total - item.entries.length} more across your stores`}
                      </Muted>
                    ) : null}
                  </Card>
                ) : item.kind === "storePost" ? (
                  /* A store you follow, saying something. The website's card,
                     drawn natively; see store-post-card. */
                  <StorePostCard
                    key={`store-post-${item.postId}`}
                    item={item}
                    onOpenStore={(storeId) =>
                      navigation.navigate("StoreProfile", { storeId })
                    }
                    onLike={(liked) => likePost(item.postId, liked)}
                    onOpenThread={() =>
                      setCommentsFor(item.postId)
                    }
                  />
                ) : item.kind === "eventUpdate" ? (
                  /* A night a store you follow just changed: back up in
                     the stream, saying what is true now. The website's
                     card, natively. */
                  <Card key={`event-update-${item.eventId}-${item.postedAt}`} style={OPEN_POST}>
                    <Tap
                      onPress={() =>
                        navigation.navigate("StoreProfile", { storeId: item.storeId })
                      }
                      accessibilityRole="link"
                    >
                      <Text style={{ color: colors.accent, fontSize: 14, fontWeight: "600" }}>
                        {item.storeName}
                      </Text>
                    </Tap>
                    <Text
                      style={{
                        color: item.cancelled ? colors.danger : colors.textPrimary,
                        fontSize: 16,
                        fontWeight: "700",
                      }}
                    >
                      {eventUpdateTitle(item.cancelled, item.eventName)}
                    </Text>
                    {eventUpdateWhen(item.cancelled, item.startsAt, item.timeZone) ? (
                      <Muted>
                        {eventUpdateWhen(item.cancelled, item.startsAt, item.timeZone)}
                      </Muted>
                    ) : null}
                    {!item.cancelled && item.code ? (
                      <Button
                        label={SEE_EVENT}
                        variant="secondary"
                        onPress={() => void enter(item.code ?? "")}
                      />
                    ) : null}
                  </Card>
                ) : item.kind === "announcement" ? (
                  <Card key={`announcement-${index}`} style={OPEN_POST}>
                    <View
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        gap: spacing(2),
                      }}
                    >
                      {/* The mark, not a face. There is no cardflare player and
                      this is the item that has to look like it knows that. */}
                      <View
                        style={{
                          width: 40,
                          height: 40,
                          borderRadius: 20,
                          borderWidth: 1,
                          borderColor: colors.border,
                          backgroundColor: colors.elevated,
                          alignItems: "center",
                          justifyContent: "center",
                        }}
                      >
                        <Image
                          source={CF_MARK}
                          style={{
                            width: 24,
                            height: 24 * CF_MARK_RATIO,
                            resizeMode: "contain",
                          }}
                        />
                      </View>
                      <View style={{ flexShrink: 1 }}>
                        <Title>{item.headline}</Title>
                        <Muted>cardflare</Muted>
                      </View>
                    </View>

                    <Body>{item.body}</Body>

                    {item.linkLabel && item.linkHref ? (
                      <Button
                        label={item.linkLabel}
                        variant="secondary"
                        onPress={() => follow(item.linkHref as string)}
                      />
                    ) : null}
                  </Card>
                ) : item.kind === "start" && item.topic === "deck" ? (
                  /* The second starter is the first Flare now, not a deck
                     list (src/first-flare-card.tsx). */
                  <FirstFlareCard
                    key={`start-${index}`}
                    onPost={() => openComposer(navigation)}
                  />
                ) : item.kind === "start" ? (
                  <Card key={`start-${index}`}>
                    <View
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        gap: spacing(2),
                      }}
                    >
                      <View
                        style={{
                          width: 40,
                          height: 40,
                          borderRadius: 20,
                          borderWidth: 1,
                          borderColor: colors.border,
                          backgroundColor: colors.elevated,
                          alignItems: "center",
                          justifyContent: "center",
                        }}
                      >
                        <MaterialCommunityIcons
                          name={STARTERS.store.icon}
                          size={20}
                          color={colors.accent}
                        />
                      </View>
                      <View style={{ flexShrink: 1 }}>
                        <Title>{STARTERS.store.headline}</Title>
                      </View>
                    </View>

                    <Body>{STARTERS.store.body}</Body>

                    <Button
                      label={STARTERS.store.label}
                      onPress={() =>
                        /* The store starter opens Events: the stores near
                           you and their events (2026-11-29). */
                        navigation.navigate("Tabs", { screen: "Nights" })
                      }
                    />
                  </Card>
                ) : item.kind === "traded" ? (
                  <Card key={`traded-${index}`} style={OPEN_POST}>
                    <Body>
                      {`${item.requester} traded for ${item.cardName}${
                        item.holder ? ` with ${item.holder}` : ""
                      } at ${item.storeName}.`}
                    </Body>
                  </Card>
                ) : item.kind === "added" ? (
                  <Card key={`added-${index}`} style={OPEN_POST}>
                    <View
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        gap: spacing(2),
                      }}
                    >
                      <FeedPerson
                        playerId={item.playerId}
                        displayName={item.displayName}
                        avatarUrl={item.avatarUrl}
                        frame={item.frame}
                        ring={item.ring}
                        detail={
                          <PickupLine
                            total={item.total}
                            binderName={item.binderName}
                            onOpenBinder={openPickupBinder(item)}
                          />
                        }
                        onOpen={(id) =>
                          navigation.navigate("PlayerProfile", { playerId: id })
                        }
                      />
                    </View>

                    {/* A pickup: the art, then its hearts and thread
                        (2026-11-29, "omg he finally got it"). */}
                    <PickupCards
                      cards={item.cards}
                      total={item.total}
                      onYourListCount={item.onYourListCount}
                      binderName={item.binderName}
                      binderCover={item.binderCover}
                      onOpenBinder={openPickupBinder(item)}
                      social={
                        item.postId
                          ? {
                              likes: item.likes ?? 0,
                              liked: item.liked ?? false,
                              comments: item.comments ?? 0,
                              onLike: (liked) => likePost(item.postId ?? "", liked),
                              onOpenThread: () => setCommentsFor(item.postId ?? null),
                            }
                          : null
                      }
                    />
                  </Card>
                ) : item.kind === "suggest" ? (
                  <Card key={`suggest-${index}`} style={OPEN_POST}>
                    <Title>Worth following</Title>
                    <Muted>Their binders answer what you&rsquo;re looking for.</Muted>
                    {item.players.map((person) => (
                      <Tap
                        key={person.playerId}
                        onPress={() =>
                          navigation.navigate("PlayerProfile", {
                            playerId: person.playerId,
                          })
                        }
                        style={{
                          flexDirection: "row",
                          alignItems: "center",
                          gap: spacing(2),
                        }}
                      >
                        <PlayerAvatar
                          displayName={person.displayName}
                          seed={person.playerId}
                          avatarUrl={person.avatarUrl}
                          size={36}
                        />
                        <View style={{ flexShrink: 1 }}>
                          <Text style={{ color: colors.textPrimary, fontWeight: "700" }}>
                            {person.displayName}
                          </Text>
                          {/* Always "wants": the list is plural even when the
                          overlap with it is one card. */}
                          <Muted>
                            {person.answers === 0 && person.note
                              ? person.note
                              : `has ${person.answers} of your wants`}
                          </Muted>
                        </View>
                      </Tap>
                    ))}
                  </Card>
                ) : item.kind === "hunt" ? (
                  /* One post, drawn by its own memoised row (FeedPost,
                     above): the guest's read-only card, the compact
                     view, or the card. */
                  <FeedPost
                    key={`hunt-${item.postId}`}
                    item={item}
                    guest={guest}
                    view={view}
                    picks={picksFor(item.postId)}
                    doors={doors}
                    ago={agoFrom(item.postedAt)}
                  />
                ) : item.kind === "upcoming" ? (
                  <Card key={`upcoming-${index}`}>
                    <Muted>
                      {item.city ? `${item.storeName} · ${item.city}` : item.storeName}
                    </Muted>
                    {/* A night on the calendar is the headline. Without one the
                    counter code is, because the answer is "whenever". */}
                    <Title>{item.nextEventName ?? "Walk in any time"}</Title>
                    <Muted>
                      {item.nextEventAt
                        ? doorsAt(item.nextEventAt, item.timeZone)
                        : "The counter code is always open"}
                    </Muted>

                    {item.wants > 0 ? (
                      <Body>
                        {`${item.wants} ${item.wants === 1 ? "card" : "cards"} on your Flares to ask about.`}
                      </Body>
                    ) : null}

                    {/* Going, and who else is: the one button for a night,
                        the same as on the website's upcoming card. Only
                        with a night to go to, and only from a server that
                        knows the word. */}
                    {item.nextEventId && item.goingCount !== undefined ? (
                      <GoingButton
                        eventId={item.nextEventId}
                        youGoing={item.youGoing ?? false}
                        goingCount={item.goingCount}
                      />
                    ) : null}

                    <Button
                      label={item.nextEventCode ? "See the board" : "Trade room"}
                      variant="secondary"
                      onPress={() => void enter(item.nextEventCode ?? item.joinCode)}
                    />
                  </Card>
                ) : item.kind === "recent" ? (
                  <Card key={`recent-${item.id}`}>
                    <View
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        gap: spacing(2),
                      }}
                    >
                      {/* The direction in words, never a texture - PRODUCT.md
                      is explicit that foil means rare, not available. */}
                      <FeedPerson
                        playerId={item.playerId}
                        displayName={item.displayName}
                        avatarUrl={item.avatarUrl}
                        frame={item.frame}
                        ring={item.ring}
                        aura={item.aura}
                        size={36}
                        detail={[
                          item.direction === "showcase" ? "Offering" : null,
                          item.deckLabel,
                          item.storeName,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                        onOpen={(id) =>
                          navigation.navigate("PlayerProfile", { playerId: id })
                        }
                      />
                      <Muted>{agoFrom(item.when)}</Muted>
                    </View>

                    <CardRail
                      cards={item.cards}
                      more={item.more}
                      width={tileWidth(item.cards.length)}
                    />

                    <Button
                      label="See the board"
                      variant="secondary"
                      onPress={() => void enter(item.joinCode)}
                    />
                  </Card>
                ) : item.kind === "nearbyStores" ? (
                  /*
                   * Three states, and the two empty ones carry the feature. A
                   * section that vanishes when we do not know where somebody is
                   * teaches them nothing; a section that asks is how anybody
                   * finds out it exists. See nearbyStoreItems on the server.
                   */
                  item.needsLocation ? (
                    <Card key={`nearby-${index}`}>
                      <Title>Find stores near you</Title>
                      <NearbyLocationAsk onDone={() => void load(() => true)} />
                    </Card>
                  ) : (
                    <Card key={`nearby-${index}`}>
                      <Title>Stores near you</Title>
                      <Muted>
                        Shops cardflare knows about, whether or not they use it yet.
                      </Muted>

                      {/* Known position, nothing in range. Said out loud: an empty
                    list is indistinguishable from a broken one. */}
                      {item.stores.length === 0 ? (
                        <View style={{ gap: spacing(2.5) }}>
                          <Muted>
                            No stores near you yet. We&rsquo;re adding shops city by city.
                          </Muted>
                          {/* A ZIP that found nothing might simply be the wrong
                        ZIP, and this is the only place to change it. */}
                          {item.source === "postal" ? (
                            <NearbyLocationAsk onDone={() => void load(() => true)} />
                          ) : null}
                        </View>
                      ) : null}

                      <View style={{ gap: spacing(2.5) }}>
                        {item.stores.map((store) => (
                          /* Tappable, because the website has put a "View" button
                       on every one of these rows since the day the Nearby
                       card shipped and the phone showed the same shops as
                       dead text. A chevron says so without a button's
                       weight in a list of five. */
                          <Tap
                            key={store.storeId}
                            onPress={() =>
                              navigation.navigate("StoreProfile", {
                                storeId: store.storeId,
                              })
                            }
                            style={{
                              flexDirection: "row",
                              alignItems: "center",
                              gap: spacing(2),
                            }}
                          >
                            <MaterialCommunityIcons
                              name="map-marker-outline"
                              size={18}
                              color={colors.textMuted}
                            />
                            <View style={{ flex: 1 }}>
                              <View
                                style={{
                                  flexDirection: "row",
                                  alignItems: "center",
                                  gap: spacing(1),
                                }}
                              >
                                <Text
                                  numberOfLines={1}
                                  style={{ color: colors.textPrimary, fontWeight: "600" }}
                                >
                                  {store.name}
                                </Text>
                                {/* Verified is the mark everybody sees beside a
                                    store's name. Ultra is a tier and is never
                                    drawn here: the store's own page says it. */}
                                {store.verified ? <VerifiedMark size={14} /> : null}
                              </View>
                              <Text
                                numberOfLines={1}
                                style={{ color: colors.textMuted, fontSize: 12 }}
                              >
                                {`${store.miles} mi${store.city ? ` · ${store.city}` : ""}${
                                  store.unclaimed ? " · Unclaimed listing" : ""
                                }`}
                              </Text>
                            </View>
                            <MaterialCommunityIcons
                              name="chevron-right"
                              size={20}
                              color={colors.textMuted}
                            />
                          </Tap>
                        ))}
                      </View>
                    </Card>
                  )
                ) : item.kind === "shop" ? (
                  <Card key={`shop-${index}`}>
                    <Title>Worth spending Embers on</Title>
                    <Muted>{`You have ${item.balance} to spend.`}</Muted>
                    <View style={{ gap: spacing(2) }}>
                      {item.cosmetics.map((cosmetic) => (
                        <View
                          key={cosmetic.slug}
                          style={{
                            flexDirection: "row",
                            alignItems: "center",
                            gap: spacing(2),
                          }}
                        >
                          <View style={{ flex: 1 }}>
                            <Text
                              style={{ color: colors.textPrimary, fontWeight: "600" }}
                              numberOfLines={1}
                            >
                              {cosmetic.name}
                            </Text>
                            <Text
                              style={{ color: colors.textMuted, fontSize: 12 }}
                              numberOfLines={1}
                            >
                              {cosmetic.description}
                            </Text>
                          </View>
                          <Muted>{`${cosmetic.costEmbers}`}</Muted>
                        </View>
                      ))}
                    </View>
                    <Button
                      label="See what you can wear"
                      variant="secondary"
                      onPress={() => navigation.navigate("Customize", { area: "profile" })}
                    />
                  </Card>
                ) : item.kind !== "board" ? null : (
                  <Card key={`board-${index}`}>
                    {/* A local needs no address — you drive there. A room
                    somewhere you have never been needs a place attached. */}
                    <Muted>
                      {item.yours || !item.city
                        ? item.storeName
                        : `${item.storeName} · ${item.city}`}
                    </Muted>
                    <Title>{item.eventName}</Title>
                    <Muted>
                      {item.live ? "Open now" : doorsAt(item.startsAt, item.timeZone)}
                    </Muted>

                    {item.youCanAnswer > 0 && (
                      <>
                        <Text style={{ color: colors.accent, fontWeight: "600" }}>
                          {`You can answer ${item.youCanAnswer} ${
                            item.youCanAnswer === 1 ? "card" : "cards"
                          } on this board`}
                        </Text>
                        <View style={{ flexDirection: "row", gap: spacing(2) }}>
                          {item.sample.map((card) => (
                            <View key={card.cardId}>
                              <CardImage
                                imageUrl={card.imageUrl}
                                width={48}
                                name={card.cardName}
                                cardNumber={card.cardNumber}
                                youHave={
                                  card.match ? { kind: card.match, count: 0 } : undefined
                                }
                              />
                              <MatchMark match={card.match} />
                            </View>
                          ))}
                        </View>
                      </>
                    )}

                    <Button
                      label={item.live ? "Trade room" : "See the board"}
                      variant="secondary"
                      onPress={() => void enter(item.code)}
                    />
                  </Card>
                );

              /* The heading, only where the section changes. The order was
               always an argument about what is worth a tap; this is that
               argument said out loud. */
              /*
               * A SECTION WE HAVE NO TITLE FOR DRAWS NOTHING.
               *
               * `SECTION_TITLES[item.section]` used to be read straight into
               * a <Text>. A server filing items under a section newer than
               * the app returned undefined, and an empty Text still takes a
               * line box - so the Feed opened on forty-three points of pure
               * black above the first card, with nothing in it to see or to
               * blame. Same forgiving rule the item kinds already follow.
               */
              /*
               * And never on Following: the server sends that tab as one
               * chronological list, so a heading there would carve up a
               * timeline that is meant to read as one. The website draws
               * none there either.
               */
              const heading =
                plan && showsYours
                  ? index === mine.length && plan.items.length > 0
                    ? "Near you"
                    : null
                  : guest || tab === "following"
                    ? null
                    : sectionHeading(item.section);
              const opensSection =
                heading !== null &&
                (sectionsShown > 1 || (plan !== null && showsYours)) &&
                (index === 0 || shown[index - 1].section !== item.section);

              return (
                <NearFilms
                  key={shownKeys[index]}
                  films={films}
                  first={index < 6}
                  style={{ gap: spacing(2) }}
                >
                  {opensSection ? (
                    <Text
                      style={{
                        color: colors.textMuted,
                        fontSize: 12,
                        fontWeight: "600",
                        letterSpacing: 1.4,
                        textTransform: "uppercase",
                      }}
                    >
                      {heading}
                    </Text>
                  ) : null}
                  {/* Why this is on your screen, ABOVE the card it explains:
                    under it, the line read as the next card's caption. A
                    feed that explains itself stops feeling arbitrary even
                    when it is thin. A post carries its own label in its
                    header instead - the founder: no separate text between
                    cards. */}
                  {item.reason && item.kind !== "hunt" ? (
                    <Muted>{item.reason}</Muted>
                  ) : null}
                  {body}
                  {/* Not on Nearby (2026-12-26): its Matches row already
                      says who has your cards and who wants yours. */}
                  {labFeed && item.kind === "hunt" && tab !== "nearby" ? (
                    <LabPostMatch item={item} />
                  ) : null}
                </NearFilms>
              );
            })}

            {/*
             * The explainer, for a screen that has not filled up yet.
             *
             * It was unconditional, which meant an established player read "how
             * it works" under their own board every time they opened the app.
             * Below three items the screen has room for it and a newcomer needs
             * it; above three it is the least interesting thing present.
             */}
            {/*
             * And not until the cache has answered. Measured on a release
             * build: the shell is up at 0.8s and the cached feed paints at
             * ~1.2s, so an unguarded empty state flashes "how it works" at
             * somebody with a full feed for a third of a second before their
             * own content replaces it. Telling a returning player they have
             * nothing, briefly, is its own kind of disorienting — which is
             * the complaint this whole change exists to answer.
             */}
            {!guest && feedReady && shown.length === 0 && tab === "following" && (
              <Card>
                <Title>Nothing from people yet</Title>
                <Body>
                  Follow a friend and their Flares show up here. Find them by name in
                  Search.
                </Body>
                <Button
                  label="Find a player"
                  variant="secondary"
                  onPress={() => toTab(navigation, "Search")}
                />
              </Card>
            )}
            {/* The room with nobody in it yet: said, with the two ways to
                change that - post, or look further. Under any "wanted"
                rows, since those are trades too. */}
            {!guest && feedReady && tab === "nearby" && plan && !plan.ask && plan.posts === 0 && (
              <NearbyEmpty
                miles={nearbyMiles ?? 50}
                /* Nobody trading near either: the one empty state for the
                   whole tab. Traders showing above: only the Flares'. */
                nobodyAtAll={!UI_EXPERIMENT || tradersCount === 0}
                /* Every account has a Trades binder (binder.ts): an empty
                   one is the next step here, and nothing is made. */
                onTrades={(() => {
                  const empty = tradeBinders.find(
                    (binder) => binder.isDefault && binder.count === 0,
                  );
                  return empty
                    ? () => navigation.navigate("Binder", { binderId: empty.id })
                    : undefined;
                })()}
                onWider={
                  (nearbyMiles ?? 50) < 100
                    ? () => void changeMiles(100)
                    : undefined
                }
              />
            )}
      </View>
    );
  };

  return (
    <>
      {/*
       * The spinner, floating under the header. Absolute and OUTSIDE the
       * list, so it does not ride the content and cannot be clipped by
       * it. It fades and grows with the pull, then spins while the load
       * runs - the two states the platform control never gave us.
       */}
      <PullSpinner pull={pull} hold={hold} refreshing={refreshing} top={headerRoom} />

      {/* Just posted: floating under the header, over the list, so it is
          seen wherever the list sits (PostingLine). */}
      {mode === "following" && posting ? (
        <View
          pointerEvents="none"
          style={{ position: "absolute", top: headerRoom + spacing(2), left: gutter, right: gutter, zIndex: 20 }}
        >
          <PostingLine state={posting} note={arrivalParams?.postedNote ?? null} />
        </View>
      ) : null}

      <CollapsingHeader
        state={header}
        /* No + up here any more: posting is the Flare button over the
           tab bar (dock.tsx), on every tab - the founder, "a persistent
           cardflare green '+ flame icon' everywhere". */
        /* Nearby's top left is the way into a store's room - Scan QR or
           Enter event code - which lived on the Rooms tab it replaced. */
        left={tab === "nearby" ? <NightsCodeButton /> : undefined}
        onInbox={guest ? toSignUp : () => navigation.navigate("Inbox")}
        unread={unread}
      />
      {/* A new player's founder note, once, on the Feed after the intro
          (welcome-notes.tsx), and only while the Feed is the screen in
          front. It goes first: the spotlight waits for it. */}
      {founderNoteOwed ? (
        <FounderNoteOnFeed owed focused={focused} onClosed={() => setFounderNoteDone(true)} />
      ) : null}
      {/* The invite card, once (referrals.tsx): Invite friends opens
          Settings -> Referrals. */}
      <ReferralPopupOnFeed
        owed={referralOwed}
        focused={focused}
        onInvite={() => navigation.navigate("Settings", { section: "referrals" })}
      />
      {/* A new player's one-time pointer at the +, after the intro. */}
      {guest ? null : (
        <Spotlight onOpen={() => openComposer(navigation)} hold={founderNoteOwed} />
      )}
      {/* A new player's first Nearby: two stops, once (tour.tsx). A stop
          with nothing showing - no matches yet, a ZIP already saved - is
          passed over. */}
      {mode === "nearby" && !guest ? <Tour id="nearby" /> : null}
      <Animated.ScrollView
        ref={feedScroll}
        /*
         * flex: 1, and it is load-bearing rather than tidy.
         *
         * A ScrollView sizes itself to its content unless something
         * bounds it. As the screen's only child it inherited a bound;
         * once the floating header became a sibling it stopped doing
         * so, grew to the full height of the feed, and simply got
         * clipped — a screen with more content than fits and no way to
         * reach it, which looks like the list is broken rather than
         * unbounded.
         */
        style={{ flex: 1, backgroundColor: FEED_LOOK === "open" ? colors.surface : undefined }}
        /*
         * Without this a tap on a button is spent dismissing the keyboard
         * instead of pressing the button, and the player has to tap twice.
         * The feed had no text input until the Nearby card asked for a ZIP,
         * so it never needed the prop - the two other screens that take
         * typing, find-player and welcome, have carried it all along.
         *
         * "handled" rather than "always": a tap on empty space still
         * dismisses the keyboard, which is what people expect. Only a tap
         * something else is going to handle jumps the queue.
         */
        keyboardShouldPersistTaps="handled"
        onLayout={(event) => films.sized(event.nativeEvent.layout.height)}
        onScroll={onScroll}
        onScrollEndDrag={settle}
        onMomentumScrollEnd={settle}
        /* Every frame, because the header follows the thumb rather than
           waking up at intervals behind it. */
        scrollEventThrottle={16}
        /*
         * THE HEADER'S ROOM IS AN INSET, NOT PADDING.
         *
         * iOS measures the pull-to-refresh spinner against the scroll
         * view's OWN top edge - above the content, not above the
         * content's padding - and with padding that edge sat under the
         * floating header. An inset moves the edge itself, so there is
         * somewhere visible for the spinner to sit, and the first card
         * still starts clear of the bar. The matching `contentOffset` is
         * what stops the list opening already scrolled by the inset.
         */
        contentInset={{ top: headerRoom }}
        contentOffset={{ x: 0, y: -headerRoom }}
        scrollIndicatorInsets={{ top: headerRoom }}
        automaticallyAdjustContentInsets={false}
        contentContainerStyle={{
          paddingHorizontal: gutter,
          paddingVertical: spacing(4),
          gap: spacing(4),
          /* The tab bar floats over the other end, so the last card ends
             above it rather than under it. */
          paddingBottom: spacing(4) + tabInset,
        }}
      >
        {/* The hold (see `hold`): room for the spinner while a refresh runs. */}
        <Animated.View style={holdStyle} />
        {/*
         * NO IDENTITY HEADER. The Feed opens on the Feed.
         *
         * There was a row here - your face, your name, your want count and
         * your Embers - on the argument that a quiet week still has to open
         * with something true. The founder cut it: "it's not necessary to
         * show my username, flare points, or anything like that... to allow
         * the feed to have more vertical space."
         *
         * He is right about what it cost. Every one of those facts is about
         * the viewer, who already knows them, and they sat above the first
         * post on the screen the app opens to. The balance and the want
         * count both live on Profile, a tab away, so nothing here was the
         * only way to reach anything.
         */}

        {/* You're here: offered when the app opened inside a store,
            never joined by itself (src/youre-here.tsx). On the Feed only:
            Nearby is people and cards, and the trade room there was
            clutter (the founder, 2026-12-26). */}
        {mode !== "nearby" ? <YoureHereBanner /> : null}


        {/*
         * A guest's first screen says what this is and offers the two
         * real ways in: an account, or the code at a store's counter
         * (rooms work without one). The sample below is what people
         * are posting, read-only.
         */}
        {guest && tab === "following" ? (
          <Card>
            <Title>How cardflare works</Title>
            <Body>
              Post the cards you are looking for or have to trade. Players nearby see
              them, raise a hand, and you meet up to trade in person. At a store, scan
              the code at the counter to join tonight&rsquo;s room.
            </Body>
            <Button label="Create account" onPress={toSignUp} />
            <Button
              label="Scan a store code"
              variant="secondary"
              onPress={() => navigation.navigate("Scan")}
            />
            {shown.length > 0 ? (
              <Muted>Recently posted on cardflare. Sign up to answer one.</Muted>
            ) : null}
          </Card>
        ) : null}

        {/* This screen's half of the feed; a guest reads the one sample
            list on either. */}
        {tabContent(guest ? "following" : tab)}

        {/* The paper plane: send the post to people you follow, the way
            Instagram's share sheet does. It used to open a note to the
            poster; "I have this card" in a card's zoom is that door now. */}
        {sharing ? (
          <SharePostSheet post={sharing} onClose={() => setSharing(null)} />
        ) : null}
        <FlareCardsSheet
          open={cardsSheet}
          picks={cardsSheet ? picksFor(cardsSheet.postId) : NO_PICKS}
          onPicks={(next) => {
            if (cardsSheet) setPicksFor(cardsSheet.postId, next);
          }}
          onClose={() => setCardsSheet(null)}
          onChanged={() => void load(() => true)}
        />
        <FlareProgressSheet
          open={progressSheet}
          onClose={() => setProgressSheet(null)}
          onChanged={() => void load(() => true)}
        />
        <ReportSheet target={report} onClose={() => setReport(null)} />
        <CommentsSheet
          postId={commentsFor}
          onClose={() => setCommentsFor(null)}
          onOpenProfile={(playerId) => navigation.navigate("PlayerProfile", { playerId })}
          cards={mentionCardsOf(feed, commentsFor)}
          onOpenCard={(cardId, printingId) => navigation.navigate("Card", { cardId, printingId })}
        />

        {!guest && feedReady && feed.length < 3 && (
          <Card>
            <Title>How it works</Title>
            <Body>
              Post a Flare for the card you&rsquo;re looking for. When a friend or
              somebody in your room has it, they raise a hand and you trade in person.
            </Body>
          </Card>
        )}
      </Animated.ScrollView>

      {/* The undo, fixed above the floating tab bar so a scroll cannot
          carry it off before it is read. */}
      <UndoToast offer={undo} onDismiss={dismissUndo} bottom={tabInset + spacing(2)} />
    </>
  );
}

/**
 * The Nearby tab with nothing in it: one empty state, centred and
 * unboxed, not a box for traders and another for Flares. With traders
 * showing above, only "No Flares near you yet" and the way to post one.
 */
function NearbyEmpty({
  miles,
  nobodyAtAll,
  onTrades,
  onWider,
}: {
  miles: number;
  nobodyAtAll: boolean;
  /** Your Trades binder, while it is empty: the next step. */
  onTrades?: () => void;
  onWider?: () => void;
}) {
  return (
    <View style={{ alignItems: "center", gap: spacing(3), paddingVertical: spacing(8), paddingHorizontal: spacing(4) }}>
      <View
        style={{
          width: 56,
          height: 56,
          borderRadius: 28,
          backgroundColor: colors.accentTint,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Ionicons name="location" size={26} color={colors.accent} />
      </View>
      <Text style={{ color: colors.textPrimary, fontSize: 20, fontWeight: "800", textAlign: "center" }}>
        {nobodyAtAll ? "No other players nearby yet" : "No Flares near you yet"}
      </Text>
      <Text style={{ color: colors.textSecondary, fontSize: 15, lineHeight: 21, textAlign: "center" }}>
        {`When players within ${miles} miles post Flares or put binders up for trade, they show up here.`}
      </Text>
      {/* No "Post a Flare" (the + is always on screen, and what you post
          shows above, under Yours), and nothing to make: every account has
          a Trades binder. While it is empty, the way to it. */}
      {onTrades ? (
        <>
          <Text style={{ color: colors.textSecondary, fontSize: 15, lineHeight: 21, textAlign: "center" }}>
            Cards in your Trades binder are matched with players near you who are hunting them.
          </Text>
          <Tap onPress={onTrades} accessibilityRole="button" hitSlop={8}>
            <Text style={{ color: colors.accent, fontSize: 14, fontWeight: "700" }}>
              Add cards to your Trades binder
            </Text>
          </Tap>
        </>
      ) : null}
      {onWider ? (
        <Tap onPress={onWider} accessibilityRole="button" hitSlop={8}>
          <Text style={{ color: colors.accent, fontSize: 14, fontWeight: "700" }}>Look within 100 miles</Text>
        </Tap>
      ) : null}
    </View>
  );
}

/**
 * Your trade binders at the top of Nearby, no heading of their own: the
 * founder (2026-11-29) found "Yours" and "Players within 100 mi see
 * these" redundant. Your open Flares follow in the list. The founder (2026-11-27): a Flare posted from Nearby "doesn't
 * even go in this screen". The website's Nearby is the same.
 */
function NearbyYours({
  binders,
  onBinder,
}: {
  binders: BinderSummary[];
  onBinder: (binderId: string) => void;
}) {
  if (binders.length === 0) return null;
  return (
    <View style={{ gap: spacing(2) }}>
      {binders.map((binder) => (
        <Tap
          key={binder.id}
          onPress={() => onBinder(binder.id)}
          accessibilityRole="button"
          accessibilityLabel={`${binder.name}, your trade binder, ${binder.count} cards`}
          style={{ flexDirection: "row", alignItems: "center", gap: spacing(3), paddingVertical: spacing(1) }}
        >
          <Ionicons name="swap-horizontal" size={18} color={colors.accent} />
          <Text style={{ flex: 1, color: colors.textPrimary, fontSize: 15, fontWeight: "600" }} numberOfLines={1}>
            {binder.name}
          </Text>
          <Muted>
            {binder.count === 0
              ? "Add cards"
              : `${binder.count} ${binder.count === 1 ? "card" : "cards"}`}
          </Muted>
          <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
        </Tap>
      ))}
    </View>
  );
}

/** "Posting your Flare…", then "Your Flare is up": the Feed, just after a post. */
function PostingLine({ state, note }: { state: "posting" | "up"; note: string | null }) {
  return (
    <View
      accessibilityLiveRegion="polite"
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: spacing(2.5),
        paddingHorizontal: spacing(4),
        paddingVertical: spacing(3),
        borderRadius: 14,
        /* Solid enough to read over the posts it floats on. */
        backgroundColor: colors.elevated,
        borderWidth: 1,
        borderColor: colors.accentMuted,
        shadowColor: "#000",
        shadowOpacity: 0.4,
        shadowRadius: 12,
        shadowOffset: { width: 0, height: 4 },
      }}
    >
      {state === "posting" ? (
        <ActivityIndicator size="small" color={colors.accent} />
      ) : (
        /* It landed: the check pops and sparks fly (2026-12-01). */
        <PostedSpark />
      )}
      <View style={{ flex: 1 }}>
        <Text style={{ color: colors.accent, fontSize: 15, fontWeight: "800" }}>
          {state === "posting" ? "Posting your Flare…" : "Your Flare is up"}
        </Text>
        {note ? (
          <Text style={{ color: colors.textSecondary, fontSize: 13 }}>{note}</Text>
        ) : null}
      </View>
    </View>
  );
}
