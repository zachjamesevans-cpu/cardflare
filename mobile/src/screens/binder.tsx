import AsyncStorage from "@react-native-async-storage/async-storage";
import type { TradeOfferLine } from "../api";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import {
  memo,
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ActivityIndicator,
  Alert,
  AppState,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Switch,
  Text,
  View,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from "react-native";
import { Tour, useTourTarget } from "../tour";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  Easing,
  LinearTransition,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import type { StackParams } from "../../App";
import { SheetBackdrop } from "../action-menu";
import { FloatBackdrop } from "../float-backdrop";
import { SwipeToClose } from "../sheet-swipe";
import {
  ApiError,
  type Binder,
  BINDER_NAME_MAX,
  type BinderCard,
  binderOfferError,
  type BinderSettingsPatch,
  deleteBinder,
  friendlyError,
  getBinder,
  getBinderWanted,
  getBroughtBinder,
  getPageQueues,
  type OfferItem,
  createTradeOffer,
  listBinders,
  type OfferOutcome,
  openDirectThread,
  type PageQueue,
  getBinderValues,
  placeBinderCard,
  removeBinderCard,
  setBinderCardQuantity,
  saveBinder,
  serverMessage,
} from "../api";
import { BinderAddSheet } from "../binder-add-sheet";
import { BinderCover } from "../binder-cover";
import { BINDER_COVERS, BINDER_LAYOUT } from "../binder-covers";
import { cachedPlayerId, readCache, writeCache } from "../cache";
import { nightSharedLine } from "../night-binder-copy";
import {
  MOVE_HINT,
  MOVE_HINT_KEY,
  wantedBadgeLabel,
  binderStatusLabel,
  wantedNearbyLine,
} from "../binder-status";
import { binderShareUrl } from "../config";
import { OfferBar, QueueRow, SendOfferSheet } from "../send-offer";
import { OFFERED_TAG } from "../trade-offer-copy";
import { PageCheckSheet } from "../page-scanner";
import { POCKETS_PER_PAGE, pageOf, pagesFor, placeInPockets } from "../pocket-math";
import {
  AddPocket,
  Copies,
  EmptyPocket,
  PAGE_PAD,
  PageDots,
  PageFrame,
  Pocket,
  POCKET_RING,
  SleeveLip,
  cellOf,
  geometryFor,
  pocketLabel,
  type Geometry,
} from "../pockets";
import { sameShallow } from "../quiet-refresh";
import { picksTotal, pocketPrice, totalLine } from "../binder-value";
import { useLabFlag } from "../lab-flags";
import {
  LabBinderContext,
  LabBinderTools,
  LabGrid,
  LabPageNav,
  LAB_GRID_FROM,
  labBinderFacts,
  labCardMatches,
  useAdjacentPrefetch,
} from "../lab/binder-lab";
import { RemoteImage } from "../remote-image";
import { CHECK_NOW, pagesWaitingLine } from "../scan-copy";
import { colors, gutter, radius, spacing } from "../theme";
import {
  AsyncButton,
  Body,
  Button,
  CardImage,
  ErrorLine,
  Input,
  Loading,
  Muted,
  Tap,
  type ZoomCard,
  type ZoomHave,
  type ZoomPicks,
} from "../ui";

/**
 * One binder, open: the website's /profile/binders/[binderId] and
 * /p/[playerId]/binders/[binderId] on one screen. No playerId means
 * yours; binderId is the binder's uuid.
 *
 * Every binder is one of the owner's own, named by them, with one
 * switch, Up for trade: on, it is public to signed-in players and its
 * cards are there to be traded (nearby matching and the room hear
 * about them); off, it is private and only the owner opens it. Pages
 * of nine pockets, three by three, turned with a swipe, dots under
 * them. A tap on a pocket is the card large, in the one viewer every
 * shelf uses.
 *
 * REAL POCKETS. A card sits in its own pocket (page 1 is 0 to 8, page
 * 2 is 9 to 17) and gaps stay gaps, the way a binder keeps a slot open
 * for a card still being chased. Pages are drawn with pageOf and
 * pagesFor from src/pocket-math.ts, the website's arithmetic word for
 * word. For the owner every empty pocket is a "+" for THAT pocket: the
 * founder, "Adding a card in a specific slot should put that exact
 * card there."
 *
 * SOMEBODY ELSE'S BINDER UP FOR TRADE IS ANSWERABLE, with the Flare
 * viewer's own stack. The founder: "Any card in a trade binder you
 * should be able to do the same stack as making an offer on their
 * trade cards - like scrolling through them with the same UI as
 * making an offer on someone's flares. Can then DM them about them."
 * So every card carries a ZoomHave whose verb is "want" ("I want this
 * card"), the picks live here so a close keeps them ("2 in your offer
 * · Review" under the pockets, as on a Feed card), and the review
 * sends them through POST /api/v1/binders/<id>/offer as one message
 * in the pair's conversation. Then "Sent to Mia. It's in your
 * messages." with Open chat. The owner's binder has none of it.
 *
 * SHARE is its own round button beside the line under the title, for
 * the owner and visitors alike, apart from the pencil in the header.
 * The founder: "Share button shouldn't be in same bubble as edit." The
 * link is the short one, www.cardflare.gg/b/<shareCode> (the id when
 * the binder has no code yet), which opens the binder on the website
 * for anyone and in the app for anyone who has it. A private binder has
 * no link to share: the owner is told to turn on Up for trade.
 *
 * ADDING is the Flare picker, adapted (src/binder-add-sheet.tsx):
 * several cards, several copies, a pasted list, "Add 3 cards to
 * binder", the batch starting at the "+" pocket tapped. The binder's
 * settings (its name, Up for trade, the cover, and Delete binder) are a
 * sheet behind the pencil in the header. Every write paints at once
 * from what the server sends back and then asks for the truth again
 * behind it. A visitor gets the chips when any of the cards are on
 * their hunts, and one button, Message.
 *
 * THE GRID is measured, never guessed, and it is drawn from
 * src/pockets.tsx: the page frame, the pocket, the "+" pocket and
 * the dots are the same ones a hunt's page draws, so the two can
 * never disagree about what a pocket is. The frame reports its width
 * through onLayout and the pocket is a third of what is left inside
 * the frame's padding and the two gaps, floored, so three always fit
 * on a row; the arithmetic and the reason for it are with the pocket.
 *
 * DRAG IS ONE TOUCH. The founder: "you have to hold it down to go into
 * edit mode, then press it again. I should be able to hold it down,
 * and without lifting finger start moving the cards around." So the
 * page frame carries one gesture-handler pan that activates after a
 * 300 ms hold: the card under the finger lifts with a haptic, grows a
 * touch with a shadow, and follows the same finger. The pocket under
 * the finger is where it will land, and the other cards slide there
 * and then as placeInPockets says (an empty pocket takes it; a full one
 * slides the run along to the next gap). Held at the left or right
 * edge for 600 ms, the page turns. A tap is still the card's own press
 * and opens the viewer; a quick swipe moves before the hold is up, so
 * the pan fails and the pager turns. Only the owner can drag.
 *
 * THE DROP paints at once (placeInPockets) and then PATCHes the pocket;
 * a refusal puts every card back where it was and says so.
 *
 * REMOVE is a drop too. While a card is in hand a dashed zone in the
 * danger colour appears under the page frame; it is measured with
 * onLayout against the same parent as the frame, so the finger, which
 * the gesture tracks in the frame's coordinates, can be asked whether
 * it is over it. Dropped there, the card leaves the binder and the
 * overlay fades out where it is instead of gliding home.
 */

/** Snappy, not rigid: the pick-up. */
const SPRING = { damping: 20, stiffness: 240, mass: 0.6 } as const;
/** The drop: one glide onto the pocket. */
const DROP = { duration: 200, easing: Easing.out(Easing.cubic) } as const;
/** How much the held card grows in hand. */
const LIFT_SCALE = 0.08;
/** How long a finger rests on a card before it lifts. */
const HOLD_MS = 300;
/** How long a held card rests at the page's edge before the page turns. */
const EDGE_TURN_MS = 600;
/** How close to the frame's side counts as the edge. */
const EDGE_WIDTH = 28;
/** The other cards making way, on the drop's clock. */
const SLIDE = LinearTransition.duration(DROP.duration);

/** A waiting queue's banner, above the pockets. */
const bannerStyle = {
  flexDirection: "row",
  alignItems: "center",
  gap: spacing(2.5),
  padding: spacing(3),
  borderRadius: radius.card,
  borderWidth: 1,
  get borderColor() {
    return colors.border;
  },
  get backgroundColor() {
    return colors.surface;
  },
} as const;

/** Under the Up for trade switch, the create sheet's line word for word. */
const FOR_TRADE_LINE = "People nearby hunting one of these cards hear about it.";
const PUBLIC_LINE = "Anyone who opens your profile can look through it.";
const PUBLIC_FOR_TRADE_LINE = "Always shown while it is up for trade.";

type Filter = "all" | "hunts";

const clamp = (value: number, low: number, high: number) =>
  Math.max(low, Math.min(high, value));

/** How often the banner asks again while pages are being read, the screen in front. */
const QUEUE_POLL_MS = 15_000;

export function BinderScreen({
  playerId,
  binderId,
  nightId,
  scan,
  fresh,
  matches,
  queue,
}: {
  /** Opened from Who's going on someone with cards you are hunting:
      those first (2026-12-02). */
  matches?: boolean;
  /** Who's going's binders, "playerId:binderId:name" each, comma
      separated: the row at the top steps between them (2026-12-02). */
  queue?: string;
  playerId?: string;
  /** The binder's uuid. */
  binderId?: string;
  /** Opened from a night's "Binders they're bringing": read through that night. */
  nightId?: string;
  /** Opened from a "pages ready" notice: the queue whose check opens. */
  scan?: string;
  /**
   * Opened from a friend's pickup in the Feed (2026-11-29): the card ids
   * that just went in, comma-separated. Those pockets wear NEW for this
   * visit. The binder still opens at its first page: the pickup already
   * showed the new cards, so jumping to them was the same thing twice.
   */
  fresh?: string;
}) {
  const navigation = useNavigation<NativeStackNavigationProp<StackParams>>();
  const id = binderId || "";
  const [binder, setBinder] = useState<Binder | null>(null);
  /* The binder tour's stops (tour.tsx): the status pill, the pockets,
     Share, the pencil. */
  const tourStatus = useTourTarget("binder", "status");
  const tourPockets = useTourTarget("binder", "pockets");
  const tourShare = useTourTarget("binder", "share");
  const tourSettings = useTourTarget("binder", "settings");
  const [error, setError] = useState<string | null>(null);
  const [writeError, setWriteError] = useState<string | null>(null);
  /* What the last batch said: "Added 3 cards." */
  const [notice, setNotice] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  /* Experiment "binders" (src/lab-flags.ts): search and the grid. */
  const lab = useLabFlag("binders");
  const [labQuery, setLabQuery] = useState("");
  const [labGrid, setLabGrid] = useState(false);
  const [page, setPage] = useState(0);
  /* The add menu, open on the pocket it was opened from; null while closed. */
  const [addAt, setAddAt] = useState<number | null>(null);
  /* The settings sheet, behind the pencil in the header. */
  const [settingsOpen, setSettingsOpen] = useState(false);
  /* Your binder up for trade: card id to how many people nearby want
     it. Read after the binder, so opening one never waits on it. */
  const [wanted, setWanted] = useState<Record<string, number>>({});
  /* The move tip shows until the owner has held a card once; null
     while the phone is still being asked. */
  const [hintDone, setHintDone] = useState<boolean | null>(null);
  /* The delete confirm, over the page. */
  const [deleting, setDeleting] = useState(false);
  /* The page frame's width, as laid out; nothing is drawn before it is known. */
  const [pageWidth, setPageWidth] = useState(0);
  const pager = useRef<ScrollView>(null);
  /* The offer being built on somebody's trade binder, entryId ->
     copies: here rather than in the viewer, so a close keeps it. */
  const [picks, setPicks] = useState<ZoomPicks>({});
  /* The send sheet, opened from the offer bar (2026-12-02). */
  const [reviewing, setReviewing] = useState(false);
  /* Just sent: the bar says so for a moment instead of a pop-up, and
     the cards asked for wear Offered for the visit (2026-12-02). */
  const [sentTo, setSentTo] = useState<{ name: string; threadId: string } | null>(null);
  const [offered, setOffered] = useState<ReadonlySet<string>>(new Set());
  /* What the last send answered: the conversation Open chat goes to. */
  const lastSent = useRef<{ threadId: string } | null>(null);
  /* Scanned pages out to be read, each queue one banner; and the one
     whose check is open. */
  const [queues, setQueues] = useState<PageQueue[]>([]);
  const [checking, setChecking] = useState<string | null>(null);

  /* From Who's going on someone with cards you are hunting: those
     first, once the binder says it has any (2026-12-02). */
  const huntsReady = Boolean(binder && binder.onYourHunts > 0);
  useEffect(() => {
    if (matches && huntsReady) setFilter("hunts");
  }, [matches, huntsReady]);

  /* Another binder in the same screen (a share link opened over this
     one) starts with an empty offer. */
  useEffect(() => {
    setPicks({});
    setReviewing(false);
  }, [id]);

  /*
   * THE BINDER AS LAST SEEN, PAINTED AT ONCE (src/cache.ts).
   *
   * The screen opened on a spinner every time, for pages that are the
   * same pages as the last visit nine times in ten. Now the last copy
   * is drawn straight away and the fresh read lands over it, the way
   * the Feed's does. Kept by the binder's id (and the night it was
   * read through, which can show a binder its own switch would not),
   * under the signed-in player's id, so the next account on this phone
   * never reads it; sign-out sweeps the lot.
   *
   * A paint and nothing more: until the fresh read has landed
   * (`confirmed`) no card can be picked up, so a move is never worked
   * out from pockets that may have changed.
   */
  const cacheKey = id ? `${id}${nightId ? `.night.${nightId}` : ""}` : "";
  /* The binder a fresh read has painted, so a slow disk read never
     paints an older copy over it. */
  const freshFor = useRef<string | null>(null);
  const [confirmed, setConfirmed] = useState<string | null>(null);

  useEffect(() => {
    if (!cacheKey) return;
    let live = true;
    void (async () => {
      const viewer = await cachedPlayerId();
      if (!viewer) return;
      const cached = await readCache<Binder>("binder", viewer, cacheKey);
      if (
        live &&
        cached &&
        Array.isArray(cached.cards) &&
        freshFor.current !== cacheKey
      ) {
        setBinder((current) => current ?? cached);
      }
    })();
    return () => {
      live = false;
    };
  }, [cacheKey]);

  const load = useCallback(async () => {
    if (!id) return;
    try {
      const { binder: fresh } = nightId
        ? await getBroughtBinder(playerId, id, nightId)
        : await getBinder(playerId, id);
      freshFor.current = cacheKey;
      setConfirmed(cacheKey);
      setBinder(fresh);
      setError(null);
      if (fresh.yours && fresh.forTrade) {
        void getBinderWanted(fresh.id).then(setWanted);
      } else {
        setWanted({});
      }
      const viewer = await cachedPlayerId();
      if (viewer) void writeCache("binder", viewer, fresh, cacheKey);
    } catch (caught) {
      /* By id alone (a share link) a binder that is not up for trade
         is a plain 404, which reads the same as "private" here. */
      const closed =
        caught instanceof ApiError &&
        (caught.code === "private" || caught.code === "not-found");
      setError(closed ? "private" : friendlyError(caught));
      if (closed) {
        /* Not ours to look at any more: a copy that was only ever the
           last visit's paint leaves the screen, and the phone forgets
           it either way. A read that failed for any other reason keeps
           what is on screen. */
        if (freshFor.current !== cacheKey) setBinder(null);
        const viewer = await cachedPlayerId();
        if (viewer) void writeCache("binder", viewer, null, cacheKey);
      }
    }
  }, [id, playerId, nightId, cacheKey]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  /* The header is the binder's name, once that is known: the name, or
     "<Name>'s <name>" on somebody else's. The website's page title
     says the same. Nothing else up there: Share and the owner's pencil
     sit together at the end of the status row (2026-12-16), the way
     the website's title row has them. */
  useEffect(() => {
    if (!binder) return;
    navigation.setOptions({ title: binderTitle(binder) });
  }, [binder, navigation]);

  /* Writes go to the binder's own id once it is known: a share link
     may have opened it by its short code. */
  const writeId = binder?.id ?? id;

  /*
   * Scanned pages waiting on this binder, the owner's alone: read on
   * focus, and every fifteen seconds while one is still being read and
   * the screen is in front. A banner each, above the pockets.
   */
  const mine = binder?.yours ?? false;
  const loadQueues = useCallback(async () => {
    if (!mine || !writeId) return;
    try {
      const answer = await getPageQueues(writeId);
      setQueues(answer.queues);
    } catch {
      /* The banner waits for the next look; the binder is still the binder. */
    }
  }, [mine, writeId]);

  useFocusEffect(
    useCallback(() => {
      void loadQueues();
    }, [loadQueues]),
  );

  const stillReading = queues.some((queue) => !queue.ready);
  useFocusEffect(
    useCallback(() => {
      if (!stillReading) return;
      const timer = setInterval(() => {
        if (AppState.currentState === "active") void loadQueues();
      }, QUEUE_POLL_MS);
      return () => clearInterval(timer);
    }, [stillReading, loadQueues]),
  );

  /* The notice's link, /profile/binders/<id>?scan=<batch>: the check
     opens over the binder, once, and the link is spent so a later tap
     on the same notice opens it again. */
  useEffect(() => {
    if (!scan || !mine) return;
    setChecking(scan);
    navigation.setParams({ scan: undefined });
  }, [scan, mine, navigation]);

  /*
   * Every write: paint what came back at once, then re-read. The
   * server's answer carries the whole binder, so the page is right
   * before the reload lands, and the reload is the confirmation.
   */
  const write = async (work: () => Promise<{ binder: Binder }>) => {
    setWriteError(null);
    try {
      const result = await work();
      setBinder(result.binder);
      void load();
    } catch (caught) {
      setWriteError(
        caught instanceof ApiError && caught.code === "at-cap"
          ? "Your binder is full. Two hundred cards is as many as it holds."
          : (serverMessage(caught) ?? `That did not save. ${friendlyError(caught)}`),
      );
      void load();
    }
  };

  const save = (patch: BinderSettingsPatch) => {
    /* The setting paints before the server answers; a refusal paints
       the truth back through the reload. */
    setBinder((current) => (current ? { ...current, ...patch } : current));
    void write(() => saveBinder(patch, writeId));
  };

  /* The binder, gone with its cards. Back to wherever it was opened
     from: the list or the profile, both of which re-read on focus, so
     the circle and the row are gone by the time Back lands. */
  const remove = async () => {
    setWriteError(null);
    try {
      await deleteBinder(writeId);
      setDeleting(false);
      navigation.goBack();
    } catch (caught) {
      setDeleting(false);
      setWriteError(
        serverMessage(caught) ?? `Could not delete it. ${friendlyError(caught)}`,
      );
    }
  };

  /* The server says whose it is. A share link arrives with the id
     alone, so "no playerId" no longer means "mine". */
  const yours = binder?.yours ?? false;
  /* An offer is somebody else's binder, up for trade. The server
     answers only a signed-in player, so anyone looking is one. */
  /* A binder brought to a night takes offers there too, whatever its
     own setting: its owner chose to show it to the night's players. */
  const offering = Boolean(binder && !binder.yours && (binder.forTrade || nightId));
  const allCards = useMemo(
    () => [...(binder?.cards ?? [])].sort((a, b) => a.pocket - b.pocket),
    [binder?.cards],
  );
  /* The pickup's cards, from the Feed: NEW on their pockets. */
  const freshIds = useMemo(
    () => new Set((fresh ?? "").split(",").filter(Boolean)),
    [fresh],
  );
  /* A visitor's "On your hunts" packs the matches page by page from
     the first pocket: gaps are the owner's, not a filter's. */
  /* Memoised: the filtered list is new objects, and a page that is
     handed the same cards does not draw again (see BinderPage). */
  /* The experiment's search packs its answers the same way. */
  const searching = lab && labQuery.trim().length > 0;
  const cards = useMemo(
    () =>
      filter === "hunts" || searching
        ? allCards
            .filter((card) => filter !== "hunts" || card.onYourHunt)
            .filter((card) => !searching || labCardMatches(card, labQuery))
            .map((card, index) => ({ ...card, pocket: index }))
        : allCards,
    [allCards, filter, searching, labQuery],
  );

  const geometry = useMemo(() => geometryFor(pageWidth), [pageWidth]);

  /*
   * The drop, painted before the server answers: placeInPockets, the
   * database's own rule. A refusal puts every card back and says so.
   */
  const place = (entryId: string, pocket: number) => {
    const before = binder?.cards ?? [];
    const moving = before.find((card) => card.entryId === entryId);
    if (!moving || moving.pocket === pocket) return;
    const next = placeInPockets(before, entryId, pocket);
    setBinder((current) => (current ? { ...current, cards: next } : current));
    setWriteError(null);
    setNotice(null);
    void (async () => {
      try {
        const result = await placeBinderCard(writeId, entryId, pocket);
        setBinder(result.binder);
        void load();
      } catch (caught) {
        setBinder((current) => (current ? { ...current, cards: before } : current));
        Alert.alert(
          "That card did not move.",
          serverMessage(caught) ?? friendlyError(caught),
        );
        void load();
      }
    })();
  };

  const pageCountRef = useRef(1);
  const pageWidthRef = useRef(pageWidth);
  pageWidthRef.current = pageWidth;

  /*
   * WHICH PAGES ARE DRAWN. A binder holds up to two hundred cards, and
   * every page of them was mounted the moment the screen opened: each
   * pocket a picture and a layout animation, for pages nobody had
   * turned to. Now a page is drawn when it is the one open or next to
   * it, and stays drawn once it has been (so turning back is instant
   * and nothing is thrown away); the rest hold their place in the pager
   * as an empty box of the same width. `reach` is told by a turn and by
   * the pager's own scroll, so the page coming in under a thumb is
   * already there.
   */
  const opened = useRef<Set<number>>(new Set([0, 1]));
  const [, setOpenedCount] = useState(2);
  const reach = useCallback((index: number) => {
    let grew = false;
    for (const near of [index - 1, index, index + 1]) {
      if (near >= 0 && !opened.current.has(near)) {
        opened.current.add(near);
        grew = true;
      }
    }
    if (grew) setOpenedCount(opened.current.size);
  }, []);

  const turnTo = (index: number) => {
    const next = clamp(index, 0, pageCountRef.current - 1);
    setPage(next);
    reach(next);
    pager.current?.scrollTo({ x: next * pageWidthRef.current, animated: true });
  };


  const drag = useDragToPocket({
    /* Only the owner, and only once the fresh read has landed: a card
       is never moved on the strength of the last visit's paint. */
    enabled: yours && confirmed === cacheKey && !searching,
    cards: allCards,
    geometry,
    page,
    onTurn: (index) => {
      turnTo(index);
      Haptics.selectionAsync().catch(() => {});
    },
    pageCount: () => pageCountRef.current,
    onPlace: place,
    onRemove: (entryId) => {
      setBinder((current) =>
        current
          ? {
              ...current,
              cards: current.cards.filter((entry) => entry.entryId !== entryId),
              count: Math.max(0, current.count - 1),
            }
          : current,
      );
      void write(() => removeBinderCard(entryId, writeId));
    },
  });

  /* The move tip: asked of the phone once, and done for good the first
     time the owner holds a card, because then they know. */
  useEffect(() => {
    let live = true;
    AsyncStorage.getItem(MOVE_HINT_KEY)
      .then((value) => {
        if (live) setHintDone(value === "1");
      })
      .catch(() => {
        if (live) setHintDone(false);
      });
    return () => {
      live = false;
    };
  }, []);
  const holding = drag.held !== null;
  useEffect(() => {
    if (!holding || hintDone) return;
    setHintDone(true);
    AsyncStorage.setItem(MOVE_HINT_KEY, "1").catch(() => {});
  }, [holding, hintDone]);

  /*
   * WHAT IT IS WORTH (2026-12-18): each pocket's market price and the
   * binder's total, read after the binder so opening one never waits
   * on prices. Read again when the cards change.
   */
  const [values, setValues] = useState<Record<string, number | null>>({});
  /* The cards themselves, not how many: a card swapped for another keeps
     the count and needs its own price. */
  const valuesKey = binder
    ? `${binder.id}:${binder.cards.map((card) => `${card.entryId}/${card.printingLabel ?? ""}`).sort().join()}`
    : null;
  useEffect(() => {
    if (!binder || !valuesKey) return;
    let live = true;
    void getBinderValues(binder.ownerId, binder.id)
      .then((answer) => {
        /* Anything but a map of prices (an old server, demo mode's
           binder answer) is no prices, never a crash. */
        if (live) {
          setValues(
            answer && answer.values && typeof answer.values === "object" ? answer.values : {},
          );
        }
      })
      .catch(() => {});
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [valuesKey]);
  const worth = useMemo(
    () => totalLine(binder?.cards ?? [], values),
    [binder?.cards, values],
  );

  /* The cards somebody nearby wants, for the pockets' strip. */
  const wantedIds = useMemo(
    () => new Set(Object.keys(wanted).filter((cardId) => (wanted[cardId] ?? 0) > 0)),
    [wanted],
  );
  const wantedCount = (binder?.cards ?? []).filter((card) =>
    wantedIds.has(card.cardId),
  ).length;

  /*
   * What the pages show: the cards where they are, or, while a held
   * card hovers a pocket, where they would be if it dropped there. The
   * held card's own place is the dashed outline wherever it lands.
   */
  const shown =
    drag.held && drag.target !== null && !drag.overRemove
      ? placeInPockets(allCards, drag.held.entryId, drag.target)
      : cards;
  const pageCount = Math.max(pagesFor(cards, yours), pagesFor(shown, yours));
  pageCountRef.current = pageCount;
  const at = Math.min(page, pageCount - 1);

  /* Experiment "binders": the pages either side fetched ahead, and a
     binder opened from a Feed pickup turned to its first new card. */
  useAdjacentPrefetch(cards, at, lab);
  const freshTurned = useRef(false);
  useEffect(() => {
    if (!lab || freshTurned.current || freshIds.size === 0 || pageWidth <= 0) return;
    const first = cards.find((card) => freshIds.has(card.cardId));
    if (!first) return;
    freshTurned.current = true;
    const target = Math.floor(first.pocket / POCKETS_PER_PAGE);
    if (target > 0) setTimeout(() => turnTo(target), 250);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lab, cards, freshIds, pageWidth]);

  const onPagerEnd = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (pageWidth <= 0) return;
    const index = Math.round(event.nativeEvent.contentOffset.x / pageWidth);
    setPage(clamp(index, 0, pageCount - 1));
    reach(clamp(index, 0, pageCount - 1));
    thumbOnPager.current = false;
  };
  /* While a thumb moves the pager: the page nearest it, and so the one
     beyond it, is drawn before it can come into view. Not while the
     screen is turning the pages itself (a jump to a far page after an
     add): that would draw every page it passes in the middle of the
     slide, and `turnTo` has already drawn where it is going. */
  const thumbOnPager = useRef(false);
  const onPagerDrag = () => {
    thumbOnPager.current = true;
  };
  const onPagerScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (pageWidth <= 0 || !thumbOnPager.current) return;
    const index = Math.round(event.nativeEvent.contentOffset.x / pageWidth);
    reach(clamp(index, 0, pageCount - 1));
  };

  /* Whole points: a fractional width would put a fraction of a point
     into every pocket, and the pager snaps by this number. The frame's
     place in its parent goes to the gesture, which measures the Remove
     zone against the same parent. */
  const onFrameLayout = (event: LayoutChangeEvent) => {
    drag.onFrameLayout(event);
    const width = Math.floor(event.nativeEvent.layout.width);
    if (width !== pageWidth) setPageWidth(width);
  };

  /*
   * The send, for the viewer and for the review under the pockets
   * alike: every pick in one call, the entry standing where a Flare
   * stands in the Flare viewer. It answers what the review expects of
   * a Flare's door (everything taken, since the server takes all or
   * nothing) and keeps the conversation for Open chat.
   *
   * These, the shelf and the offer are hooks, up here above the early
   * return, so each is the same object from one render to the next
   * unless what it is made of changed: a page handed the same shelf and
   * the same offer does not draw again when a held card moves over
   * another pocket (see BinderPage).
   */
  const ownerName = binder?.ownerName ?? "";
  const ownId = binder?.id ?? "";
  const sendOffer = useCallback(
    async (items: OfferItem[], note: string, give?: TradeOfferLine[]): Promise<OfferOutcome> => {
      /* A two-way trade offer, the same as the bar's, with your binders
         up for trade attached for them to pick back from (2026-12-02). */
      const mine = await listBinders().catch(() => ({ binders: [] }));
      const result = await createTradeOffer({
        binderId: writeId,
        items: items.map((item) => ({ entryId: item.flareId, quantity: item.quantity })),
        attachBinderIds: mine.binders.filter((binder) => binder.forTrade).map((binder) => binder.id),
        note: note.trim() || null,
        nightId: nightId ?? null,
        give,
      });
      lastSent.current = { threadId: result.threadId };
      return { offered: items.length, refused: [] };
    },
    [writeId, nightId],
  );
  /* Once the send has landed: the picks go, the cards asked for wear
     Offered, and the bar says "Sent to Maya" with the way to the chat,
     then fades (2026-12-02: "having a pop up after saying 'you messaged
     this person' is ... weird"). */
  const afterSend = useCallback(
    (threadId?: string) => {
      setOffered((current) => new Set([...current, ...Object.keys(picks)]));
      setPicks({});
      const thread = threadId ?? lastSent.current?.threadId ?? "";
      setSentTo({ name: ownerName, threadId: thread });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      setTimeout(() => setSentTo(null), 3200);
    },
    [ownerName, picks],
  );
  const haveOf = useCallback(
    (card: BinderCard): ZoomHave | null =>
      offering
        ? {
            postId: ownId,
            posterName: ownerName,
            flareId: card.entryId,
            name: card.name,
            state: "open",
            youOffered: false,
            remaining: card.quantity,
            onOffer: sendOffer,
            verb: "want",
            failure: binderOfferError,
            onSent: () => afterSend(),
          }
        : null,
    [offering, ownId, ownerName, sendOffer, afterSend],
  );
  const offer = useMemo(
    () => (offering ? { picks, onPicks: setPicks, haveOf, offered } : null),
    [offering, picks, haveOf, offered],
  );

  /* The whole binder is one shelf in the viewer, in pocket order, so a
     swipe in the large view walks every card, not just this page's nine. */
  const shelf: ZoomCard[] = useMemo(
    () =>
      cards.map((card) => ({
        imageUrl: card.imageUrl,
        name: card.name,
        cardNumber: card.number,
        caption: card.printingLabel,
        note: card.note,
        direction: "showcase",
        have: haveOf(card),
        /* Your own pocket's copies, raised or lowered in the large view
           (2026-12-04). The count paints at once; the server follows. */
        copies: yours
          ? {
              quantity: card.quantity,
              save: async (quantity: number) => {
                setBinder((current) =>
                  current
                    ? {
                        ...current,
                        cards: current.cards.map((entry) =>
                          entry.entryId === card.entryId ? { ...entry, quantity } : entry,
                        ),
                      }
                    : current,
                );
                await setBinderCardQuantity(writeId, card.entryId, quantity);
              },
            }
          : null,
      })),
    [cards, haveOf, yours, writeId],
  );
  const shelfAt = useMemo(
    () => new Map(cards.map((card, index) => [card.entryId, index])),
    [cards],
  );
  /* The "+" in an empty pocket, the same door for every page. */
  const onAdd = useCallback((pocket: number) => {
    setNotice(null);
    setAddAt(pocket);
  }, []);

  if (!binder) {
    return (
      <BinderFloat title="Binder">
      <View
        style={{
          paddingHorizontal: gutter,
          paddingVertical: spacing(4),
        }}
      >
        {!id ? (
          <Muted>This binder could not be opened.</Muted>
        ) : error === "private" ? (
          <Muted>This binder is private.</Muted>
        ) : error ? (
          <View style={{ gap: spacing(3) }}>
            <Muted>{`This binder could not be opened (${error}).`}</Muted>
            <AsyncButton
              label="Try again"
              pendingLabel="Retrying…"
              onPress={() => load()}
            />
          </View>
        ) : (
          <Loading />
        )}
      </View>
      </BinderFloat>
    );
  }

  /*
   * Share: the short link that opens this binder on the website or in
   * the app. Read from the live setting, so the switch flipped in the
   * sheet a moment ago is the one obeyed. A private binder has no
   * public link, so the owner is told how to give it one rather than
   * handed a link that opens for nobody.
   */
  const share = () => {
    /* Shown is enough for a link: public, or up for trade. */
    if (!binder.forTrade && !binder.isPublic) {
      Alert.alert("Turn on Show on your profile to share this binder.");
      return;
    }
    const url = binderShareUrl(binder.shareCode ?? binder.id);
    /* iOS gets the url alone: given both, Copy and Messages paste the
       link twice. Android has no url field, so it gets the message. */
    void Share.share(
      Platform.OS === "ios"
        ? { url, title: `${binder.name} on cardflare` }
        : { message: url, title: `${binder.name} on cardflare` },
    ).catch(() => {});
  };

  const inOffer = Object.keys(picks).length;

  /* The held card rides with the gesture, not the list: after a drop
     on Remove it is already off the shelf while the overlay fades. */
  const heldCard = drag.held?.card;

  return (
    <BinderFloat title={binderTitle(binder)}>
      <ScrollView
        style={{ flexGrow: 0 }}
        /* A card in hand roams; the screen under it holds still. */
        scrollEnabled={!drag.held}
        contentContainerStyle={{
          paddingHorizontal: gutter,
          paddingTop: spacing(3),
          /* Room for the offer bar pinned over the foot (2026-12-18). */
          paddingBottom: offering ? spacing(24) : spacing(3),
          gap: spacing(3),
        }}
      >
        {/* Who's going's binders, one tap apart (2026-12-02). A row,
            not a swipe: a sideways swipe already turns the pages. */}
        {queue ? <QueueRow queue={queue} current={id} /> : null}

        {/* The status row: the pill and the count on the left; Share,
            and for the owner the pencil, on the right, all one height
            on one line (2026-12-16: "formatting and alignment seem so
            off"). Anything more the binder has to say goes under it. */}
        <View style={{ gap: spacing(2) }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: spacing(2) }}>
            <View ref={tourStatus} collapsable={false}>
              <StatusPill
                label={binderStatusLabel(binder.forTrade, binder.isPublic)}
                on={binder.forTrade}
                onPress={yours ? () => setSettingsOpen(true) : undefined}
              />
            </View>
            <Text style={{ flex: 1, color: colors.textMuted, fontSize: 13 }} numberOfLines={1}>
              {`${
                lab
                  ? labBinderFacts(binder, pagesFor(allCards, false))
                  : `${binder.count} ${binder.count === 1 ? "card" : "cards"}`
              }${worth ? ` · ${worth}` : ""}`}
            </Text>
            <View ref={tourShare} collapsable={false}>
              <RowButton icon="share-outline" label="Share binder" onPress={share} />
            </View>
            {binder.yours ? (
              <View ref={tourSettings} collapsable={false}>
                <RowButton
                  icon="pencil-outline"
                  label="Binder settings"
                  onPress={() => setSettingsOpen(true)}
                />
              </View>
            ) : null}
          </View>
          {/* Only when it says something the pill does not: why a
              visitor can see a private binder (a night it was
              brought to), and whether anybody nearby wants a card. */}
          {lab ? <LabBinderContext binder={binder} /> : null}
          {binderLine(binder) ? (
            <Text style={{ color: colors.textSecondary, fontSize: 13, lineHeight: 18 }}>
              {binderLine(binder)}
            </Text>
          ) : null}
          {yours && wantedCount > 0 ? (
            <Tap
              onPress={() => navigation.navigate("WantedNearYou")}
              accessibilityRole="link"
              accessibilityLabel={wantedNearbyLine(wantedCount)}
              hitSlop={6}
              style={{
                flexDirection: "row",
                alignItems: "center",
                alignSelf: "flex-start",
                gap: spacing(1.5),
              }}
            >
              <Ionicons name="flame" size={14} color={colors.accent} />
              <Text style={{ color: colors.accent, fontSize: 13, fontWeight: "700" }}>
                {wantedNearbyLine(wantedCount)}
              </Text>
              <Ionicons name="chevron-forward" size={13} color={colors.accent} />
            </Tap>
          ) : null}
          {/* The first time you open a binder of your own: four stops,
              once (the status pill first: what Up for trade does). */}
          <Tour id="binder" when={binder.yours} />
        </View>

        {/* The chips: a visitor whose hunts this binder answers can
            look at only those. The owner has no chips. */}
        {lab && binder.count > 0 ? (
          <LabBinderTools
            query={labQuery}
            onQuery={(next) => {
              setLabQuery(next);
              turnTo(0);
            }}
            matchesOnly={filter === "hunts"}
            onMatchesOnly={(next) => {
              setFilter(next ? "hunts" : "all");
              turnTo(0);
            }}
            matchCount={yours ? 0 : binder.onYourHunts}
            grid={labGrid}
            /* The grid only where the pages get long (2026-12-17
               review): under that, the binder is the view. */
            onGrid={binder.count > LAB_GRID_FROM ? setLabGrid : undefined}
          />
        ) : null}
        {!lab && !yours && binder.onYourHunts > 0 ? (
          <View style={{ flexDirection: "row", gap: spacing(2) }}>
            <Chip
              label="All"
              on={filter === "all"}
              onPress={() => {
                setFilter("all");
                turnTo(0);
              }}
            />
            <Chip
              label="On your hunts"
              count={binder.onYourHunts}
              on={filter === "hunts"}
              onPress={() => {
                setFilter("hunts");
                turnTo(0);
              }}
            />
          </View>
        ) : null}

        {/* Scanned pages out to be read: "Finding the cards on 5 pages"
            with the accent spinner on the right while they are, so it
            never looks stuck, and "5 pages ready to check" with Check
            now once they are. Above the pockets, where the pages will
            land. */}
        {yours
          ? queues.map((queue) => (
              <View key={queue.batchId} style={bannerStyle}>
                <Ionicons name="scan-outline" size={18} color={colors.accent} />
                <Text
                  accessibilityLiveRegion="polite"
                  style={{
                    flex: 1,
                    color: colors.textPrimary,
                    fontSize: 14,
                    fontWeight: "600",
                  }}
                >
                  {pagesWaitingLine(queue.pages, queue.ready)}
                </Text>
                {queue.ready ? (
                  <Tap
                    onPress={() => {
                      setNotice(null);
                      setChecking(queue.batchId);
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={CHECK_NOW}
                    hitSlop={8}
                    style={{
                      paddingHorizontal: spacing(3),
                      paddingVertical: spacing(1.5),
                      borderRadius: 999,
                      backgroundColor: colors.accent,
                    }}
                  >
                    <Text
                      style={{
                        color: colors.accentContrast,
                        fontSize: 13,
                        fontWeight: "700",
                      }}
                    >
                      {CHECK_NOW}
                    </Text>
                  </Tap>
                ) : (
                  <ActivityIndicator size="small" color={colors.accent} />
                )}
              </View>
            ))
          : null}

        {/* The page frame: as wide as the screen's content, measured,
            and the pages inside it exactly that wide. The hold-and-drag
            gesture is on the frame, not on a pocket, so a page turn or
            the cards sliding under the finger never takes the gesture
            away. The card in hand is drawn beside the pager, not in
            it, so the pager keeps clipping and paging like any other. */}
        {lab && labGrid ? (
          <LabGrid
            cards={cards}
            fresh={freshIds}
            onOpen={(card) => {
              const target = Math.floor(card.pocket / POCKETS_PER_PAGE);
              setPage(target);
              reach(target);
              setLabGrid(false);
            }}
          />
        ) : (
        <GestureDetector gesture={drag.gesture}>
          <View
            onLayout={onFrameLayout}
            ref={tourPockets}
            collapsable={false}
            style={{ alignSelf: "stretch" }}
          >
            {pageWidth > 0 ? (
              <ScrollView
                ref={pager}
                horizontal
                pagingEnabled
                showsHorizontalScrollIndicator={false}
                scrollEnabled={!drag.held}
                onMomentumScrollEnd={onPagerEnd}
                onScrollBeginDrag={onPagerDrag}
                onScroll={onPagerScroll}
                scrollEventThrottle={32}
                /* Back from the experiment's grid on the card's page. */
                contentOffset={lab ? { x: at * pageWidth, y: 0 } : undefined}
                style={{ width: pageWidth }}
              >
                {Array.from({ length: pageCount }, (_, index) => {
                  /* Not turned to yet, and not beside the open page:
                     its place in the pager, and nothing in it. */
                  if (!opened.current.has(index) && Math.abs(index - at) > 1) {
                    return <View key={index} style={{ width: geometry.pageWidth }} />;
                  }
                  const slots = pageOf(shown, index);
                  /* Only the page the held card's outline is on is told
                     about it, so the others are handed what they had. */
                  const heldId = drag.held?.entryId ?? null;
                  const holds =
                    heldId !== null && slots.some((card) => card?.entryId === heldId);
                  return (
                    <BinderPage
                      key={index}
                      page={index}
                      geometry={geometry}
                      slots={slots}
                      shelf={shelf}
                      shelfAt={shelfAt}
                      yours={yours}
                      heldId={holds ? heldId : null}
                      landing={holds && drag.target !== null && !drag.overRemove}
                      onAdd={onAdd}
                      offer={offer}
                      wanted={wanted}
                      fresh={freshIds}
                      prices={values}
                    />
                  );
                })}
              </ScrollView>
            ) : null}

            {/* The card in hand, over the page, following the finger. */}
            {drag.held && heldCard ? (
              <HeldPocket
                card={heldCard}
                geometry={geometry}
                left={drag.held.x}
                top={drag.held.y}
                dragX={drag.dragX}
                dragY={drag.dragY}
                lift={drag.lift}
                presence={drag.presence}
              />
            ) : null}
          </View>
        </GestureDetector>
        )}

        {/* Under the page frame, only while a card is in hand: drop it
            here and it leaves the binder. Measured against the same
            parent as the frame, so the gesture knows where it is. */}
        {drag.held ? (
          <RemoveZone over={drag.overRemove} onLayout={drag.onRemoveZoneLayout} />
        ) : null}

        {/* One page has nowhere to turn to: no dots, as on the website. */}
        {lab && labGrid ? null : lab && pageCount > 3 ? (
          <LabPageNav at={at} of={pageCount} onTurn={turnTo} />
        ) : pageCount > 1 ? (
          <PageDots at={at} of={pageCount} />
        ) : null}

        {cards.length === 0 && searching ? <Muted>No cards match.</Muted> : null}
        {cards.length === 0 && !yours && !searching ? <Muted>Nothing to trade yet.</Muted> : null}

        {yours ? (
          <View style={{ gap: spacing(3) }}>
            {binder.count === 0 ? (
              <Muted>Cards you would trade. Add the ones you carry.</Muted>
            ) : hintDone === false ? (
              <MoveTip
                onClose={() => {
                  setHintDone(true);
                  AsyncStorage.setItem(MOVE_HINT_KEY, "1").catch(() => {});
                }}
              />
            ) : null}
            {notice ? (
              <Text style={{ color: colors.textSecondary, fontSize: 13 }}>
                {notice}
              </Text>
            ) : null}
            <ErrorLine message={writeError} />
          </View>
        ) : (
          <MessageOwner playerId={binder.ownerId} name={binder.ownerName} />
        )}

      </ScrollView>

      {/* The offer bar, pinned at the foot (2026-12-02): how many are in
          your offer and Send offer, then "Sent to Maya" for a moment. */}
      {/* On somebody's trade binder the bar is always there (2026-12-18):
          a hint before anything is picked, then the picks and their
          value, then Send offer. */}
      {offering ? (
        <OfferBar
          count={inOffer}
          value={picksTotal(picks, values)}
          sentTo={sentTo}
          onSend={() => setReviewing(true)}
          onOpenChat={() => {
            if (sentTo?.threadId) navigation.navigate("LocalThread", { threadId: sentTo.threadId });
          }}
        />
      ) : null}

      {offering && reviewing && inOffer > 0 ? (
        <SendOfferSheet
          binderId={binder.id}
          nightId={nightId ?? null}
          ownerName={ownerName}
          lines={Object.entries(picks).map(([entryId, quantity]) => {
            const card = allCards.find((entry) => entry.entryId === entryId);
            return {
              entryId,
              name: card?.name ?? "one card",
              imageUrl: card?.imageUrl ?? null,
              quantity,
            };
          })}
          onSent={(threadId) => {
            setReviewing(false);
            afterSend(threadId);
          }}
          onClose={() => setReviewing(false)}
        />
      ) : null}

      {/* The add menu: the Flare picker, adapted, the batch starting at
          the pocket tapped. What it adds paints at once, the page turns
          to the first card it put in, and the server's sentence says
          what happened. Pages its scanner sent wait in the banner, and
          the menu stays open on its tray. */}
      {yours ? (
        <BinderAddSheet
          visible={addAt !== null}
          binderId={writeId}
          cards={allCards}
          pocket={addAt}
          onClose={() => {
            setAddAt(null);
            void loadQueues();
          }}
          onPagesSent={() => {
            void loadQueues();
          }}
          onAdded={(added) => {
            setAddAt(null);
            setFilter("all");
            setBinder(added.binder);
            setWriteError(null);
            setNotice(added.message);
            if (added.firstPocket !== null) {
              turnTo(Math.floor(added.firstPocket / POCKETS_PER_PAGE));
            }
            void load();
          }}
        />
      ) : null}

      {/* The check of a queue of scanned pages, from its banner or its
          notice. Placed: the server's sentence, the binder read again. */}
      {yours ? (
        <PageCheckSheet
          batchId={checking}
          binderId={writeId}
          occupied={allCards.map((card) => card.pocket)}
          onClose={() => {
            setChecking(null);
            void loadQueues();
          }}
          onPlaced={(message) => {
            setChecking(null);
            setFilter("all");
            setWriteError(null);
            setNotice(message);
            void load();
            void loadQueues();
          }}
        />
      ) : null}

      {yours ? (
        <BinderSettingsSheet
          visible={settingsOpen}
          binder={binder}
          error={writeError}
          onClose={() => setSettingsOpen(false)}
          onSave={save}
          onDelete={() => {
            /* One modal at a time: the sheet goes before the confirm
               comes, so iOS is never asked to present over a modal it
               is still presenting. */
            setSettingsOpen(false);
            setDeleting(true);
          }}
        />
      ) : null}

      {yours ? (
        <DeleteBinderConfirm
          binder={deleting ? binder : null}
          onKeep={() => setDeleting(false)}
          onDelete={() => void remove()}
        />
      ) : null}
    </BinderFloat>
  );
}

/**
 * A binder pops up in a box over the screen it was opened from, which
 * is blurred and darkened behind it, the way a card opens (card.tsx).
 * The founder, 2026-12-17: "not a fan of a big black background. maybe
 * we can make it blur the prior screen?", then "this should just be a
 * pop up box for the binder." The box is as tall as the binder and no
 * taller; a tap anywhere off it closes it, as a tap off any sheet does,
 * and so do a swipe from the left edge and a pull down (sheet-swipe.tsx).
 * No X. App.tsx presents the route as a transparent modal with no
 * header of its own.
 */
function BinderFloat({ title, children }: { title: string; children: ReactNode }) {
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const close = () => navigation.goBack();
  return (
    <SwipeToClose onClose={close} pullZone={insets.top + spacing(12)} style={{ flex: 1 }}>
      <FloatBackdrop />
      {/* Off the box: a tap closes. Not a button to VoiceOver, whose
          escape gesture closes the box already. */}
      <Pressable
        onPress={close}
        accessible={false}
        style={StyleSheet.absoluteFill}
      />
      <View
        pointerEvents="box-none"
        style={{
          flex: 1,
          justifyContent: "center",
          paddingTop: insets.top + spacing(2),
          paddingBottom: insets.bottom + spacing(2),
          paddingHorizontal: spacing(2),
        }}
      >
        <View
          onAccessibilityEscape={close}
          style={{
            maxHeight: "100%",
            borderRadius: radius.panel,
            borderWidth: 1,
            borderColor: colors.border,
            backgroundColor: colors.surface,
            overflow: "hidden",
          }}
        >
          <Text
            numberOfLines={1}
            accessibilityRole="header"
            style={{
              paddingTop: spacing(4),
              paddingHorizontal: gutter,
              textAlign: "center",
              color: colors.textPrimary,
              fontSize: 17,
              fontWeight: "800",
            }}
          >
            {title}
          </Text>
          {children}
        </View>
      </View>
    </SwipeToClose>
  );
}

/**
 * Somebody nearby wants this card: a flame and how many, in the
 * pocket's top right, the website's WantedBadge.
 */
function WantedBadge({ count }: { count: number }) {
  return (
    <View
      pointerEvents="none"
      style={{
        position: "absolute",
        top: 4,
        right: 4,
        flexDirection: "row",
        alignItems: "center",
        gap: 2,
        paddingHorizontal: 5,
        paddingVertical: 2,
        borderRadius: 999,
        backgroundColor: colors.accent,
      }}
    >
      <Ionicons name="flame" size={10} color={colors.accentContrast} />
      <Text
        maxFontSizeMultiplier={1.2}
        style={{ color: colors.accentContrast, fontSize: 10, fontWeight: "800" }}
      >
        {count}
      </Text>
    </View>
  );
}

/**
 * Share and the owner's pencil, at the end of the status row: round,
 * the status pill's height, so the row is one line of one height.
 */
function RowButton({
  icon,
  label,
  onPress,
}: {
  icon: "share-outline" | "pencil-outline";
  label: string;
  onPress: () => void;
}) {
  return (
    <Tap
      onPress={onPress}
      hitSlop={8}
      accessibilityLabel={label}
      style={{
        width: 32,
        height: 32,
        borderRadius: 16,
        borderWidth: 1,
        borderColor: colors.border,
        backgroundColor: colors.surface,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Ionicons name={icon} size={16} color={colors.textPrimary} />
    </Tap>
  );
}

/**
 * The offer on somebody's trade binder, as a pocket needs it: the
 * picks the screen holds, and the card's door into the viewer.
 */
interface BinderOffer {
  picks: ZoomPicks;
  onPicks: (picks: ZoomPicks) => void;
  haveOf: (card: BinderCard) => ZoomHave | null;
  /** Asked for already this visit (2026-12-02). */
  offered: ReadonlySet<string>;
}

/**
 * A pocket's market price, bottom right (2026-12-18): "$41", "$8.24".
 * Above the lime strip when the pocket wears one.
 */
function PriceTag({ price, raised }: { price: number; raised: boolean }) {
  return (
    <View
      pointerEvents="none"
      style={{
        position: "absolute",
        right: 4,
        bottom: raised ? 22 : 4,
        paddingHorizontal: 5,
        paddingVertical: 1,
        borderRadius: 999,
        backgroundColor: "rgba(0,0,0,0.78)",
      }}
    >
      <Text
        maxFontSizeMultiplier={1.2}
        style={{ color: colors.textPrimary, fontSize: 10, fontWeight: "700", fontVariant: ["tabular-nums"] }}
      >
        {pocketPrice(price)}
      </Text>
    </View>
  );
}

/** The check on a picked pocket. */
function PickedBadge() {
  return (
    <View
      pointerEvents="none"
      style={{
        position: "absolute",
        top: 6,
        right: 6,
        width: 24,
        height: 24,
        borderRadius: 12,
        backgroundColor: colors.accent,
        alignItems: "center",
        justifyContent: "center",
        borderWidth: 2,
        borderColor: colors.canvas,
      }}
    >
      <Ionicons name="checkmark" size={15} color={colors.accentContrast} />
    </View>
  );
}

/** "Offered", on a pocket already asked for this visit. */
function OfferedTag() {
  return (
    <View
      pointerEvents="none"
      style={{
        position: "absolute",
        top: 6,
        left: 6,
        borderRadius: 6,
        backgroundColor: "rgba(0,0,0,0.78)",
        paddingHorizontal: 6,
        paddingVertical: 2,
      }}
    >
      <Text style={{ color: colors.accent, fontSize: 10, fontWeight: "800" }}>{OFFERED_TAG}</Text>
    </View>
  );
}

/**
 * The name for the owner; "<Name>'s <name>" for anyone else. The
 * website's page title, word for word.
 */
function binderTitle(binder: Binder): string {
  return binder.yours ? binder.name : `${binder.ownerName}'s ${binder.name}`;
}

/**
 * The line under the pill, when there is one. The owner has none: the
 * pill says which way the switch is and opens the sheet that explains
 * it. A visitor sees a private binder only when its owner brought it
 * to a night and showed it to that night's attendees, and is told so;
 * the title already says whose binder it is.
 */
function binderLine(binder: Binder): string | null {
  if (binder.yours || binder.forTrade || binder.isPublic) return null;
  return nightSharedLine(binder.ownerName);
}

/**
 * Which way the switch is, as a pill: lime when up for trade, quiet
 * otherwise. The owner's opens the settings sheet, where the switch
 * and its explanation live; a visitor's is a label.
 */
function StatusPill({
  label,
  on,
  onPress,
}: {
  label: string;
  on: boolean;
  onPress?: () => void;
}) {
  const body = (
    <>
      <Ionicons
        name={on ? "swap-horizontal" : "lock-closed"}
        size={12}
        color={on ? colors.accentContrast : colors.textSecondary}
      />
      <Text
        maxFontSizeMultiplier={1.3}
        style={{
          color: on ? colors.accentContrast : colors.textSecondary,
          fontSize: 12,
          fontWeight: "700",
        }}
      >
        {label}
      </Text>
      {onPress ? (
        <Ionicons
          name="chevron-down"
          size={11}
          color={on ? colors.accentContrast : colors.textMuted}
        />
      ) : null}
    </>
  );
  const style = {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: spacing(1),
    paddingHorizontal: spacing(2.5),
    paddingVertical: spacing(1),
    borderRadius: 999,
    borderWidth: on ? 0 : 1,
    borderColor: colors.border,
    backgroundColor: on ? colors.accent : colors.elevated,
  };
  if (!onPress) return <View style={style}>{body}</View>;
  return (
    <Tap
      onPress={onPress}
      hitSlop={6}
      accessibilityRole="button"
      accessibilityLabel={`${label}. Binder settings`}
      style={style}
    >
      {body}
    </Tap>
  );
}

/**
 * The move tip, until the owner has held a card once: a quiet bar with
 * a close, not a sentence that sits under the page forever.
 */
function MoveTip({ onClose }: { onClose: () => void }) {
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: spacing(2),
        paddingHorizontal: spacing(3),
        paddingVertical: spacing(2),
        borderRadius: radius.control,
        borderWidth: 1,
        borderColor: colors.border,
        backgroundColor: colors.surface,
      }}
    >
      <Ionicons name="hand-left-outline" size={15} color={colors.accent} />
      <Text style={{ flex: 1, color: colors.textSecondary, fontSize: 12 }}>
        {MOVE_HINT}
      </Text>
      <Tap onPress={onClose} hitSlop={10} accessibilityLabel="Hide tip">
        <Ionicons name="close" size={16} color={colors.textMuted} />
      </Tap>
    </View>
  );
}

/* ------------------------------------------------------------------ */
/* Hold and drag                                                       */
/* ------------------------------------------------------------------ */

/** A card in hand: which, where it came from, where its overlay starts. */
interface Held {
  entryId: string;
  /** The card itself, kept so the overlay can fade out after a drop on Remove has taken it off the shelf. */
  card: BinderCard;
  /** Its pocket when it was picked up, and the page that pocket is on. */
  from: number;
  page: number;
  /** Where the overlay is drawn from, in the frame's coordinates. */
  x: number;
  y: number;
}

interface DragToPocket {
  held: Held | null;
  /** The pocket, in the whole binder, the held card would land in; null off the grid. */
  target: number | null;
  /** The finger is over the Remove zone. */
  overRemove: boolean;
  dragX: SharedValue<number>;
  dragY: SharedValue<number>;
  lift: SharedValue<number>;
  /** The overlay's opacity: 1 in hand, fading to 0 on a drop on Remove. */
  presence: SharedValue<number>;
  /** The one gesture, on the page frame. */
  gesture: ReturnType<typeof Gesture.Pan>;
  /** The page frame's place in its parent, so the zone can be put in its coordinates. */
  onFrameLayout: (event: LayoutChangeEvent) => void;
  /** The Remove zone's place in the frame's parent. */
  onRemoveZoneLayout: (event: LayoutChangeEvent) => void;
}

/** A rectangle in a parent's coordinates, as onLayout reports one. */
interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * The gesture, all of it: one pan from react-native-gesture-handler on
 * the page frame, activating after HOLD_MS with the finger still. The
 * pan's own events carry the finger in the frame's coordinates, so the
 * card under it, the pocket it is over and the Remove zone are all
 * asked in one coordinate system. The shared values move the overlay
 * on the UI thread; everything that decides something runs on the JS
 * thread through runOnJS and reads live state from refs, so the
 * gesture, built once, never holds a stale idea of the binder.
 */
function useDragToPocket({
  enabled,
  cards,
  geometry,
  page,
  pageCount,
  onTurn,
  onPlace,
  onRemove,
}: {
  enabled: boolean;
  /** Every card, by pocket. */
  cards: BinderCard[];
  geometry: Geometry;
  /** The page open now. */
  page: number;
  pageCount: () => number;
  /** Turn to this page: a held card resting at the edge. */
  onTurn: (page: number) => void;
  /** Told once, on the drop: this card goes in this pocket. */
  onPlace: (entryId: string, pocket: number) => void;
  /** Told once, on a drop on Remove: this card leaves the binder. */
  onRemove: (entryId: string) => void;
}): DragToPocket {
  const [held, setHeld] = useState<Held | null>(null);
  const [target, setTarget] = useState<number | null>(null);
  const [overRemove, setOverRemove] = useState(false);

  /* Live state, read by the handlers at the moment of the question. */
  const live = useRef({ cards, geometry, page, pageCount, onTurn, onPlace, onRemove });
  live.current = { cards, geometry, page, pageCount, onTurn, onPlace, onRemove };

  /* Only the owner, and read live: the gesture is built once. */
  const enabledRef = useRef(enabled);
  enabledRef.current = enabled;

  const dragX = useSharedValue(0);
  const dragY = useSharedValue(0);
  const lift = useSharedValue(0);
  const presence = useSharedValue(1);

  /* The card in hand, as the handlers see it. */
  const source = useRef<Held | null>(null);
  const targetRef = useRef<number | null>(null);
  const overRemoveRef = useRef(false);
  const droppingRef = useRef(false);
  /* The page the finger is on now: a held card can turn it. */
  const pageRef = useRef(page);
  /* The last finger, so a page turn can re-aim without a move. */
  const finger = useRef({ x: 0, y: 0 });
  /* The edge being rested on, and the timer that turns the page. */
  const edge = useRef<-1 | 0 | 1>(0);
  const edgeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /* The page frame and the Remove zone, both in the frame's parent's
     coordinates; the zone is null until it has been laid out. */
  const frameRef = useRef<Box>({ x: 0, y: 0, width: 0, height: 0 });
  const zoneRef = useRef<Box | null>(null);

  const stopEdge = () => {
    if (edgeTimer.current) clearTimeout(edgeTimer.current);
    edgeTimer.current = null;
    edge.current = 0;
  };
  useEffect(() => stopEdge, []);

  /** Whether a finger at (x, y), in the frame's coordinates, is over the Remove zone. */
  const overZone = (fingerX: number, fingerY: number) => {
    const zone = zoneRef.current;
    if (!zone) return false;
    const frame = frameRef.current;
    const left = zone.x - frame.x;
    const top = zone.y - frame.y;
    return (
      fingerX >= left &&
      fingerX <= left + zone.width &&
      fingerY >= top &&
      fingerY <= top + zone.height
    );
  };

  /** The pocket on the open page under (x, y), within the page (0 to 8), or null off the grid. */
  const pocketAt = (fingerX: number, fingerY: number): number | null => {
    const g = live.current.geometry;
    if (g.slotW <= 0 || g.slotH <= 0) return null;
    const col = Math.floor((fingerX - PAGE_PAD) / g.slotW);
    const row = Math.floor((fingerY - PAGE_PAD) / g.slotH);
    const inside = col >= 0 && col < BINDER_LAYOUT && row >= 0 && row < BINDER_LAYOUT;
    return inside ? row * BINDER_LAYOUT + col : null;
  };

  /**
   * The pocket under the finger, across the whole binder; below the
   * grid, the Remove zone is asked. A change ticks.
   */
  const aim = (fingerX: number, fingerY: number) => {
    const local = pocketAt(fingerX, fingerY);
    const next = local === null ? null : pageRef.current * POCKETS_PER_PAGE + local;
    const over = local === null && overZone(fingerX, fingerY);
    if (over !== overRemoveRef.current) {
      overRemoveRef.current = over;
      setOverRemove(over);
      if (over) Haptics.selectionAsync().catch(() => {});
    }
    if (next === targetRef.current) return;
    targetRef.current = next;
    setTarget(next);
    if (next !== null) Haptics.selectionAsync().catch(() => {});
  };

  /**
   * Resting at the left or right edge of the frame turns the page
   * after EDGE_TURN_MS, and keeps turning while the finger stays.
   */
  const watchEdge = (fingerX: number, fingerY: number) => {
    const width = frameRef.current.width;
    const onFrame = fingerY >= 0 && fingerY <= frameRef.current.height;
    const side: -1 | 0 | 1 =
      !onFrame || width <= 0
        ? 0
        : fingerX < EDGE_WIDTH
          ? -1
          : fingerX > width - EDGE_WIDTH
            ? 1
            : 0;
    if (side === edge.current) return;
    stopEdge();
    edge.current = side;
    if (side === 0) return;
    const turn = () => {
      const next = pageRef.current + side;
      if (next < 0 || next >= live.current.pageCount()) {
        stopEdge();
        return;
      }
      pageRef.current = next;
      live.current.onTurn(next);
      aim(finger.current.x, finger.current.y);
      edgeTimer.current = setTimeout(turn, EDGE_TURN_MS);
    };
    edgeTimer.current = setTimeout(turn, EDGE_TURN_MS);
  };

  /** The overlay has landed: the real pocket shows the card from here. */
  const land = () => {
    source.current = null;
    droppingRef.current = false;
    targetRef.current = null;
    overRemoveRef.current = false;
    zoneRef.current = null;
    setHeld(null);
    setTarget(null);
    setOverRemove(false);
    dragX.value = 0;
    dragY.value = 0;
    lift.value = 0;
    presence.value = 1;
  };

  /** The hold has lasted: the card under the finger lifts, with a firm tick. */
  const pickUp = (fingerX: number, fingerY: number) => {
    if (!enabledRef.current || source.current) return;
    const local = pocketAt(fingerX, fingerY);
    if (local === null) return;
    pageRef.current = clamp(live.current.page, 0, live.current.pageCount() - 1);
    const pocket = pageRef.current * POCKETS_PER_PAGE + local;
    const card = live.current.cards.find((entry) => entry.pocket === pocket);
    if (!card) return;
    const cell = cellOf(local, live.current.geometry);
    droppingRef.current = false;
    targetRef.current = pocket;
    overRemoveRef.current = false;
    finger.current = { x: fingerX, y: fingerY };
    source.current = {
      entryId: card.entryId,
      card,
      from: pocket,
      page: pageRef.current,
      x: cell.x,
      y: cell.y,
    };
    dragX.value = 0;
    dragY.value = 0;
    presence.value = 1;
    lift.value = withSpring(1, SPRING);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    setHeld(source.current);
    setTarget(pocket);
    setOverRemove(false);
  };

  /** The same finger, moving: aim, and watch the edges. */
  const moveTo = (fingerX: number, fingerY: number) => {
    if (!source.current || droppingRef.current) return;
    finger.current = { x: fingerX, y: fingerY };
    aim(fingerX, fingerY);
    watchEdge(fingerX, fingerY);
  };

  /**
   * The drop. Over a pocket, the screen paints placeInPockets at once
   * and the overlay glides onto the pocket; over Remove, the card
   * leaves the binder and the overlay fades out where it is; off the
   * grid, the card goes home, to its own page if the page had turned.
   */
  const release = () => {
    stopEdge();
    const from = source.current;
    if (!from || droppingRef.current) return;
    droppingRef.current = true;
    const g = live.current.geometry;
    if (overRemoveRef.current) {
      overRemoveRef.current = false;
      targetRef.current = null;
      setTarget(null);
      setOverRemove(false);
      live.current.onRemove(from.entryId);
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
      lift.value = withTiming(0, DROP);
      presence.value = withTiming(0, DROP, (finished) => {
        if (finished) runOnJS(land)();
      });
      return;
    }
    const to = targetRef.current;
    let local = from.from % POCKETS_PER_PAGE;
    if (to !== null) {
      local = to % POCKETS_PER_PAGE;
      if (to !== from.from) {
        live.current.onPlace(from.entryId, to);
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      }
    } else if (pageRef.current !== from.page) {
      pageRef.current = from.page;
      live.current.onTurn(from.page);
    }
    targetRef.current = null;
    setTarget(null);
    const cell = cellOf(local, g);
    lift.value = withTiming(0, DROP);
    dragY.value = withTiming(cell.y - from.y, DROP);
    dragX.value = withTiming(cell.x - from.x, DROP, (finished) => {
      if (finished) runOnJS(land)();
    });
  };

  /* Stable doors for the worklets, which keep what they were built with. */
  const doors = useRef({ pickUp, moveTo, release });
  doors.current = { pickUp, moveTo, release };
  const onPickUp = useCallback(
    (x: number, y: number) => doors.current.pickUp(x, y),
    [],
  );
  const onMove = useCallback((x: number, y: number) => doors.current.moveTo(x, y), []);
  const onRelease = useCallback(() => doors.current.release(), []);

  /*
   * The one touch. Pan, activating after the hold with the finger
   * still: a finger that moves sooner is a swipe, so the pan fails and
   * the pager (or the screen) has it. On activation the gesture
   * handler cancels the card's own press, so a drag never opens the
   * viewer; a tap ends before the hold and is the card's press.
   */
  const gesture = useMemo(
    () =>
      Gesture.Pan()
        .enabled(enabled)
        .activateAfterLongPress(HOLD_MS)
        .onStart((event) => {
          "worklet";
          runOnJS(onPickUp)(event.x, event.y);
        })
        .onUpdate((event) => {
          "worklet";
          dragX.value = event.translationX;
          dragY.value = event.translationY;
          runOnJS(onMove)(event.x, event.y);
        })
        .onEnd(() => {
          "worklet";
          runOnJS(onRelease)();
        }),
    [enabled, dragX, dragY, onPickUp, onMove, onRelease],
  );

  return {
    held,
    target,
    overRemove,
    dragX,
    dragY,
    lift,
    presence,
    gesture,
    onFrameLayout: (event) => {
      frameRef.current = event.nativeEvent.layout;
    },
    onRemoveZoneLayout: (event) => {
      zoneRef.current = event.nativeEvent.layout;
    },
  };
}

/* ------------------------------------------------------------------ */
/* The page and its pockets                                            */
/* ------------------------------------------------------------------ */

/**
 * One page: nine real pockets, three across, from pageOf. An empty
 * pocket is a "+" for THAT pocket for the owner and plain black for
 * anyone else. Every pocket slides to its new place (SLIDE) when a held
 * card makes the others make way. The frame and the pockets are the
 * shared ones in pockets.tsx; what is in each pocket is this screen's.
 */
const BinderPage = memo(function BinderPage({
  page,
  geometry,
  slots,
  shelf,
  shelfAt,
  yours,
  heldId,
  landing,
  onAdd,
  offer,
  wanted,
  fresh,
  prices,
}: {
  page: number;
  geometry: Geometry;
  /** This page's nine pockets, gaps as undefined. */
  slots: (BinderCard | undefined)[];
  shelf: ZoomCard[];
  /** Each card's place on the whole shelf. */
  shelfAt: Map<string, number>;
  yours: boolean;
  /** The card in hand, drawn here as the dashed outline of where it is or will be. */
  heldId: string | null;
  /** The held card is over a pocket: its outline wears the accent ring. */
  landing: boolean;
  /** The "+" in an empty pocket: the add menu, for that pocket. */
  onAdd: (pocket: number) => void;
  /** The offer being built, on somebody's trade binder; null otherwise. */
  offer: BinderOffer | null;
  /** Card ids somebody nearby wants: those pockets wear the strip. */
  wanted: Readonly<Record<string, number>>;
  /** Card ids that just went in, from a pickup: NEW on their pockets. */
  fresh: ReadonlySet<string>;
  /** entryId -> one copy's market price, for the tag on each pocket. */
  prices: Readonly<Record<string, number | null>>;
}) {
  const { pocketWidth, pocketHeight } = geometry;
  /* The page's first empty pocket says "+ Add"; the rest stay quiet. */
  const firstEmpty = slots.findIndex((card) => !card);

  return (
    <PageFrame geometry={geometry}>
      {slots.map((card, index) => {
        const pocket = page * POCKETS_PER_PAGE + index;
        if (!card) {
          return (
            <Animated.View key={`empty-${pocket}`} layout={SLIDE}>
              {yours ? (
                <AddPocket
                  width={pocketWidth}
                  height={pocketHeight}
                  quiet={index !== firstEmpty}
                  onPress={() => onAdd(pocket)}
                />
              ) : (
                <EmptyPocket width={pocketWidth} height={pocketHeight} />
              )}
            </Animated.View>
          );
        }
        const placeholder = heldId === card.entryId;
        return (
          <Animated.View key={card.entryId} layout={SLIDE}>
            <BinderPocket
              card={card}
              index={index}
              geometry={geometry}
              shelf={shelf}
              position={shelfAt.get(card.entryId) ?? 0}
              yours={yours}
              placeholder={placeholder}
              targeted={placeholder && landing}
              offer={offer}
              wanted={wanted[card.cardId] ?? 0}
              fresh={fresh.has(card.cardId)}
              price={prices[card.entryId] ?? null}
            />
          </Animated.View>
        );
      })}
    </PageFrame>
  );
}, samePage);

/**
 * Whether a page has anything new to draw. Its nine slots are a fresh
 * array on every render of the screen, and while a card is held the
 * ones that made way are fresh objects too, so they are compared by
 * what they hold; everything else is the same object unless it changed.
 * A held card moving from one pocket to the next used to draw every
 * page of the binder again; now it draws the pages whose cards moved.
 */
function samePage(
  before: {
    page: number;
    geometry: Geometry;
    slots: (BinderCard | undefined)[];
    shelf: ZoomCard[];
    shelfAt: Map<string, number>;
    yours: boolean;
    heldId: string | null;
    landing: boolean;
    onAdd: (pocket: number) => void;
    offer: BinderOffer | null;
    wanted: Readonly<Record<string, number>>;
    fresh: ReadonlySet<string>;
    prices: Readonly<Record<string, number | null>>;
  },
  after: typeof before,
): boolean {
  return (
    before.page === after.page &&
    before.prices === after.prices &&
    before.wanted === after.wanted &&
    before.fresh === after.fresh &&
    before.geometry === after.geometry &&
    before.shelf === after.shelf &&
    before.shelfAt === after.shelfAt &&
    before.yours === after.yours &&
    before.heldId === after.heldId &&
    before.landing === after.landing &&
    before.onAdd === after.onAdd &&
    before.offer === after.offer &&
    before.slots.length === after.slots.length &&
    before.slots.every((card, index) => sameShallow(card, after.slots[index]))
  );
}

/**
 * A card in its pocket: the shared Pocket (the black ring, the
 * sleeve's lip, the clipping, the dashed outline while its card is in
 * the air, the accent ring where a held card will land) with the
 * picture in it, the copies as the quantity tag in a corner when there
 * is more than one, and the lime strip at the foot when it is on the
 * viewer's hunts. The owner moves it by holding it and takes it out by
 * dropping it on Remove; nothing on the pocket itself does either.
 *
 * The picture is told the width inside the ring and the pocket clips
 * the rest. A tap is the picture's own press: the card large.
 */
const BinderPocket = memo(function BinderPocket({
  card,
  index,
  geometry,
  shelf,
  position,
  yours,
  placeholder,
  targeted,
  offer,
  wanted,
  fresh,
  price,
}: {
  card: BinderCard;
  /** This pocket's place on its page. */
  index: number;
  geometry: Geometry;
  shelf: ZoomCard[];
  position: number;
  yours: boolean;
  /** Its card is in the air: an empty dashed outline. */
  placeholder: boolean;
  /** The held card will land here: the accent ring. */
  targeted: boolean;
  offer: BinderOffer | null;
  /** How many nearby want it: the owner's flame in the corner. */
  wanted: number;
  /** Just went in, from a friend's pickup: NEW at the foot. */
  fresh: boolean;
  /** One copy's market price: the tag in the corner. Null: none. */
  price: number | null;
}) {
  const { pocketWidth: width } = geometry;
  /* In your offer: the pocket wears the accent ring, so a pick reads
     at a glance across the page (2026-12-18). */
  const picked = Boolean(offer?.picks[card.entryId]);
  /* The strip at the foot: the visitor's ON YOUR HUNT, or NEW from a
     pickup. Demand is the owner's flame in the corner instead, with how
     many want it (2026-12-16): said on the card, not in a sentence. */
  const strip = card.onYourHunt ? "ON YOUR HUNT" : fresh ? "NEW" : null;

  return (
    <Pocket
      geometry={geometry}
      accessibilityLabel={pocketLabel(
        card.name,
        index,
        `${wanted > 0 ? `, ${wantedBadgeLabel(wanted)}` : ""}${yours ? ", hold to move" : ""}`,
      )}
      placeholder={placeholder}
      targeted={targeted || picked}
      corner={
        <>
          <Copies quantity={card.quantity} />
          {price !== null ? <PriceTag price={price} raised={strip !== null} /> : null}
          {wanted > 0 ? <WantedBadge count={wanted} /> : null}
          {strip ? (
            <View
              pointerEvents="none"
              style={{
                position: "absolute",
                left: 0,
                right: 0,
                bottom: 0,
                backgroundColor: colors.accent,
                paddingVertical: 2,
                alignItems: "center",
              }}
            >
              <Text
                maxFontSizeMultiplier={1.3}
                style={{
                  color: colors.accentContrast,
                  fontSize: 11,
                  fontWeight: "700",
                  letterSpacing: 1,
                }}
              >
                {strip}
              </Text>
            </View>
          ) : null}
        </>
      }
    >
      <CardImage
        imageUrl={card.imageUrl}
        width={width - 2 * POCKET_RING}
        name={card.name}
        cardNumber={card.number}
        caption={card.printingLabel}
        note={card.note}
        direction="showcase"
        siblings={shelf}
        position={position}
        have={offer ? offer.haveOf(card) : null}
        picks={offer?.picks}
        onPicks={offer?.onPicks}
        /* Tap to put it in your offer, tap again to take it out; hold
           to see it big (2026-12-02). */
        onTap={
          offer
            ? () => {
                const next = { ...offer.picks };
                if (next[card.entryId]) delete next[card.entryId];
                else next[card.entryId] = 1;
                offer.onPicks(next);
                Haptics.selectionAsync().catch(() => {});
              }
            : undefined
        }
      />
      {offer?.picks[card.entryId] ? <PickedBadge /> : null}
      {offer && !offer.picks[card.entryId] && offer.offered.has(card.entryId) ? (
        <OfferedTag />
      ) : null}
    </Pocket>
  );
}, samePocket);

/** A pocket draws again when its card says something new, not when
    the same card arrives as a fresh object (a card that made way for a
    held one is rebuilt on every hover). */
function samePocket(
  before: {
    card: BinderCard;
    index: number;
    geometry: Geometry;
    shelf: ZoomCard[];
    position: number;
    yours: boolean;
    placeholder: boolean;
    targeted: boolean;
    offer: BinderOffer | null;
    wanted: number;
    fresh: boolean;
    price: number | null;
  },
  after: typeof before,
): boolean {
  return (
    sameShallow(before.card, after.card) &&
    before.price === after.price &&
    before.wanted === after.wanted &&
    before.fresh === after.fresh &&
    before.index === after.index &&
    before.geometry === after.geometry &&
    before.shelf === after.shelf &&
    before.position === after.position &&
    before.yours === after.yours &&
    before.placeholder === after.placeholder &&
    before.targeted === after.targeted &&
    before.offer === after.offer
  );
}

/**
 * The drop that takes a card out: a dashed outline in the danger
 * colour under the page, drawn only while a card is in hand. Under
 * the finger it fills in, so the hand knows before it lets go. Its
 * layout is reported to the gesture, which reads it against the page
 * frame's own.
 */
function RemoveZone({
  over,
  onLayout,
}: {
  /** The held card is over it. */
  over: boolean;
  onLayout: (event: LayoutChangeEvent) => void;
}) {
  return (
    <View
      onLayout={onLayout}
      accessibilityLabel="Remove from binder"
      style={{
        alignSelf: "stretch",
        borderRadius: radius.card,
        borderWidth: over ? POCKET_RING : 1,
        borderStyle: over ? "solid" : "dashed",
        borderColor: colors.danger,
        backgroundColor: over ? colors.elevated : colors.canvas,
        paddingVertical: spacing(4),
        alignItems: "center",
        justifyContent: "center",
        flexDirection: "row",
        gap: spacing(2),
      }}
    >
      <Ionicons name="trash-outline" size={18} color={colors.danger} />
      <Text style={{ color: colors.danger, fontWeight: "700", fontSize: 14 }}>
        Remove
      </Text>
    </View>
  );
}

/**
 * The card in hand: drawn over the page from the picked-up pocket's
 * place, moved only by the finger, larger by LIFT_SCALE, with a shadow
 * and the accent ring. It never re-lays out, so it never jumps; on
 * release it glides onto its pocket and the page takes over.
 */
function HeldPocket({
  card,
  geometry,
  left,
  top,
  dragX,
  dragY,
  lift,
  presence,
}: {
  card: BinderCard;
  geometry: Geometry;
  left: number;
  top: number;
  dragX: SharedValue<number>;
  dragY: SharedValue<number>;
  lift: SharedValue<number>;
  /** 1 in hand; fades to 0 after a drop on Remove. */
  presence: SharedValue<number>;
}) {
  const { pocketWidth: width, pocketHeight: height } = geometry;
  const style = useAnimatedStyle(() => ({
    transform: [
      { translateX: dragX.value },
      { translateY: dragY.value },
      { scale: 1 + LIFT_SCALE * lift.value },
    ],
    shadowOpacity: 0.5 * lift.value,
    opacity: presence.value,
  }));

  return (
    <Animated.View
      pointerEvents="none"
      accessibilityLabel={`${card.name}, in hand`}
      style={[
        {
          position: "absolute",
          left,
          top,
          width,
          height,
          borderRadius: 5,
          zIndex: 10,
          elevation: 10,
          shadowColor: colors.canvas,
          shadowRadius: 12,
          shadowOffset: { width: 0, height: 8 },
        },
        style,
      ]}
    >
      {/* The shadow is the outer view's; the clipping is this one's,
          so the clip never cuts the shadow off. */}
      <View
        style={{
          flex: 1,
          borderRadius: 5,
          borderWidth: POCKET_RING,
          borderColor: colors.accent,
          backgroundColor: colors.canvas,
          overflow: "hidden",
        }}
      >
        <RemoteImage
          uri={card.imageUrl}
          contentFit="contain"
          style={{
            width: width - 2 * POCKET_RING,
            height: Math.round(((width - 2 * POCKET_RING) * 88) / 63),
            borderRadius: radius.control / 2,
            backgroundColor: colors.canvas,
          }}
        />
        <SleeveLip />
        <Copies quantity={card.quantity} />
      </View>
    </Animated.View>
  );
}

function Chip({
  label,
  count,
  on,
  onPress,
}: {
  label: string;
  count?: number;
  on: boolean;
  onPress: () => void;
}) {
  /* A 32pt chip with a 44pt touch area (it was about 22pt). */
  return (
    <Tap
      onPress={onPress}
      accessibilityLabel={count === undefined ? label : `${label} ${count}`}
      hitSlop={8}
      style={{
        minHeight: 32,
        justifyContent: "center",
        borderRadius: 999,
        borderWidth: 1,
        borderColor: on ? colors.accent : colors.border,
        backgroundColor: on ? colors.accent : colors.surface,
        paddingHorizontal: spacing(3),
        paddingVertical: spacing(1),
      }}
    >
      <Text
        style={{
          color: on ? colors.accentContrast : colors.textSecondary,
          fontWeight: "600",
          fontSize: 12,
        }}
      >
        {label}
        {count === undefined ? "" : ` ${count}`}
      </Text>
    </Tap>
  );
}

/**
 * Your own binder's settings, in a sheet behind the pencil in the
 * header: the website's Binder settings sheet, the same fields in
 * the same order. Nothing in it needs a Save button, so it has none.
 */
function BinderSettingsSheet({
  visible,
  binder,
  error,
  onClose,
  onSave,
  onDelete,
}: {
  visible: boolean;
  binder: Binder;
  /** The last write that did not save, shown in the sheet too. */
  error: string | null;
  onClose: () => void;
  onSave: (patch: BinderSettingsPatch) => void;
  /** The delete confirm. */
  onDelete: () => void;
}) {
  const insets = useSafeAreaInsets();
  if (!visible) return null;

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <SheetBackdrop />
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <Pressable onPress={onClose} style={{ flex: 1, justifyContent: "flex-end" }}>
          {/* The app's bottom sheet (share-post-sheet.tsx): no title and
              no X (2026-12-17, the founder: "no need for an x ... we
              have tap to close everywhere on the app, and swipe down to
              close"). A tap off it, a pull down from its handle, or a
              swipe from its left edge closes it (sheet-swipe.tsx). */}
          <SwipeToClose
            onClose={onClose}
            pullZone={spacing(8)}
            style={{
              maxHeight: "85%",
              backgroundColor: colors.surface,
              borderTopLeftRadius: radius.panel,
              borderTopRightRadius: radius.panel,
              borderWidth: 1,
              borderColor: colors.border,
              paddingTop: spacing(2),
              paddingHorizontal: spacing(4),
              paddingBottom: spacing(3) + insets.bottom,
              gap: spacing(3),
            }}
          >
            <View
              accessible
              accessibilityLabel="Binder settings"
              style={{
                alignSelf: "center",
                width: 36,
                height: 5,
                borderRadius: 3,
                backgroundColor: colors.borderStrong,
              }}
            />
            <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
              <BinderSettings binder={binder} onSave={onSave} onDelete={onDelete} />
              <ErrorLine message={error} />
            </ScrollView>
          </SwipeToClose>
        </Pressable>
      </KeyboardAvoidingView>
    </Modal>
  );
}

/**
 * The settings themselves: the binder's name, Up for trade, the
 * cover, and Delete binder at the bottom. Every change saves at once
 * and paints at once; the name saves when the field is left or
 * Return is pressed. Every binder has all four: there is no binder
 * that cannot be renamed or deleted, and deleting the last one leaves
 * the profile with "+" alone.
 *
 * The one switch says Up for trade, and on means public and tradable.
 * The founder: "a toggle to enable it as a public / trade binder.
 * Anything that's public is up for trade."
 */
function BinderSettings({
  binder,
  onSave,
  onDelete,
}: {
  binder: Binder;
  onSave: (patch: BinderSettingsPatch) => void;
  /** The delete confirm. */
  onDelete: () => void;
}) {
  /* The name as typed; what is saved is the trimmed, non-empty one. */
  const [name, setName] = useState(binder.name);
  useEffect(() => {
    setName(binder.name);
  }, [binder.name]);
  const saveName = () => {
    const trimmed = name.trim();
    if (!trimmed) {
      setName(binder.name);
      return;
    }
    if (trimmed !== binder.name) onSave({ name: trimmed });
  };

  return (
    <View style={{ gap: spacing(3) }}>
      <View style={{ gap: spacing(2) }}>
        <Text style={{ color: colors.textPrimary, fontWeight: "700", fontSize: 13 }}>
          Name
        </Text>
        <Input
          value={name}
          onChangeText={(text) => setName(text.slice(0, BINDER_NAME_MAX))}
          onBlur={saveName}
          onSubmitEditing={saveName}
          returnKeyType="done"
          maxLength={BINDER_NAME_MAX}
          autoCapitalize="words"
          accessibilityLabel="Binder name"
        />
      </View>

      {/* Public, then for trade: you can show a binder without putting
          its cards up, but anything up for trade is shown, so the first
          switch holds on while the second is on. */}
      {binder.isDefault ? null /* The Trades binder every account has: no
           switches to turn (binder.ts). Its first-open tips say what Up
           for trade does; the sheet stays short (2026-12-17). */ : (
        <>
      <View style={{ flexDirection: "row", alignItems: "center", gap: spacing(3) }}>
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <Text style={{ color: colors.textPrimary, fontWeight: "600", fontSize: 15 }}>
            Show on your profile
          </Text>
          <Text style={{ color: colors.textMuted, fontSize: 12 }}>
            {binder.forTrade ? PUBLIC_FOR_TRADE_LINE : PUBLIC_LINE}
          </Text>
        </View>
        <Switch
          value={binder.isPublic || binder.forTrade}
          disabled={binder.forTrade}
          onValueChange={(next) => onSave({ isPublic: next })}
          trackColor={{ true: colors.accent, false: colors.borderStrong }}
          thumbColor={colors.textPrimary}
          accessibilityLabel="Show on your profile"
        />
      </View>

      <View style={{ flexDirection: "row", alignItems: "center", gap: spacing(3) }}>
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <Text style={{ color: colors.textPrimary, fontWeight: "600", fontSize: 15 }}>
            Up for trade
          </Text>
          <Text style={{ color: colors.textMuted, fontSize: 12 }}>
            {FOR_TRADE_LINE}
          </Text>
        </View>
        <Switch
          value={binder.forTrade}
          /* Up for trade is shown too: the patch says so, so the first
             switch reads on before the server answers. */
          onValueChange={(next) =>
            onSave(next ? { forTrade: true, isPublic: true } : { forTrade: false })
          }
          trackColor={{ true: colors.accent, false: colors.borderStrong }}
          thumbColor={colors.textPrimary}
          accessibilityLabel="Up for trade"
        />
      </View>
        </>
      )}

      <View style={{ gap: spacing(2) }}>
        <Text style={{ color: colors.textPrimary, fontWeight: "700", fontSize: 13 }}>
          Cover
        </Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <View style={{ flexDirection: "row", gap: spacing(3) }}>
            {BINDER_COVERS.map((cover) => {
              const on = binder.cover === cover.id;
              return (
                <Tap
                  key={cover.id}
                  onPress={() => {
                    if (!on) onSave({ cover: cover.id });
                  }}
                  accessibilityLabel={`${cover.name} cover`}
                  style={{ alignItems: "center", gap: spacing(1) }}
                >
                  <View
                    style={{
                      padding: 2,
                      borderRadius: 8,
                      borderWidth: 2,
                      borderColor: on ? colors.accent : "transparent",
                    }}
                  >
                    <BinderCover cover={cover.id} size="xs" plain />
                  </View>
                  <Text
                    style={{
                      color: on ? colors.textPrimary : colors.textSecondary,
                      fontWeight: on ? "700" : "400",
                      fontSize: 11,
                    }}
                  >
                    {cover.name}
                  </Text>
                </Tap>
              );
            })}
          </View>
        </ScrollView>
      </View>

      {binder.isDefault ? null : (
        <Tap
          onPress={onDelete}
          accessibilityLabel="Delete binder"
          style={{ alignSelf: "flex-start", paddingVertical: spacing(1) }}
        >
          <Text style={{ color: colors.danger, fontWeight: "600", fontSize: 14 }}>
            Delete binder
          </Text>
        </Tap>
      )}
    </View>
  );
}

/**
 * The second step of a delete, in the website's words: the name, how
 * many cards go with it, Keep and Delete.
 */
function DeleteBinderConfirm({
  binder,
  onKeep,
  onDelete,
}: {
  /** Null while closed. */
  binder: Binder | null;
  onKeep: () => void;
  onDelete: () => void;
}) {
  if (!binder) return null;
  const line = `Delete ${binder.name}? Its ${binder.count} ${
    binder.count === 1 ? "card leaves" : "cards leave"
  } with it.`;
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
            Delete binder
          </Text>
          <Body>{line}</Body>
          <View style={{ flexDirection: "row", gap: spacing(2) }}>
            <View style={{ flex: 1 }}>
              <Button label="Keep" variant="secondary" onPress={onKeep} />
            </View>
            <View style={{ flex: 1 }}>
              <Button label="Delete" onPress={onDelete} />
            </View>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

/** The one thing a visitor can do from a binder this round. */
function MessageOwner({ playerId, name }: { playerId: string; name: string }) {
  const navigation = useNavigation<NativeStackNavigationProp<StackParams>>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const message = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const result = await openDirectThread(playerId);
      if (result.ok && result.threadId) {
        navigation.navigate("LocalThread", { threadId: result.threadId });
        return;
      }
      setError(result.message ?? "Could not start the conversation.");
    } catch (caught) {
      setError(serverMessage(caught) ?? "Could not start the conversation.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ gap: spacing(2) }}>
      <Button
        label={`Message ${name}`}
        variant="secondary"
        busy={busy}
        onPress={() => void message()}
      />
      <ErrorLine message={error} />
    </View>
  );
}
