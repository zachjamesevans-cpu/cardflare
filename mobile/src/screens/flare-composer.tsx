import {
  AddingToHunt,
  type HuntChoice,
} from "../composer-sheets";
import { Frosted } from "../frosted";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { cartSaved, onCartWritten } from "../flare-cart";
import { artFlared, cardFlared, useMyFlares } from "../my-flares";
import { Ionicons } from "@expo/vector-icons";
import { StackActions, useNavigation, useRoute } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import * as Haptics from "expo-haptics";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import {
  Animated,
  Easing,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";

import { dismissSwipe } from "../swipe-delete";

import type { StackParams, TabParams } from "../../App";
import {
  ApiError,
  type FeedEntry,
  type CardPagePlayer,
  friendlyError,
  getCardPage,
  getHunts,
  getMe,
  getNearbySettings,
  type Hunt,
  type Me,
  type NearbySettings,
  publishFlare,
  searchCards,
  setOpenToTrades,
  storedAccessToken,
} from "../api";
import { CardTray } from "../card-tray";
import { lineKey, type PickedLine } from "../card-select";
import { FloatBackdrop, FloatClose } from "../float-backdrop";
import { cachedPlayerId, readCache, writeCache } from "../cache";
import { markFeedStale } from "../feed-refresh";
import { FlareFeedCard } from "../flare-feed-card";
import { useTabBarInset } from "../glass";
import { haveLocationPermission, requestCoords, type Coords } from "../location";
import { HUNTS_ENABLED } from "../hunts-enabled";
import { LOCAL_ENABLED } from "../local-enabled";
import { NearbyCard } from "../nearby";
import type { PostRef } from "../post-social";
import { leftovers } from "../post-leftovers";
import { postSummary } from "../post-summary";
import { PlayerAvatar } from "../player-avatar";
import { pingLine, whoHasItLine } from "../who-has-it-copy";
import { FadeIn } from "../fade-in";
import { RemoteImage } from "../remote-image";
import { Stepper } from "../stepper";
import { colors, gutter, spacing } from "../theme";
import {
  AsyncButton,
  Body,
  Button,
  Card,
  CardImage,
  ErrorLine,
  Input,
  Muted,
  Tap,
  Title,
} from "../ui";
import { Pill, type PostTarget } from "../flare-bits";
import { useLabFlag } from "../lab-flags";
import { demoOn } from "../demo/demo-mode";
import { demoRememberCards } from "../demo/demo-server";
import {
  AddCardsArea,
  IntentSwitch,
  MatchBanner,
  RoomLine,
  SendButton,
} from "../lab/composer-v2";

/**
 * The one composer: select cards, compose, post.
 *
 * The old screen posted one card per press, which is why a deck of
 * fourteen was fourteen posts and the founder asked for "an option
 * when posting a flare to have it in the same one". This one holds a
 * tray of cards, each with its own printing and count, and posts them
 * as ONE Flare through `publishFlare`. Looking for or Offering is
 * decided once for the post; a caption is written once; a hunt is
 * named once.
 *
 * THE DRAFT SURVIVES. Everything typed is written to the cache as it
 * changes and read back on the next open, so a phone call between
 * picking cards and posting them costs nothing. Posting clears it.
 *
 * The preview IS the Feed's post component with the draft poured in,
 * so what is shown before posting is what will be shown after.
 *
 * THE PREVIEW IS OPTIONAL. It used to be a step every post walked
 * through; now the compose step posts on its own, and "Preview" under
 * it opens the same look at the post for anyone who wants one. Both
 * Post buttons run the one `post` below, which refuses to start while
 * it is already running, so a tap on each cannot make two posts.
 */

/** A card in the tray, with what the poster decided about it. */
type DraftItem = PickedLine;

/** One line per printing: the picker's rule, src/card-select.tsx. */
const keyOf = lineKey;

/** What is saved between opens. Versioned so an older shape is dropped. */
interface Draft {
  v: 1;
  items: DraftItem[];
  intent: "want" | "showcase";
  caption: string;
  hunt: HuntChoice;
  acceptsTrade: boolean;
  acceptsCash: boolean;
}

const EMPTY: Draft = {
  v: 1,
  items: [],
  intent: "want",
  caption: "",
  hunt: null,
  acceptsTrade: true,
  acceptsCash: false,
};

const CAPTION_MAX = 280;

/** The card a card page handed over with "Post a Flare for it". */
export type HandedCard = NonNullable<NonNullable<TabParams["Flare"]>["card"]>;

/**
 * THE HANDED CARD GOES FIRST. The founder (2026-10-05): "Searching a
 * card from the feed and clicking post a flare for it, doesn't
 * automatically put the card in the flare screen. Should autofill as
 * the first flare." A card not in the draft becomes its first line:
 * any printing, one copy, Looking for. A card already in it has its
 * line moved to the front and nothing else touched, so a draft somebody
 * built by hand is never rewritten by a tap on a card page.
 */
export function withCardFirst(draft: Draft, card: HandedCard, line?: DraftItem): Draft {
  /* The same card AND art: another art of it is a line of its own. */
  const printingId = card.printingId ?? null;
  const at = draft.items.findIndex(
    (item) => item.cardId === card.cardId && (item.printingId ?? null) === printingId,
  );
  if (at >= 0) {
    if (at === 0) return draft;
    const items = [...draft.items];
    const [moved] = items.splice(at, 1);
    return moved ? { ...draft, items: [moved, ...items] } : draft;
  }
  return {
    ...draft,
    intent: "want",
    items: [
      line ?? {
        cardId: card.cardId,
        name: card.name,
        cardNumber: card.cardNumber,
        imageUrl: card.imageUrl,
        /* Filled by a search as soon as it answers; until then, and if
           it never does, the line is any printing. */
        printings: [],
        printingId: card.printingId ?? null,
        quantity: 1,
      },
      ...draft.items,
    ],
  };
}


export function FlareComposer({
  target,
  initialHuntId,
  huntSignal,
  initialCard,
  resolveTarget,
  resetSignal,
  onPosted,
  footer,
  openToTrades = false,
}: {
  target: PostTarget;
  /** The hunt to open into, from a hunt's "+". */
  initialHuntId?: string;
  /** Bumped on every "+", so the same hunt twice still opens into it. */
  huntSignal?: number;
  /** The card to open with as the first line, from a card page. */
  initialCard?: HandedCard;
  /**
   * Where the post really goes, asked at the moment of posting. The
   * Flare tab paints its last answer at once and decides again behind
   * it; posting waits for that decision rather than trusting the paint
   * (src/cache.ts, rule 3). Null is "nowhere to post", e.g. signed out.
   */
  resolveTarget?: () => Promise<PostTarget | null>;
  /** Bumped by the Flare tab on a re-tap while focused. */
  resetSignal?: number;
  /**
   * Whether the poster is open to trades in the room this posts to,
   * as the room last read it. Only a room target draws the toggle:
   * the Flare tab has no room to be open in.
   */
  openToTrades?: boolean;
  /** A post landed; the hub refreshes its list. */
  /**
   * Told what went up, so the list under the composer can show the
   * cards the instant the post lands rather than after a re-read. The
   * founder: "The second I hit post, it needs to be visible in flares."
   */
  onPosted?: (rows: Me["wants"], complete: boolean, summary?: string | null) => boolean | void;
  /** The Flare tab's Flares, rendered under the composer. */
  footer?: React.ReactNode;
}) {
  const navigation = useNavigation<NativeStackNavigationProp<StackParams>>();
  /* Opened as the Compose sheet, fitted to its contents (App.tsx). */
  const inSheet = useRoute().name === "Compose";
  const insets = useSafeAreaInsets();
  const tabInset = useTabBarInset();
  /* A drag down on the sheet's grabber closes it. */
  /*
   * The sheet slides itself, up on opening and back down on closing,
   * and the blurred, dimmed screen behind fades with it rather than
   * sliding away attached to the sheet (2026-12-22, the founder: "it
   * like rolls down the opacity screen in one go ... it is like
   * attached to it"). App.tsx gives the route no animation of its own.
   */
  const { height: windowHeight } = useWindowDimensions();
  const slide = useRef(new Animated.Value(inSheet ? windowHeight : 0)).current;
  useEffect(() => {
    if (!inSheet) return;
    Animated.spring(slide, {
      toValue: 0,
      damping: 24,
      stiffness: 220,
      mass: 0.9,
      useNativeDriver: true,
    }).start();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const leaving = useRef(false);
  const closeSheet = () => {
    if (leaving.current) return;
    leaving.current = true;
    Keyboard.dismiss();
    Animated.timing(slide, {
      toValue: windowHeight,
      duration: 240,
      easing: Easing.in(Easing.cubic),
      useNativeDriver: true,
    }).start(() => navigation.goBack());
  };
  const closeRef = useRef(closeSheet);
  closeRef.current = closeSheet;
  const grabber = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) => g.dy > 6 && Math.abs(g.dy) > Math.abs(g.dx),
      onPanResponderRelease: (_, g) => {
        if (g.dy > 60 || g.vy > 0.6) closeRef.current();
      },
    }),
  ).current;

  /* Send a Flare, v2: every build's composer since 2026-12-22 (the
     founder: "make new composer the default ... across all builds").
     A development build can still show the original from Settings ->
     Experiments -> "Original Flare composer" (src/lab-flags.ts). */
  const v2 = !useLabFlag("originalComposer");
  const v2Ref = useRef(v2);
  v2Ref.current = v2;
  const [draft, setDraft] = useState<Draft>(EMPTY);
  /* The draft as it now is, for a post that has been in the air a while. */
  const draftNow = useRef(draft);
  draftNow.current = draft;
  const [previewing, setPreviewing] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  /* For the flame on a card already on your Flares (my-flares.ts). */
  useMyFlares();
  /* The card row is being rearranged: the page holds still (card-tray.tsx). */
  const [rearranging, setRearranging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [posted, setPosted] = useState<{
    postId: string | null;
    /** "Posted 18 of 20 · 2 were already up", or null when all went up. */
    summary: string | null;
  } | null>(null);

  /*
   * "I'm open to trades" lives at the composer's foot now, not beside
   * Post a Flare on the room's bar: the founder wanted one button
   * there. The room hands over what it last read, this holds the tap
   * until the room's next poll reads the truth back.
   */
  const [open, setOpen] = useState(openToTrades);

  /* Who is posting: their face for the preview, their id for the draft. */
  const [me, setMe] = useState<Me | null>(null);
  const [draftKey, setDraftKey] = useState<string | null>(null);
  /* Whether the real answer has landed, so the paint never lands on it. */
  const meFresh = useRef(false);
  useEffect(() => {
    let live = true;
    getMe()
      .then((result) => {
        if (!live) return;
        meFresh.current = true;
        setMe(result);
        setDraftKey(result.player.id);
        void writeCache("composerMe", result.player.id, result);
      })
      .catch(() => {
        /* A painted account stays the key: the network blinking is not
           the same as being signed out. */
        if (live) setDraftKey((current) => current ?? "guest");
      });
    /*
     * The paint: last open's face and key, so the preview, the hunt
     * chooser and the saved draft are there at once instead of after
     * a round trip. Account-scoped like everything in cache.ts, and
     * only with a session, so a signed-out phone paints nothing.
     */
    void (async () => {
      if (!(await storedAccessToken())) return;
      const id = await cachedPlayerId();
      if (!id || !live) return;
      const cached = await readCache<Me>("composerMe", id);
      if (!cached || !live || meFresh.current || cached.player?.id !== id) return;
      setMe((current) => current ?? cached);
      setDraftKey((current) => current ?? id);
    })();
    return () => {
      live = false;
    };
  }, []);

  /*
   * THE DRAFT, read once the key is known and written on every change
   * after that. `restored` gates the writes so a blank first render
   * cannot overwrite what was saved before it is read.
   */
  const [restored, setRestored] = useState(false);
  useEffect(() => {
    if (!draftKey) return;
    let live = true;
    void readCache<Draft>("composer", draftKey).then((saved) => {
      if (!live) return;
      if (saved && saved.v === 1 && Array.isArray(saved.items)) {
        /* What was typed since mount wins over what was saved before
           it, and so does a card handed in by a card page: the saved
           lines stay, the handed card goes first. A hunt is never
           restored: it comes only from the "+" this was opened from
           (AddingToHunt), so a post cannot slip into one chosen on an
           earlier visit. */
        setDraft((current) => {
          const card = handed.current;
          const handedLine = card
            ? current.items.find(
                (item) =>
                  keyOf(item) ===
                  lineKey({ cardId: card.cardId, printingId: card.printingId ?? null }),
              )
            : undefined;
          const onlyHanded = handedLine !== undefined && current.items.length === 1;
          if (current.items.length > 0 && !onlyHanded) return current;
          const base: Draft = {
            ...saved,
            hunt: current.hunt,
            /* Always a want now: offering lives in trade binders. The
               composer experiment brings Offering back, so there a
               saved Offering stays one (lab/composer-v2.tsx). */
            intent: v2Ref.current && saved.intent === "showcase" ? "showcase" : "want",
          };
          return card ? withCardFirst(base, card, handedLine) : base;
        });
      }
      setRestored(true);
    });
    return () => {
      live = false;
    };
  }, [draftKey]);

  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /* What is waiting on the timer, so closing writes it, not drops it. */
  const unsaved = useRef<{ key: string; draft: Draft } | null>(null);
  const saveNow = useCallback(() => {
    if (saveTimer.current) clearTimeout(saveTimer.current);
    const held = unsaved.current;
    unsaved.current = null;
    if (!held) return;
    void writeCache("composer", held.key, held.draft);
    /* The cart's count is the draft's (flare-cart.ts). */
    cartSaved(held.draft.items);
  }, []);
  useEffect(() => {
    if (!restored || !draftKey) return;
    unsaved.current = { key: draftKey, draft };
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(saveNow, 400);
  }, [draft, restored, draftKey, saveNow]);
  /* Closed inside the wait: the last change is written on the way out.
     It used to be cancelled, so the card or word just added was gone. */
  useEffect(() => saveNow, [saveNow]);

  /*
   * "Add cards" is the Search screen, the same one as the tab: the art
   * first, and each card's own + (tap again for another copy). The
   * founder (2026-11-27), of the old stacked list: "should we make them
   * the same?" The draft is written first so the + adds to what is on
   * screen, and what it adds comes back here as it lands.
   */
  const addCards = async () => {
    if (draftKey) {
      if (saveTimer.current) clearTimeout(saveTimer.current);
      unsaved.current = null;
      await writeCache("composer", draftKey, draft);
      cartSaved(draft.items);
    }
    navigation.dispatch(StackActions.push("AddCards"));
  };
  useEffect(
    () =>
      onCartWritten((items) => {
        setDraft((current) => ({ ...current, items }));
        setPosted(null);
        setPreviewing(false);
      }),
    [],
  );

  /* A hunt's "+" arrives with its id: a want, into that hunt. */
  useEffect(() => {
    /* With Hunts hidden (hunts-enabled.ts) the "+" posts a plain Flare. */
    if (!HUNTS_ENABLED || !initialHuntId) return;
    setDraft((current) => ({
      ...current,
      intent: "want",
      hunt: { kind: "existing", id: initialHuntId },
    }));
    setPosted(null);
    setPreviewing(false);
  }, [initialHuntId, huntSignal]);

  /*
   * "Post a Flare for it" on a card page arrives with the card: the
   * first line of the draft, on the compose step. The line goes in at
   * once with no printings, then the card search fills them in so the
   * printing picker still has something to offer; a search that fails
   * leaves it as any printing, which is a perfectly good Flare.
   */
  const handed = useRef<HandedCard | null>(null);
  useEffect(() => {
    if (!initialCard) return;
    handed.current = initialCard;
    setDraft((current) => withCardFirst(current, initialCard));
    setPosted(null);
    setPreviewing(false);
    setEditing(null);

    let live = true;
    searchCards(initialCard.name)
      .then(({ cards }) => {
        const hit = cards.find((card) => card.id === initialCard.cardId);
        if (!live || !hit) return;
        setDraft((current) => ({
          ...current,
          items: current.items.map((item) =>
            item.cardId === hit.id && item.printings.length === 0
              ? { ...item, printings: hit.printings }
              : item,
          ),
        }));
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [initialCard]);

  /* A re-tap on the tab while here: back to the top of the flow. */
  useEffect(() => {
    if (!resetSignal) return;
    setPreviewing(false);
    setEditing(null);
  }, [resetSignal]);

  /* Their hunts, for the name on "Adding to". A guest has none. */
  const [hunts, setHunts] = useState<Hunt[]>([]);
  const huntsFresh = useRef(false);
  const loadHunts = () =>
    getHunts()
      .then(async (result) => {
        huntsFresh.current = true;
        setHunts(result.hunts);
        const id = await cachedPlayerId();
        if (id) void writeCache("composerHunts", id, result);
      })
      .catch(() => {});
  useEffect(() => {
    void loadHunts();
    /* Last open's hunts, painted until the real ones land. */
    let live = true;
    void (async () => {
      if (!(await storedAccessToken())) return;
      const id = await cachedPlayerId();
      if (!id || !live) return;
      const cached = await readCache<{ hunts: Hunt[]; limit: number | null }>(
        "composerHunts",
        id,
      );
      if (!cached || !live || huntsFresh.current || !Array.isArray(cached.hunts))
        return;
      setHunts(cached.hunts);
    })();
    return () => {
      live = false;
    };
  }, []);

  /* Where the poster is, when already granted. Never asked for here. */
  const [at, setAt] = useState<Coords | null>(null);
  useEffect(() => {
    let live = true;
    void (async () => {
      if (!(await haveLocationPermission())) return;
      const outcome = await requestCoords();
      if (live && outcome.status === "granted") setAt(outcome.coords);
    })();
    return () => {
      live = false;
    };
  }, []);

  const patch = (change: Partial<Draft>) =>
    setDraft((current) => ({ ...current, ...change }));
  const setItems = (items: DraftItem[]) => patch({ items });

  const chosenHunt = draft.hunt;
  const huntName =
    chosenHunt?.kind === "existing"
      ? (hunts.find((hunt) => hunt.id === chosenHunt.id)?.name ?? null)
      : null;

  /*
   * ONE POST AT A TIME. There are two Post buttons now, the compose
   * step's and the preview's, and each AsyncButton only knows about its
   * own tap. The ref is what stops a tap on one, then Preview, then a
   * tap on the other from sending the same Flare twice; the state is
   * what holds Preview off while the post is in the air.
   */
  const postRunning = useRef(false);
  const [posting, setPosting] = useState(false);

  /* Resolves true when the Flare went up (the v2 Send button's success
     state); false for every way it did not. */
  const post = async (): Promise<boolean> => {
    if (postRunning.current || draft.items.length === 0) return false;
    postRunning.current = true;
    setPosting(true);
    setError(null);
    try {
      /* The decided target, never a painted one. */
      const where = resolveTarget ? await resolveTarget() : target;
      if (!where) {
        setError("Could not post the Flare. Try again.");
        return false;
      }
      /* Demo mode posts on the phone (demo-server.ts): it needs the
         cards' names and art, which it may never have read. */
      if (demoOn()) {
        demoRememberCards(
          draft.items.map((item) => ({
            cardId: item.cardId,
            printingId: item.printingId,
            name: item.name,
            cardNumber: item.cardNumber,
            imageUrl: artFor(item),
            printingLabel:
              item.printings.find((printing) => printing.id === item.printingId)?.label ?? null,
          })),
        );
      }
      const result = await publishFlare({
        code: where.kind === "room" ? where.code : undefined,
        intent: draft.intent,
        caption: draft.caption.trim() || null,
        items: draft.items.map((item) => ({
          cardId: item.cardId,
          printingId: item.printingId,
          quantity: item.quantity,
          cardNote: item.cardNote?.trim() || null,
        })),
        hunt: draft.hunt?.kind === "existing" ? { id: draft.hunt.id } : null,
        /* Trade, Cash or Either, from the chips (2026-12-01). The founder
           had taken the choice out to free space ("people can type that on
           their own"); it came back as three small chips. */
        /* Send a Flare asks no terms (2026-12-22): the plain Trade it
           always defaulted to, whatever an older draft had saved. */
        acceptsTrade: v2 ? true : draft.acceptsTrade,
        acceptsCash: v2 ? false : draft.acceptsCash,
        latitude: at?.latitude,
        longitude: at?.longitude,
      });
      if (!result.ok) {
        setError(
          result.error === "at-cap" || result.atCap
            ? "You have too many Flares up. Take one down first."
            : (result.message ?? "Could not post the Flare. Try again."),
        );
        return false;
      }
      /* The Feed starts catching up now, not when it is next looked at. */
      markFeedStale();
      /* Only the cards that went up are drawn as posted. An older server
         that does not name them posted all or nothing. */
      const wentUp = result.postedCardIds ? new Set(result.postedCardIds) : null;
      const postedItems = wentUp
        ? draft.items.filter((item) => wentUp.has(item.cardId))
        : draft.items;
      /* Every card went up (or an older server, which posts all or
         nothing): the screen around may leave for the Feed at once. */
      const complete =
        result.total === undefined ||
        result.posted === undefined ||
        result.posted === result.total;
      const left = onPosted?.(
        postedItems.map((item) => ({
          id: `just-posted:${keyOf(item)}`,
          cardId: item.cardId,
          direction: draft.intent === "want" ? "want" : "offering",
          cardName: item.name,
          cardNumber: item.cardNumber,
          printingId: item.printingId,
          printingLabel:
            item.printings.find((printing) => printing.id === item.printingId)?.label ??
            null,
          quantity: item.quantity,
          note: null,
          deckLabel: null,
          imageUrl: item.imageUrl,
          postedAt: null,
          postedBoards: [],
        })),
        complete,
        /* "2 of 3 went up": said on the Feed, where the post lands. */
        !complete && result.total !== undefined && result.posted !== undefined
          ? postSummary({
              total: result.total,
              posted: result.posted,
              alreadyUp: result.alreadyUp,
              failed: result.failed,
              atCap: result.atCap,
            })
          : null,
      );
      void loadHunts();
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
        () => {},
      );
      /* Gone to the Feed: no "Posted" panel behind it. The founder
         (2026-11-25): "when you post a flare, it should immediately
         automatically take you to the main feed with your flare there". */
      if (!left) setPosted({
        postId: result.postId ?? null,
        summary:
          result.total !== undefined && result.posted !== undefined
            ? postSummary({
                total: result.total,
                posted: result.posted,
                alreadyUp: result.alreadyUp,
                failed: result.failed,
                atCap: result.atCap,
              })
            : null,
      });
      /*
       * What did not go up stays (post-leftovers.ts), with the post's
       * words and hunt, ready to send again: "Posted 7 of 10" used to
       * empty the other three out with the rest. A card added while the
       * post was in the air stays too.
       */
      const kept = new Set(
        leftovers(draft.items, result, (item) =>
          artFlared(item.cardId, [item.printingId]),
        ).map(keyOf),
      );
      const sent = new Set(draft.items.map(keyOf));
      const items = draftNow.current.items.filter(
        (item) => !sent.has(keyOf(item)) || kept.has(keyOf(item)),
      );
      const next: Draft =
        kept.size > 0 ? { ...draftNow.current, items } : { ...EMPTY, items };
      setDraft(next);
      setPreviewing(false);
      setEditing(null);
      unsaved.current = null;
      if (draftKey) void writeCache("composer", draftKey, next);
      cartSaved(next.items);
      return true;
    } catch (caught) {
      const code = caught instanceof ApiError ? caught.code : "";
      setError(
        code === "at-cap"
          ? target.kind === "room"
            ? "You have as many Flares up in this room as it allows. Take one down first."
            : "You have too many Flares up. Take one down first."
          : code === "already-posted"
            ? "One of these cards is already up."
            : code === "hunt-name"
              ? "Name your hunt."
              : code === "objectionable"
                ? "That has words cardflare doesn't allow. Please change it."
              : code === "not-migrated"
                ? "Posting isn't switched on yet. The server needs its latest update."
                : `Could not post the Flare. ${friendlyError(caught)}`,
      );
      return false;
    } finally {
      postRunning.current = false;
      setPosting(false);
    }
  };

  const body = (
    <ScrollView
      /* In the fitted sheet: exactly its contents' height, so the sheet
         sizes to it. Stacked over a card's sheet it otherwise took a
         shorter frame than the sheet and the foot was cut off. */
      style={inSheet ? { backgroundColor: "transparent", flexGrow: 0 } : undefined}
      scrollEnabled={!rearranging}
      contentContainerStyle={{
        paddingHorizontal: gutter,
        /* v2: the room line already sits under the title; no extra air. */
        paddingTop: v2 && inSheet ? spacing(1) : spacing(4),
        gap: spacing(3),
        /* As a sheet (Compose) there is no tab bar under it, only the
           home indicator; as the tab, clear of the floating bar. */
        paddingBottom: spacing(4) + (inSheet ? insets.bottom : tabInset),
      }}
      keyboardShouldPersistTaps="handled"
      /* A touch anywhere, or a scroll, closes a Delete left showing on
         the Flares list (swipe-delete.tsx). */
      onTouchStart={(event) =>
        dismissSwipe(event.nativeEvent.pageX, event.nativeEvent.pageY)
      }
      onScrollBeginDrag={() => dismissSwipe()}
    >
      {/* The sheet's frosted glass, behind its contents (frosted.tsx).
          Inside the scroll, not around it: the fitted sheet measures the
          scroll view itself. Absolute, so it takes no place in the gap. */}
      {/* Run on past the contents, so the sheet's last strip under
          Preview is glass too. */}
      {posted ? (
        <Card>
          <View style={{ flexDirection: "row", alignItems: "center", gap: spacing(2) }}>
            <Ionicons name="checkmark-circle" size={20} color={colors.accent} />
            <Title>Posted</Title>
          </View>
          <Body>
            {target.kind === "room"
              ? "It is up on the board. Your friends see it in the Feed too."
              : LOCAL_ENABLED
                ? "People near you see it, and so do your friends."
                : "Your friends see it in the Feed."}
          </Body>
          {posted.summary ? <Muted>{posted.summary}</Muted> : null}
          {/* No "See it in the Feed": a post goes to the Feed on its own
              (hub.tsx). The founder: "there is ZERO reason to have a 'see
              it in the feed' button". */}
          <Button
            label="Post another Flare"
            variant="secondary"
            onPress={() => setPosted(null)}
          />
        </Card>
      ) : (
        /* In the sheet the card's own box goes: its contents stand on
           the sheet's frosted glass (frosted.tsx). As the tab, a card. */
        <Card style={inSheet ? sheetCard : undefined}>
          {/*
           * No title, no "To friends", no steps and no "Cards in this
           * flare · 5 cards": the founder (2026-11-25), "this screen also
           * has too much text ... all of this information is conveyed
           * contextually". The bar above already says Post a Flare. Only
           * a room is named, since a Flare there goes on its board.
           */}
          {target.kind === "room" && !(v2 && inSheet) ? (
            v2 ? (
              <RoomLine code={target.code} />
            ) : (
            <View style={{ flexDirection: "row", alignItems: "center", gap: spacing(1.5) }}>
              <Ionicons name="storefront-outline" size={14} color={colors.textSecondary} />
              <Muted>{`In room ${target.code}`}</Muted>
            </View>
            )
          ) : null}

          {previewing ? (
            <FlareComposerPreview
              draft={draft}
              me={me}
              huntName={huntName}
              onBack={() => setPreviewing(false)}
              onPost={post}
              posting={posting}
              error={error}
            />
          ) : (
            <>
              {/* No hunt picker: a hunt is built from its own screen,
                  whose "+" opens this with the hunt set (AddingToHunt
                  says why). */}
              {HUNTS_ENABLED && draft.hunt?.kind === "existing" ? (
                <AddingToHunt name={huntName} onLeave={() => patch({ hunt: null })} />
              ) : null}

              {v2 ? (
                <IntentSwitch value={draft.intent} onChange={(intent) => patch({ intent })} />
              ) : null}

              {v2 && draft.items.length === 0 ? (
                <AddCardsArea intent={draft.intent} onPress={() => void addCards()} />
              ) : (
              <CardTray
                items={draft.items.map((item) => ({
                  key: keyOf(item),
                  name: item.name,
                  imageUrl: artFor(item),
                  quantity: item.quantity,
                  /* Already out: the same card, and the same art or any. */
                  flared: item.printingId
                    ? artFlared(item.cardId, [item.printingId])
                    : cardFlared(item.cardId),
                }))}
                editing={editing}
                onEdit={(key) => setEditing(editing === key ? null : key)}
                onAdd={() => void addCards()}
                /* Drag replaced "Move left"/"Move right"; the arithmetic
                   is the same splice those buttons did. */
                onReorder={(from, to) => {
                  const next = [...draft.items];
                  const [moved] = next.splice(from, 1);
                  if (moved) next.splice(to, 0, moved);
                  setItems(next);
                }}
                /* Pulled out of the row: gone. It replaced the editor's
                   Remove button (card-tray.tsx). */
                onRearrange={setRearranging}
                onRemove={(index) => {
                  const gone = draft.items[index];
                  setItems(draft.items.filter((_, at) => at !== index));
                  if (gone && editing === keyOf(gone)) setEditing(null);
                }}
              />
              )}

              {editing && draft.items.some((item) => keyOf(item) === editing) ? (
                <CardOverlay onClose={() => setEditing(null)}>
                  {/* Swipe between the cards in this flare without
                      closing: the founder, "you should be able to swipe
                      between the cards so you don't have to tap out to go
                      to next card." Remounted when the order changes, so
                      it always opens on the card being edited. */}
                  <CardPager
                    key={draft.items.map(keyOf).join("|")}
                    count={draft.items.length}
                    index={draft.items.findIndex((item) => keyOf(item) === editing)}
                    onIndex={(index) => setEditing(keyOf(draft.items[index]))}
                    renderPage={(index) => <CardFace item={draft.items[index]} />}
                  />
                  {/* Still while the card slides: the founder (2026-11-27),
                      "id like some static elements, and only the card
                      moves ... with the quantity updating." The copies
                      and Done follow whichever card is showing. */}
                  <EditorControls
                    onDone={() => setEditing(null)}
                    item={draft.items.find((item) => keyOf(item) === editing) ?? null}
                    intent={draft.intent}
                    onChange={(next) => {
                      const key = editing;
                      /* A printing change re-keys the line; landing on
                         a line already there folds the two into one. */
                      const target = keyOf(next);
                      const twin = draft.items.find(
                        (entry) =>
                          keyOf(entry) === target && keyOf(entry) !== key,
                      );
                      if (twin) {
                        setItems(
                          draft.items
                            .filter((entry) => keyOf(entry) !== key)
                            .map((entry) =>
                              keyOf(entry) === target
                                ? {
                                    ...entry,
                                    quantity: Math.min(
                                      99,
                                      entry.quantity + next.quantity,
                                    ),
                                    /* Folding keeps a note: the twin's,
                                       or this one's. */
                                    cardNote: entry.cardNote || next.cardNote,
                                  }
                                : entry,
                            ),
                        );
                      } else {
                        setItems(
                          draft.items.map((entry) =>
                            keyOf(entry) === key ? next : entry,
                          ),
                        );
                      }
                      setEditing(target);
                    }}
                  />
                </CardOverlay>
              ) : null}

              {/* Who answers this, by face (2026-12-01): the payoff of
                  posting, before it is posted. */}
              {v2 ? (
                <MatchBanner
                  cardIds={draft.items.map((item) => item.cardId)}
                  intent={draft.intent}
                />
              ) : draft.items.length > 0 ? (
                <WhoHasIt
                  cardIds={draft.items.map((item) => item.cardId)}
                  firstName={draft.items[0]?.name ?? ""}
                  intent={draft.intent}
                />
              ) : null}

              {/* Trade, Cash or Either, one tap (2026-12-01), the caption
                  for anything more. */}
              {/* v2: the terms and the note live in the details sheet,
                  behind the line under Send (round three). */}
              {v2 ? null : (
              <TermsChips
                trade={draft.acceptsTrade}
                cash={draft.acceptsCash}
                onChange={(trade, cash) => patch({ acceptsTrade: trade, acceptsCash: cash })}
              />
              )}

              {v2 ? null : (
              <Input
                value={draft.caption}
                onChangeText={(caption) => patch({ caption })}
                placeholder="Caption (optional)"
                maxLength={CAPTION_MAX}
                multiline
                style={{ minHeight: 64, textAlignVertical: "top" }}
              />
              )}

              {/* Nearby matching rides with Local: off the screen entirely
                  while Local is off, the same rule the website's form
                  follows. See src/local-enabled.ts. */}
              {LOCAL_ENABLED && draftKey && draftKey !== "guest" ? <NearbyRow /> : null}

              <ErrorLine message={error} />
              {/* Post, the one thing this screen is for. No Preview
                  (2026-12-01): "nobody needs to preview their flare". */}
              {v2 ? (
                <>
                  {/* The note, typed in place (2026-12-22): the comments
                      field's look, see-through on the sheet with a grey
                      outline, growing as it is written, and the same up
                      arrow beside it to send. */}
                  <View style={{ flexDirection: "row", alignItems: "flex-end", gap: spacing(2) }}>
                    <View style={{ flex: 1 }}>
                      <Input
                        value={draft.caption}
                        onChangeText={(caption) => patch({ caption })}
                        placeholder="Add a note"
                        maxLength={CAPTION_MAX}
                        multiline
                        style={{
                          backgroundColor: "transparent",
                          borderColor: colors.borderStrong,
                          maxHeight: 120,
                          textAlignVertical: "top",
                        }}
                      />
                    </View>
                    <SendButton disabled={draft.items.length === 0 || posting} onPress={post} />
                  </View>
                </>
              ) : (
              <AsyncButton
                label="Post flare"
                pendingLabel="Posting…"
                disabled={draft.items.length === 0 || posting}
                onPress={post}
              />
              )}

            </>
          )}
        </Card>
      )}

      {/* Being open to trades is a fact about the person, not the
          post, so it sits under the composer rather than inside it,
          and stays once the Flare has gone up. */}
      {target.kind === "room" && !v2 ? (
        <AsyncButton
          label={open ? "Open to trades ✓" : "I'm open to trades"}
          pendingLabel={open ? "Closing…" : "Opening…"}
          variant="secondary"
          onPress={async () => {
            await setOpenToTrades(target.code, !open);
            setOpen(!open);
          }}
        />
      ) : null}

      {footer}

    </ScrollView>
  );

  if (!inSheet) return body;

  /*
   * The sheet, anchored to the bottom edge (2026-12-01): "it's cut off at
   * bottom, should just be a slide up from bottom". It slides up from the
   * screen's foot (App.tsx), its glass runs to the edge, and a tap above
   * it or a drag down on the grabber closes it.
   */
  return (
    /* v2: the sheet rides up with the keyboard, so a note being typed
       never covers Send. Without a behavior it is a plain View. */
    <KeyboardAvoidingView
      behavior={v2 && Platform.OS === "ios" ? "padding" : undefined}
      style={{ flex: 1, justifyContent: "flex-end" }}
    >
      {/* v2: the screen behind blurred and dimmed (float-backdrop.tsx),
          so the Feed and its store banner fall back and the sheet reads
          as the one thing on screen. */}
      <Animated.View
        style={[
          StyleSheet.absoluteFill,
          {
            opacity: slide.interpolate({
              inputRange: [0, windowHeight * 0.6],
              outputRange: [1, 0],
              extrapolate: "clamp",
            }),
          },
        ]}
      >
        {v2 ? <FloatBackdrop /> : null}
        <Pressable
          style={[
            StyleSheet.absoluteFill,
            { backgroundColor: v2 ? "rgba(0,0,0,0.25)" : "rgba(0,0,0,0.35)" },
          ]}
          onPress={closeSheet}
          accessibilityRole="button"
          accessibilityLabel="Close"
        />
      </Animated.View>
      <Animated.View
        style={{
          maxHeight: "92%",
          borderTopLeftRadius: 22,
          borderTopRightRadius: 22,
          overflow: "hidden",
          transform: [{ translateY: slide }],
        }}
      >
        <Frosted />
        <View
          {...grabber.panHandlers}
          style={{ alignItems: "center", paddingTop: spacing(2), gap: spacing(2) }}
        >
          <View
            style={{ width: 40, height: 5, borderRadius: 3, backgroundColor: colors.textMuted }}
          />
          {/* v2: no title and no store line (2026-12-22, the founder:
              "i dont think the 'send a flare' text is needed and also the
              'dragons lair' store icon"): the cards, the switch and the
              arrow say what this is, and a Flare goes to the room you are
              in by itself. */}
          {v2 ? null : (
            <Text style={{ color: colors.textPrimary, fontSize: 17, fontWeight: "700" }}>
              Post a Flare
            </Text>
          )}
          {v2 ? null : (
            <View style={{ alignSelf: "stretch", height: 1, backgroundColor: colors.border }} />
          )}
        </View>
        {body}
      </Animated.View>
    </KeyboardAvoidingView>
  );
}

/** Looking for | Offering, one answer for the whole post. */
/** The art for a tray tile: the chosen printing's, else the lead's. */
function artFor(item: DraftItem): string | null {
  if (item.printingId) {
    const chosen = item.printings.find((printing) => printing.id === item.printingId);
    if (chosen?.imageUrl) return chosen.imageUrl;
  }
  return item.imageUrl;
}

/**
 * One tray card, opened, kept to what a line needs: the founder, "it is
 * ALL over the place ... so much info", then "just the swipe is needed
 * on this screen". The art, large, with its name and art under it, and
 * how many copies; Done. Swipe to the next card. Each art is its own
 * card already (it came in as the art it was flared from), so there is
 * nothing to pick here. Order and removing live in the row: drag a card
 * to the front to make it the cover, onto the bin to remove it.
 */
/** The card being edited: its art, name, number and art name. It is
    what slides in the pager; the controls stay still below it. */
/** The card in the overlay's carousel, and the air between two. */
const CAROUSEL_CARD = 200;
const CAROUSEL_GAP = 12;

/* The card alone: its name, number and art are printed on it. The
   founder (2026-11-29): "the text of the card is already ON the card." */
function CardFace({ item }: { item: DraftItem }) {
  return (
    <CardImage
      imageUrl={artFor(item)}
      width={CAROUSEL_CARD}
      name={item.name}
      cardNumber={item.cardNumber}
    />
  );
}

/** The copies and Done, for the card on show: still while cards slide. */
function EditorControls({
  item,
  intent,
  onChange,
  onDone,
}: {
  item: DraftItem | null;
  intent: "want" | "showcase";
  onChange: (next: DraftItem) => void;
  onDone: () => void;
}) {
  if (!item) return null;
  return (
    <View style={{ gap: spacing(4), paddingHorizontal: spacing(4), paddingBottom: spacing(4) }}>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: spacing(2),
        }}
      >
        <Text style={{ color: colors.textPrimary, fontSize: 15, fontWeight: "600" }}>
          {intent === "want" ? "Copies" : "Copies available"}
        </Text>
        <Stepper
          value={item.quantity}
          min={1}
          max={99}
          onChange={(quantity) => onChange({ ...item, quantity })}
          label={intent === "want" ? "copies needed" : "copies available"}
        />
      </View>

      <Button label="Done" onPress={onDone} />
    </View>
  );
}

/**
 * A printing's art in a word or two, the card sheet's names: "Alt Art",
 * "Foil", "Third Anniversary". The search's label is the whole line
 * ("OP12 · Super Rare · Alt Art · Super Rare · altArt"); its last piece
 * is the art's own name when it has one.
 */
export function artName(label: string | null): string {
  /* Already a name ("Alt Art", from a card sheet's carousel). */
  if (label && !label.includes("·") && /^[A-Z]/.test(label)) return label;
  const last = (label ?? "").split("·").pop()?.trim() ?? "";
  if (!/^[a-z][A-Za-z0-9]*$/.test(last)) return "Standard";
  return last.replace(/([a-z])([A-Z0-9])/g, "$1 $2").replace(/^./, (first) => first.toUpperCase());
}


/**
 * The cards in this flare, side by side in the overlay: a carousel, the
 * one being edited in the middle and its neighbours showing at the
 * edges, so it reads as something to swipe. The founder (2026-11-29):
 * "its not super obvious that you can swipe between these cards. make
 * the cards closer together so you know to swipe." No dots under them:
 * the neighbours already say there is more ("not necessary at all"). The website's sheet shows its neighbours the same way.
 */
function CardPager({
  count,
  index,
  onIndex,
  renderPage,
}: {
  count: number;
  index: number;
  onIndex: (index: number) => void;
  renderPage: (index: number) => ReactNode;
}) {
  const { width } = useWindowDimensions();
  /* The overlay's panel: the window less its margins and its border. */
  const panel = width - spacing(4) * 2 - 2;
  /* One card's slot: the 160 card and a little air, so the next card
     starts just past this one's edge. Centred, it leaves room either
     side for the neighbours to show. */
  const slot = CAROUSEL_CARD + CAROUSEL_GAP;
  const side = Math.max(0, (panel - slot) / 2);
  const [at, setAt] = useState(index);
  const rail = useRef<ScrollView>(null);
  /* Only a swipe the player made moves the card; the jump to the
     opening card below is not one, and must not report page 0. */
  const dragged = useRef(false);
  return (
    <View>
      <ScrollView
        ref={rail}
        horizontal
        snapToInterval={slot}
        decelerationRate="fast"
        disableIntervalMomentum
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingHorizontal: side }}
        /* Open on the card that was tapped, once there is a width to
           scroll by: contentOffset alone is dropped before layout. */
        onLayout={() => rail.current?.scrollTo({ x: index * slot, animated: false })}
        onScrollBeginDrag={() => {
          dragged.current = true;
        }}
        onMomentumScrollEnd={(event) => {
          if (!dragged.current) return;
          dragged.current = false;
          const next = Math.round(event.nativeEvent.contentOffset.x / slot);
          if (next < 0 || next >= count || next === at) return;
          setAt(next);
          onIndex(next);
        }}
      >
        {Array.from({ length: count }, (_, page_) => (
          <Pressable
            key={page_}
            /* A tap on a neighbour brings it to the middle. */
            disabled={page_ === at}
            onPress={() => {
              rail.current?.scrollTo({ x: page_ * slot, animated: true });
              setAt(page_);
              onIndex(page_);
            }}
            accessibilityLabel={page_ === at ? undefined : `Card ${page_ + 1}`}
            style={{
              width: slot,
              paddingVertical: spacing(4),
              paddingHorizontal: CAROUSEL_GAP / 2,
              opacity: page_ === at ? 1 : 0.45,
            }}
          >
            {/* A neighbour's picture would open its own zoom; the tap
                belongs to the carousel, which brings it to the middle. */}
            <View pointerEvents={page_ === at ? "auto" : "none"}>
              {renderPage(page_)}
            </View>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

/**
 * A card being edited, lifted out of the form: the page fades and blurs
 * behind it, and the card's own choices - printing, copies, its note,
 * cover, remove - are all here and nowhere else. The founder: "if you
 * click on the card itself, it like fades into an overlay and blurs the
 * background behind it ... in there is where you'll change quantity,
 * printing, etc. because currently, having a text box, then another
 * text box right below is quite confusing." The editor used to open
 * inline above the caption. The website's composer does the same in
 * its sheet.
 */
function CardOverlay({
  onClose,
  children,
}: {
  onClose: () => void;
  children: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  /* On the blur, no box: the card view's look (float-backdrop.tsx). The
     founder (2026-11-27): "we delete all the black box views." */
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <FloatBackdrop />
      <View style={{ position: "absolute", top: insets.top + spacing(2), right: spacing(4), zIndex: 1 }}>
        <FloatClose onPress={onClose} />
      </View>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <Pressable
          onPress={onClose}
          style={{ flex: 1, justifyContent: "center", padding: spacing(4) }}
        >
          <Pressable onPress={() => {}} style={{ maxHeight: "90%" }}>
            <ScrollView keyboardShouldPersistTaps="handled">{children}</ScrollView>
          </Pressable>
        </Pressable>
      </KeyboardAvoidingView>
    </Modal>
  );
}

/** "Nearby matching · On · Change": the settings, folded until asked. */
function NearbyRow() {
  const [settings, setSettings] = useState<NearbySettings | null | undefined>(
    undefined,
  );
  const [open, setOpen] = useState(false);
  const load = () =>
    getNearbySettings()
      .then(setSettings)
      .catch(() => setSettings(null));
  useEffect(() => {
    void load();
  }, []);
  /* Folding the row back re-reads, so the word after the dot is true. */
  useEffect(() => {
    if (!open) void load();
  }, [open]);

  if (settings === null) return null;

  return (
    <View style={{ gap: spacing(2) }}>
      <Tap
        onPress={() => setOpen((value) => !value)}
        accessibilityLabel="Nearby matching settings"
        style={{ flexDirection: "row", alignItems: "center", gap: spacing(2) }}
      >
        <Ionicons name="flame" size={16} color={colors.accent} />
        <Text style={{ color: colors.textPrimary, fontWeight: "600", flex: 1 }}>
          {`Nearby matching${settings ? ` · ${settings.enabled ? "On" : "Off"}` : ""}`}
        </Text>
        <Text style={{ color: colors.accent, fontSize: 13, fontWeight: "700" }}>
          {open ? "Done" : "Change"}
        </Text>
      </Tap>
      {open ? <NearbyCard /> : null}
    </View>
  );
}

/**
 * The post, before it is posted: the Feed's own component with the
 * draft poured into it. Handlers are no-ops; nothing here reaches a
 * server until "Post flare".
 */
export function FlareComposerPreview({
  draft,
  me,
  huntName,
  onBack,
  onPost,
  posting,
  error,
}: {
  draft: Draft;
  me: Me | null;
  huntName: string | null;
  onBack: () => void;
  onPost: () => Promise<unknown>;
  /** The post is in the air, whichever Post button sent it. */
  posting: boolean;
  error: string | null;
}) {
  const copies = draft.items.reduce((sum, item) => sum + item.quantity, 0);
  const item: Extract<FeedEntry, { kind: "hunt" }> = {
    kind: "hunt",
    postId: "preview",
    likes: 0,
    comments: 0,
    liked: false,
    code: "",
    storeName: "",
    eventName: "",
    playerId: me?.player.id ?? "you",
    displayName: me?.player.displayName ?? "You",
    avatarUrl: me?.player.avatarUrl ?? null,
    frame: null,
    ring: null,
    direction: draft.intent,
    deckLabel: huntName,
    postedAt: new Date().toISOString(),
    acceptsTrade: draft.acceptsTrade,
    acceptsCash: draft.acceptsCash,
    note: draft.caption.trim() || null,
    offers: 0,
    hunt:
      draft.intent === "want" && huntName
        ? {
            id: draft.hunt?.id ?? "preview",
            name: huntName,
          }
        : null,
    remainingCopies: copies,
    completed: false,
    cards: draft.items.map((entry) => ({
      cardId: entry.cardId,
      cardName: entry.name,
      cardNumber: entry.cardNumber,
      imageUrl: artFor(entry),
      match: null,
      state: "open",
      youOffered: false,
      printingId: entry.printingId,
      printingLabel: entry.printingId
        ? (entry.printings.find((printing) => printing.id === entry.printingId)
            ?.label ?? null)
        : null,
      quantity: entry.quantity,
      remaining: entry.quantity,
      cardNote: entry.cardNote?.trim() || null,
    })),
    total: draft.items.length,
    youCanAnswer: 0,
    yours: true,
  };
  const post: PostRef = {
    postId: "preview",
    yours: true,
    offer: async () => undefined,
  };

  return (
    <View style={{ gap: spacing(3) }}>
      <Muted>This is how it will look in the Feed.</Muted>
      <FlareFeedCard
        item={item}
        post={post}
        onOpenProfile={() => undefined}
        onLike={async () => undefined}
        onOpenThread={() => undefined}
        /* Your own post, not yet posted: nothing to pick, nowhere to keep it. */
        picks={{}}
        onPicks={() => undefined}
      />
      <ErrorLine message={error} />
      {/* Post first, then the way back: the order the compose step and
          the website's preview both use. Both wait while a post is in
          the air, as the website's do. */}
      <AsyncButton
        label="Post flare"
        pendingLabel="Posting…"
        disabled={posting}
        onPress={onPost}
      />
      <Button
        label="Back to editing"
        variant="secondary"
        disabled={posting}
        onPress={onBack}
      />
    </View>
  );
}

/** The composer's card, in the sheet: no fill, no border, no padding. */
const sheetCard = {
  backgroundColor: "transparent",
  borderWidth: 0,
  paddingHorizontal: 0,
} as const;

/** Trade · Cash · Either: how the poster will settle, one tap. */
function TermsChips({
  trade,
  cash,
  onChange,
}: {
  trade: boolean;
  cash: boolean;
  onChange: (trade: boolean, cash: boolean) => void;
}) {
  const options: { label: string; trade: boolean; cash: boolean }[] = [
    { label: "Trade", trade: true, cash: false },
    { label: "Cash", trade: false, cash: true },
    { label: "Either", trade: true, cash: true },
  ];
  return (
    <View style={{ flexDirection: "row", gap: spacing(2) }}>
      {options.map((option) => {
        const on = option.trade === trade && option.cash === cash;
        return (
          <Tap
            key={option.label}
            onPress={() => onChange(option.trade, option.cash)}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            style={{
              flex: 1,
              alignItems: "center",
              borderRadius: 999,
              borderWidth: 1,
              borderColor: on ? colors.accent : colors.border,
              backgroundColor: on ? colors.accent : "transparent",
              paddingVertical: spacing(2),
            }}
          >
            <Text
              style={{
                color: on ? colors.accentContrast : colors.textSecondary,
                fontSize: 14,
                fontWeight: "700",
              }}
            >
              {option.label}
            </Text>
          </Tap>
        );
      })}
    </View>
  );
}

/**
 * Who answers this Flare, by face (2026-12-01): for a want, the players
 * who have the card in a binder up for trade (near you when the card
 * page knows where you are); for a have, the players after it. The card
 * page's own lists (getCardPage), the first three cards' worth.
 */
function WhoHasIt({
  cardIds,
  firstName,
  intent,
}: {
  cardIds: string[];
  firstName: string;
  intent: "want" | "showcase";
}) {
  const [people, setPeople] = useState<CardPagePlayer[] | null>(null);
  const [near, setNear] = useState(false);
  const ids = [...new Set(cardIds)].slice(0, 3);
  const key = ids.join("|");
  useEffect(() => {
    let live = true;
    setPeople(null);
    Promise.allSettled(ids.map((id) => getCardPage(id)))
      .then((answers) => {
        if (!live) return;
        const seen = new Map<string, CardPagePlayer>();
        let located = false;
        for (const answer of answers) {
          if (answer.status !== "fulfilled") continue;
          const page = answer.value.page;
          located = located || Boolean(page.located);
          const list = intent === "want" ? page.holders : page.hunters;
          for (const entry of list) seen.set(entry.player.playerId, entry.player);
        }
        setPeople([...seen.values()]);
        setNear(located);
      })
      .catch(() => {
        if (live) setPeople([]);
      });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, intent]);
  /*
   * Never waits to say something. Build 120 drew nothing until the
   * card pages answered, so each card added made this line vanish and
   * pop back about a second later. Now a want says its promise the
   * moment the card lands, in a row whose height is held from the start
   * (the faces' height), and the faces fade in over it only when the
   * server names somebody. The website's WhoHasIt does the same.
   */
  const named = people ?? [];
  const line =
    named.length > 0
      ? whoHasItLine({
          names: named.map((person) => person.displayName),
          near,
          cardCount: cardIds.length,
          firstName,
          intent,
        })
      : intent === "want"
        ? pingLine(cardIds.length)
        : null;
  return (
    <View
      accessibilityLiveRegion="polite"
      style={{ minHeight: 28, justifyContent: "center" }}
    >
      {line && named.length === 0 ? (
        <FadeIn key="ping">
          <Muted>{line}</Muted>
        </FadeIn>
      ) : line ? (
        <FadeIn
          key={`faces:${key}`}
          style={{ flexDirection: "row", alignItems: "center", gap: spacing(2) }}
        >
          <View style={{ flexDirection: "row" }}>
            {named.slice(0, 3).map((person, index) => (
              <View key={person.playerId} style={{ marginLeft: index === 0 ? 0 : -8 }}>
                <PlayerAvatar
                  displayName={person.displayName}
                  seed={person.playerId}
                  avatarUrl={person.avatarUrl}
                  size={26}
                />
              </View>
            ))}
          </View>
          <Text style={{ flex: 1, color: colors.textPrimary, fontSize: 14, fontWeight: "600" }}>
            {line}
          </Text>
        </FadeIn>
      ) : null}
    </View>
  );
}
