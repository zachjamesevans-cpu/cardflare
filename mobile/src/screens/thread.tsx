import { HeaderButton } from "../header";
import { MentionInput, MentionText } from "../card-mention-input";
import { liveMentions, type CardMention } from "../card-mentions";
import { useHeaderHeight } from "@react-navigation/elements";
import { useFocusEffect, useNavigation, useRoute } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import type { RouteProp } from "@react-navigation/native";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Alert,
  AppState,
  FlatList,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  RefreshControl,
  Text,
  View,
} from "react-native";
import * as Notifications from "expo-notifications";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import type { StackParams } from "../../App";
import {
  ApiError,
  answerThreadTrade,
  answerTradeBinders,
  blockPlayer,
  proposeThreadTrade,
  readLocalThread,
  sendLocalMessage,
  serverMessage,
  THREAD_TRADE_QUANTITY_MAX,
  threadTradeFailureMessage,
  type LocalThreadMessage,
  type ThreadTrade,
  type TradeOfferView,
} from "../api";
import { cachedPlayerId, readCache, writeCache } from "../cache";
import { clearActiveThread, setActiveThread, threadIdFromPush } from "../active-thread";
import { sameData } from "../quiet-refresh";
import { refreshUnread } from "../unread";

/** One read of a conversation, as the server sends it and the disk keeps it. */
type ThreadRead = Awaited<ReturnType<typeof readLocalThread>>;
import { ActionSheet, type ActionItem } from "../action-menu";
import {
  CardPicker,
  DirectionToggle,
  PickedCardRow,
  type PickedCard,
} from "../card-picker";
import { chatTimeLine } from "../chat-time";
import { MESSAGE_MAX_LENGTH } from "../local-shared";
import { COMPOSER_MAX_LINES, messageRuns, tidyMessage } from "../message-runs";
import { PlayerAvatar } from "../player-avatar";
import { splitPostLink } from "../post-link";
import { RemoteImage } from "../remote-image";
import { ReportSheet, type ReportTarget } from "../report-sheet";
import { SharedPostBubble } from "../shared-post-bubble";
import { Stepper } from "../stepper";
import { WE_TRADED, WE_TRADED_HINT } from "../thread-trade-copy";
import { meetAtLine, type MeetAt } from "../trade-meet-copy";
import { TradeOfferCard } from "../trade-offer-card";
import { cardList, offerStatusLine } from "../trade-offer-copy";
import { carriesOffer, offerMessageView } from "../offer-message";
import { OfferMessageCard } from "../offer-message-card";
import { PlusMenu } from "../plus-menu";
import { beginChatPick, useChatPick } from "../chat-pick";
import { BinderStrip, TradeStrip } from "../trade-strip";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { colors, gutter, radius, spacing } from "../theme";
import { AsyncButton, ErrorLine, Input, Loading, Muted, Tap } from "../ui";

/**
 * One conversation: about a Flare, a saved want, or, since a profile
 * grew a Message button, about nothing in particular. The header is
 * Instagram's: the back chevron, their face, their name with the
 * @handle under it (both opening their profile), and a small "⋯" at
 * the right holding View profile, We traded, Report and Block. The
 * founder did not want Block and Report as massive buttons in the
 * chat. The "About <card>" strip is drawn only when the thread has a
 * card, and a direct message never does.
 *
 * Loaded fresh on focus — reading is the receipt that marks the other
 * side's messages read and clears the inbox notice — and reloaded after
 * every send. No live socket: while the conversation is on screen and
 * the app is in front it asks again every few seconds (THREAD_POLL_MS),
 * at once when a push for this conversation lands (whose banner App.tsx
 * holds back, src/active-thread.ts), and on a pull down. "Load older"
 * at the top reads the page before the oldest message shown.
 *
 * "We traded" lives here too, since round 8: a row in the "⋯" menu, and
 * a button on an agreed offer and on an "I have it". One tap by either
 * side and it is done (founder, 2026-12-03): both binders move, the chat
 * gets the line, no Embers. The website's ThreadView draws the same in
 * the same words. A trade said the old way still shows its Yes and No.
 *
 * Messages are drawn the way messageRuns says (src/message-runs.ts,
 * the website's twin): their face once per run, beside its last
 * message, never your own; a run drawn close together; a time line
 * only at the start and after a pause.
 */
type ThreadKind = "flare" | "want" | "direct";

/** How often an open conversation asks for new messages. */
const THREAD_POLL_MS = 5000;

/** What was typed and not sent, by conversation, while the app is open. */
const drafts = new Map<string, string>();

/** Older pages and the newest, joined oldest first, each message once. */
function joinPages(
  older: LocalThreadMessage[],
  newest: LocalThreadMessage[],
): LocalThreadMessage[] {
  const seen = new Set(newest.map((message) => message.id));
  return [...older.filter((message) => !seen.has(message.id)), ...newest];
}


/** "Luffy", or "Luffy ×2". */
function tradeLabel(trade: ThreadTrade): string {
  return trade.quantity > 1 ? `${trade.cardName} ×${trade.quantity}` : trade.cardName;
}

export function ThreadScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<StackParams>>();
  const route = useRoute<RouteProp<StackParams, "LocalThread">>();
  const { threadId } = route.params;

  const [messages, setMessages] = useState<LocalThreadMessage[] | null>(null);
  /* Pages read by "Load older", kept across refreshes of the newest page. */
  const [older, setOlder] = useState<LocalThreadMessage[]>([]);
  const [hasOlder, setHasOlder] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [withName, setWithName] = useState<string | null>(null);
  const [cardName, setCardName] = useState<string | null>(null);
  const [withPlayerId, setWithPlayerId] = useState<string | null>(null);
  /* Their face, kept for the messages: drawn beside the last of each
     of their runs. */
  const [withAvatarUrl, setWithAvatarUrl] = useState<string | null>(null);
  /* The header's "⋯", open or not. */
  const [menuOpen, setMenuOpen] = useState(false);
  /* Set once a block from this screen has landed. */
  const [blocked, setBlocked] = useState(false);
  /* The server's word that a block stands between the two, either way
     round, or a send refused for one: the composer gives way to a
     plain line instead of a generic "Could not send that." */
  const [closed, setClosed] = useState(false);
  const [kind, setKind] = useState<ThreadKind>("direct");
  const [trade, setTrade] = useState<ThreadTrade | null>(null);
  /* The newest two-way trade offer here (2026-12-02). */
  const [offer, setOffer] = useState<TradeOfferView | null>(null);
  /* Where they could meet, for an agreed trade (trade-meet-copy.ts). */
  const [meetAt, setMeetAt] = useState<MeetAt | null>(null);
  /* What was typed here and not sent last time, or the words a profile
     asked to start with. Words nobody touched are not kept as typed. */
  const starter = route.params.draft ?? "";
  const [draft, setDraft] = useState(drafts.get(threadId) ?? starter);
  useEffect(() => {
    if (tidyMessage(draft) && draft !== starter) drafts.set(threadId, draft);
    else drafts.delete(threadId);
  }, [draft, starter, threadId]);
  const [error, setError] = useState<string | null>(null);

  /* "We traded": the form, open or not, and what it holds. The card
     and the direction only matter on a direct message; a Flare or a
     want names its own card. */
  const [tradeOpen, setTradeOpen] = useState(false);
  const [tradeCard, setTradeCard] = useState<PickedCard | null>(null);
  const [tradeDirection, setTradeDirection] = useState<"got" | "gave">("got");
  const [tradeQuantity, setTradeQuantity] = useState(1);
  const [tradeError, setTradeError] = useState<string | null>(null);
  /* "Report", in the "⋯" menu: the conversation itself, so the
     admins can read it. The same sheet a post and a profile open. */
  const [report, setReport] = useState<ReportTarget | null>(null);
  const list = useRef<FlatList<LocalThreadMessage>>(null);
  /* Every read is numbered, so a slow answer never paints over a newer
     one: the poll, a push and a send can all be in flight at once. */
  const requestSeq = useRef(0);
  /* True while "Load older" has just grown the top of the list, so the
     list stays where the reader is instead of jumping to the end. */
  const holdPosition = useRef(false);
  /* The newest message seen, so a new one (not a re-read) scrolls down
     and resyncs the badge. */
  const newestSeen = useRef<string | null>(null);
  /* The newest message the last FRESH read had; undefined before one. */
  const newestRead = useRef<string | null | undefined>(undefined);
  /* Set once "Load older" has run: from then its answer says whether
     there is more, not the newest page's. */
  const olderLoaded = useRef(false);
  /* The pair's conversation id, which a push names, when the route held
     an old anchor's id; and whether this screen is the one in front. */
  const conversationRef = useRef<string | null>(null);
  const focused = useRef(false);

  /*
   * How far down the screen this view starts. KeyboardAvoidingView
   * measures its own frame with onLayout, which is RELATIVE TO ITS
   * PARENT, so a screen sitting under a navigation header reads its own
   * top as zero and pads the keyboard by exactly the header's height too
   * little. The offset is the correction, and it is the header's real
   * height — 88 was the pre-notch guess, and on every modern iPhone it
   * left the composer's last row buried under the keyboard.
   */
  const headerHeight = useHeaderHeight();
  const insets = useSafeAreaInsets();

  /* The home indicator's strip is ours to leave clear — but only while
     the keyboard is down, because the keyboard covers it itself and the
     inset would then read as a gap floating over the keys. */
  const [keyboardUp, setKeyboardUp] = useState(false);
  useEffect(() => {
    const shown = Keyboard.addListener("keyboardWillShow", () => {
      setKeyboardUp(true);
      /* The list loses height as the keyboard takes the bottom of the
         screen, and a FlatList keeps its offset — so the newest message
         slides in behind the composer unless it is followed down. */
      requestAnimationFrame(() => list.current?.scrollToEnd({ animated: true }));
    });
    const hidden = Keyboard.addListener("keyboardWillHide", () => setKeyboardUp(false));
    return () => {
      shown.remove();
      hidden.remove();
    };
  }, []);

  /* Set once a fresh read has painted, so a slow disk read never paints
     an older conversation over it. */
  const fresh = useRef(false);
  /*
   * The last answer drawn, and the last one put on disk. The poll asks
   * every five seconds and nearly every answer is the one before it;
   * drawing it again reset a dozen pieces of state and the header, and
   * writing it again rewrote the whole conversation to storage, for
   * nothing. A quiet poll that says the same thing now does neither.
   * Everything this screen shows of a conversation comes through
   * `apply`, so "the same as the last one applied" is "the same as what
   * is on screen"; a read somebody asked for (a send, a pull, an
   * action) is always drawn, whatever it says.
   */
  const applied = useRef<ThreadRead | null>(null);
  const stored = useRef<ThreadRead | null>(null);

  /*
   * The conversation as last seen, painted at once. The founder:
   * "messages takes a second to load too. please make sure that stays
   * cached". Each conversation is kept on disk by its id; the fresh read
   * lands over it, new messages and all.
   */
  useEffect(() => {
    let live = true;
    void (async () => {
      const playerId = await cachedPlayerId();
      if (!playerId) return;
      const cached = await readCache<ThreadRead>("thread", playerId, threadId);
      if (live && cached?.ok && !fresh.current) {
        applied.current = cached;
        apply(cached);
      }
    })();
    return () => {
      live = false;
    };
    // `apply` is stable for a thread; the read is once per thread.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [threadId]);

  const load = useCallback(
    async (
      isCurrent: () => boolean = () => true,
      /* A poll fails quietly; the next one is five seconds away. */
      quiet = false,
    ) => {
      const seq = ++requestSeq.current;
      try {
        const thread = await readLocalThread(threadId);
        if (!isCurrent() || seq !== requestSeq.current) return;
        if (!thread.ok) {
          navigation.goBack();
          return;
        }
        fresh.current = true;
        /* A quiet poll with nothing new draws nothing: see `applied`. */
        if (!quiet || !sameData(applied.current, thread)) {
          applied.current = thread;
          apply(thread);
        }
        if (!quiet) setError(null);
        /* Reading cleared this conversation's notice on the server, so
           the bell and the icon badge are asked again: on the first read
           and whenever a new message came in, not on every quiet poll. */
        const newest = thread.messages[thread.messages.length - 1]?.id ?? null;
        if (newest !== newestRead.current) {
          newestRead.current = newest;
          void refreshUnread();
        }
        /* On disk only when it says something the disk does not. */
        if (!sameData(stored.current, thread)) {
          const playerId = await cachedPlayerId();
          if (playerId) {
            stored.current = thread;
            void writeCache("thread", playerId, thread, threadId);
          }
        }
      } catch {
        if (isCurrent() && !quiet && seq === requestSeq.current) {
          setError("Could not load the conversation.");
        }
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [threadId, navigation],
  );

  /* "Load older": the page before the oldest message on screen. */
  const loadOlder = async () => {
    const shown = joinPages(older, messages ?? []);
    const oldest = shown[0];
    if (!oldest || loadingOlder) return;
    setLoadingOlder(true);
    try {
      const page = await readLocalThread(threadId, oldest.sentAt);
      if (!page.ok) return;
      holdPosition.current = true;
      olderLoaded.current = true;
      setOlder((current) => joinPages(page.messages, current));
      setHasOlder(page.hasOlder === true);
    } catch {
      setError("Could not load older messages.");
    } finally {
      setLoadingOlder(false);
    }
  };

  const pullToRefresh = async () => {
    setRefreshing(true);
    try {
      await load();
    } finally {
      setRefreshing(false);
    }
  };
  /** Draws a conversation, fresh or from disk, the same way. */
  function apply(thread: ThreadRead) {
    setMessages(thread.messages);
    /* Only the newest page says whether there is more until
           "Load older" has run; then its own answer stands. */
    if (!olderLoaded.current) setHasOlder(thread.hasOlder === true);
    if (thread.threadId && thread.threadId !== conversationRef.current) {
      conversationRef.current = thread.threadId;
      if (focused.current) setActiveThread([threadId, thread.threadId]);
    }
    /* A new message at the bottom: follow it down again. */
    const newest = thread.messages[thread.messages.length - 1]?.id ?? null;
    if (newest !== newestSeen.current) {
      newestSeen.current = newest;
      holdPosition.current = false;
    }
    setWithName(thread.withName);
    setCardName(thread.cardName);
    setWithPlayerId(thread.withPlayerId ?? null);
    setWithAvatarUrl(thread.withAvatarUrl ?? null);
    /* An older server does not say what the thread is about; one
           with a card name is read as a thread about that card. */
    setKind(thread.kind ?? (thread.cardName ? "flare" : "direct"));
    setTrade(thread.trade ?? null);
    setOffer(thread.offers?.[0] ?? null);
    setMeetAt(thread.meet ?? null);
    setClosed(thread.blocked ?? false);
    /* Instagram's header: their face, their name with the @handle
           under it, all of it opening their profile; the conversation
           is the person. The "⋯" at the right holds the rest. */
    const title = thread.withName ?? "Conversation";
    const otherId = thread.withPlayerId ?? null;
    const face = thread.withAvatarUrl ?? null;
    navigation.setOptions({
      title,
      headerTitle: () => (
        <ThreadHeader
          name={title}
          handle={thread.withHandle ?? null}
          playerId={otherId}
          avatarUrl={face}
          onOpen={
            otherId
              ? () => navigation.navigate("PlayerProfile", { playerId: otherId })
              : undefined
          }
        />
      ),
      headerRight: () => (
        <HeaderButton
          icon="ellipsis-horizontal"
          label="More"
          onPress={() => setMenuOpen(true)}
        />
      ),
    });
  }

  /*
   * While on screen: read now, then every THREAD_POLL_MS while the app is
   * in front (a phone in a pocket polls nothing), at once on a return to
   * the front, and at once when a push for this conversation lands. The
   * screen also says it is the open conversation, so App.tsx's handler
   * keeps that push's banner off the screen it would cover.
   */
  useFocusEffect(
    useCallback(() => {
      let current = true;
      const isCurrent = () => current;
      const ids = () => [threadId, conversationRef.current];
      focused.current = true;
      setActiveThread(ids());
      void load(isCurrent);

      let timer: ReturnType<typeof setInterval> | null = null;
      const start = () => {
        if (timer) return;
        timer = setInterval(() => void load(isCurrent, true), THREAD_POLL_MS);
      };
      const stop = () => {
        if (timer) clearInterval(timer);
        timer = null;
      };
      if (AppState.currentState === "active") start();

      const appState = AppState.addEventListener("change", (next) => {
        if (next === "active") {
          void load(isCurrent, true);
          start();
        } else {
          stop();
        }
      });
      const arrived = Notifications.addNotificationReceivedListener((notification) => {
        const about = threadIdFromPush(notification.request.content.data);
        if (about && ids().includes(about)) void load(isCurrent, true);
      });

      return () => {
        current = false;
        stop();
        appState.remove();
        arrived.remove();
        focused.current = false;
        clearActiveThread(ids());
      };
    }, [load, threadId]),
  );

  /* Cards mentioned in the draft (card-mentions.ts), in text order: the
     ones a starting draft came with ("Let Maya know" names the cards as
     mentions, 2026-12-22), unless what is in the box was typed here. */
  const [draftMentions, setDraftMentions] = useState<CardMention[]>(() =>
    drafts.has(threadId) ? [] : (route.params.draftMentions ?? []),
  );
  const send = async () => {
    /* Blank lines piled at either end go; nothing left, nothing sent. */
    const body = tidyMessage(draft);
    if (!body) return;
    setError(null);
    try {
      const result = await sendLocalMessage(threadId, body, liveMentions(body, draftMentions));
      if (!result.ok) {
        setError("Could not send that.");
        return;
      }
      /* Only what was sent: more may have been typed while it went. */
      setDraft((now) => (tidyMessage(now) === body ? "" : now));
      setDraftMentions([]);
      await load();
      list.current?.scrollToEnd({ animated: true });
    } catch (caught) {
      /* A 409 "closed" is a block, either way round: say so plainly. */
      if (caught instanceof ApiError && caught.code === "closed") {
        setClosed(true);
        /* Set here, not by a read: the next poll draws its answer over
           it as it always did, even one that says nothing new. */
        applied.current = null;
        return;
      }
      /* A word the filter does not allow says so; the text stays. */
      setError(serverMessage(caught) ?? "Could not send that. Try again.");
    }
  };

  /*
   * Block, in the "⋯" menu. Conversations do not end, the way a DM
   * does not; the block is how somebody is stopped, with the profile's
   * own words and the profile's confirm.
   */
  const block = () => {
    if (!withPlayerId) return;
    const name = withName ?? "them";
    Alert.alert(
      `Block ${name}?`,
      "You will not see their posts, and neither of you can message the other. They are not told.",
      [
        { text: "Keep", style: "cancel" },
        {
          text: "Block",
          style: "destructive",
          onPress: () => {
            void blockPlayer(withPlayerId)
              .then(() => setBlocked(true))
              .catch(() => setError("Could not block them. Try again in a moment."));
          },
        },
      ],
    );
  };

  const closeTradeForm = () => {
    setTradeOpen(false);
    setTradeCard(null);
    setTradeDirection("got");
    setTradeQuantity(1);
    setTradeError(null);
  };

  /* "Mark as traded": one side's word, waiting for the other's. */
  const markTraded = async () => {
    setTradeError(null);
    if (kind === "direct" && !tradeCard) {
      setTradeError("Pick a card from the list.");
      return;
    }
    try {
      await proposeThreadTrade(
        threadId,
        kind === "direct" && tradeCard
          ? {
              cardId: tradeCard.hit.id,
              printingId: tradeCard.printingId,
              quantity: tradeQuantity,
              got: tradeDirection === "got",
            }
          : { quantity: tradeQuantity },
      );
    } catch (caught) {
      setTradeError(threadTradeFailureMessage(caught));
      return;
    }
    closeTradeForm();
    await load();
  };

  /*
   * Confirm trade, on the agreed trade's card in the chat (founder,
   * 2026-12-03). One tap by either side and it is done: the server
   * moves both binders, posts the receipt and tells the other side.
   */
  const confirmAgreed = async () => {
    if (!offer) return;
    const first = offer.youGet[0] ?? offer.youGive[0];
    if (!first) return;
    setTradeError(null);
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    try {
      await proposeThreadTrade(threadId, {
        cardId: first.cardId,
        quantity: offer.youGet.length + offer.youGive.length,
        got: offer.youGet.length > 0,
        offerId: offer.id,
      });
    } catch (caught) {
      setTradeError(threadTradeFailureMessage(caught));
      return;
    }
    await load();
  };

  /* "We traded" on an "I have it": its own cards, from whoever said it. */
  const confirmHave = async (messageId: string) => {
    setTradeError(null);
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    try {
      await proposeThreadTrade(threadId, { messageId, quantity: 1 });
    } catch (caught) {
      setTradeError(threadTradeFailureMessage(caught));
      return;
    }
    await load();
  };

  /* The other side's answer, on a trade said before one tap was enough. */
  const answerTrade = async (yes: boolean) => {
    if (!trade) return;
    setTradeError(null);
    try {
      await answerThreadTrade(threadId, trade.id, yes ? "yes" : "no");
    } catch (caught) {
      setTradeError(threadTradeFailureMessage(caught));
      return;
    }
    await load();
  };

  /* "Send to chat" from the "+" took what was typed as its note: the
     box empties once it has landed, and the chat is read again. */
  const { shared } = useChatPick();
  const sharedSeen = useRef(shared);
  useEffect(() => {
    if (shared === sharedSeen.current) return;
    sharedSeen.current = shared;
    setDraft("");
    void load();
  }, [shared, load]);

  const otherName = withName ?? "They";
  const tradePending = trade?.status === "pending";
  /* A swap started from an agreed offer: the claim came after the offer
     was agreed, so the line names the whole swap (2026-12-02). The
     offer says so itself; the times are for a server that does not. */
  const swapStarted = Boolean(
    offer?.status === "agreed" &&
      (offer.traded ??
        (trade && Date.parse(trade.proposedAt) >= Date.parse(offer.updatedAt))),
  );
  const swapLabel =
    swapStarted && offer
      ? `${cardList(offer.youGet.map((card) => card.name))} ⇄ ${cardList(offer.youGive.map((card) => card.name))}`
      : null;

  /* "We traded" is offered while no claim is waiting and the form is
     not already open: one trade at a time per conversation. The pill
     under the composer and the row in the "⋯" share this and the
     opener, so they cannot disagree. */
  const canSayTraded = !blocked && !closed && !tradePending && !tradeOpen;
  const openTradeForm = () => {
    setTradeError(null);
    setTradeOpen(true);
  };

  /* The header's "⋯": View profile, We traded, Report, Block. We traded
     goes while a trade waits on an answer or the form is already open;
     Block goes once it has landed, and with it the chance to trade. */
  const menuItems: ActionItem[] = [
    ...(withPlayerId
      ? [
          {
            key: "profile",
            label: "View profile",
            icon: "person-circle-outline" as const,
            onPress: () =>
              navigation.navigate("PlayerProfile", { playerId: withPlayerId }),
          },
        ]
      : []),
    ...(canSayTraded
      ? [
          {
            key: "traded",
            label: WE_TRADED,
            icon: "swap-horizontal" as const,
            onPress: openTradeForm,
          },
        ]
      : []),
    {
      key: "report",
      label: "Report",
      icon: "flag-outline" as const,
      onPress: () => setReport({ kind: "thread", targetId: threadId }),
    },
    ...(withPlayerId && !blocked
      ? [
          {
            key: "block",
            label: "Block",
            icon: "ban-outline" as const,
            onPress: block,
          },
        ]
      : []),
  ];

  const shown = messages === null ? null : joinPages(older, messages);
  const runs = messageRuns(shown ?? []);
  /* The trade's state rides on the newest trade offer's card. An "I have
     it" sent with extras is one too: it has an offer behind it. */
  const statusAt = (shown ?? []).reduce((last, message, at) => {
    const count = message.cards?.length ?? (message.card ? 1 : 0);
    return carriesOffer(message.body, count, message.giveCount ?? null) ? at : last;
  }, -1);
  /* Line height of the composer's text, and the box's cap: five lines,
     then it scrolls inside rather than climbing up the screen. */
  const composerLine = 20;
  const composerMax = COMPOSER_MAX_LINES * composerLine + spacing(3) * 2 + 2;

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: colors.canvas }}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      keyboardVerticalOffset={Platform.OS === "ios" ? headerHeight : 0}
    >
      {/* The card, when there is one. A direct message has none and
          gets no strip rather than "About null". */}
      {cardName ? (
        <View
          style={{
            paddingHorizontal: gutter,
            paddingVertical: spacing(2),
            borderBottomWidth: 1,
            borderBottomColor: colors.border,
          }}
        >
          <Muted>About {cardName}</Muted>
        </View>
      ) : null}

      <FlatList
        ref={list}
        style={{ flex: 1 }}
        contentContainerStyle={{
          paddingHorizontal: gutter,
          paddingVertical: spacing(4),
        }}
        data={shown ?? []}
        keyExtractor={(message) => message.id}
        /* A conversation opens on its newest message, not its oldest.
           The website gets this from the page scrolling to its own end;
           a fixed-height list has to be told. Not after "Load older",
           which grows the top while the reader is up there. */
        onContentSizeChange={() => {
          if (!holdPosition.current) list.current?.scrollToEnd({ animated: false });
        }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void pullToRefresh()}
            tintColor={colors.textMuted}
          />
        }
        ListHeaderComponent={
          hasOlder && shown && shown.length > 0 ? (
            <Tap
              onPress={() => void loadOlder()}
              accessibilityLabel="Load older messages"
              style={{
                alignSelf: "center",
                paddingVertical: spacing(2),
                marginBottom: spacing(3),
              }}
            >
              <Text
                style={{ color: colors.textSecondary, fontWeight: "600", fontSize: 13 }}
              >
                {loadingOlder ? "Loading older…" : "Load older"}
              </Text>
            </Tap>
          ) : null
        }
        ListEmptyComponent={
          messages === null ? (
            <Loading />
          ) : (
            <Text
              style={{
                color: colors.textMuted,
                textAlign: "center",
                paddingVertical: spacing(8),
              }}
            >
              No messages yet.
            </Text>
          )
        }
        renderItem={({ item, index }) => {
          const flags = runs[index] ?? {
            showTime: true,
            showFace: !item.yours,
            joinsNext: false,
          };
          const itemCards =
            item.cards && item.cards.length > 0
              ? item.cards
              : item.card
                ? [item.card]
                : [];
          const offerView = offerMessageView(
            item.body,
            itemCards.length,
            item.giveCount ?? null,
          );
          /* An offer card says it all: the words are inside it. */
          const shared = offerView
            ? { postId: null, text: null }
            : splitPostLink(item.body);
          return (
            <View style={{ marginBottom: flags.joinsNext ? 2 : spacing(3) }}>
              {/* A time line where the talk started or picked up again
                  after a pause, centred, the way Instagram stamps it. */}
              {flags.showTime ? (
                <Text
                  style={{
                    color: colors.textMuted,
                    fontSize: 11,
                    fontWeight: "600",
                    textAlign: "center",
                    marginBottom: spacing(2),
                  }}
                >
                  {chatTimeLine(item.sentAt)}
                </Text>
              ) : null}
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "flex-end",
                  justifyContent: item.yours ? "flex-end" : "flex-start",
                  gap: spacing(2),
                }}
              >
                {/* Their face, once per run, beside its last message.
                    The slot is kept on the others so a run's bubbles
                    line up; your own face is never drawn. */}
                {!item.yours ? (
                  <View style={{ width: 24, height: 24 }}>
                    {flags.showFace ? (
                      <PlayerAvatar
                        displayName={withName ?? "Player"}
                        seed={withPlayerId ?? threadId}
                        avatarUrl={withAvatarUrl}
                        size={24}
                      />
                    ) : null}
                  </View>
                ) : null}
                <View
                  style={{
                    maxWidth: "80%",
                    alignItems: item.yours ? "flex-end" : "flex-start",
                    gap: spacing(1),
                  }}
                >
                  {/* The cards a message is about ("I have this", a nearby
                      match, an offer on a binder), on the sender's side just
                      above the words, so "I have this one" reads as being
                      about that card. An offer on a binder carries several:
                      each its own bubble, stacked. An older server sends
                      only `card`. */}
                  {offerView ? (
                    <OfferMessageCard
                      view={offerView}
                      cards={itemCards}
                      yours={item.yours}
                      theirName={withName}
                      trade={
                        index === statusAt && offer?.status === "agreed"
                          ? swapStarted
                            ? { done: true }
                            : { confirm: confirmAgreed, meet: meetAtLine(meetAt) }
                          : null
                      }
                      have={
                        item.haveTrade === "done"
                          ? { done: true }
                          : item.haveTrade === "open" && !closed && !blocked
                            ? { confirm: () => confirmHave(item.id) }
                            : null
                      }
                      status={
                        index === statusAt && offer && offer.status !== "agreed"
                          ? {
                              text: offerStatusLine(
                                offer.status,
                                offer.yourTurn,
                                offer.them.displayName,
                                offer.withdrawnBy,
                              ),
                              live:
                                (offer.status === "open" ||
                                  offer.status === "countered") &&
                                offer.yourTurn,
                            }
                          : null
                      }
                      onOpenCard={(cardId) => navigation.navigate("Card", { cardId })}
                    />
                  ) : (
                    itemCards.map((card, cardIndex) => (
                      <CardBubble
                        key={`${card.cardId}-${cardIndex}`}
                        card={card}
                        onOpen={(cardId) => navigation.navigate("Card", { cardId })}
                      />
                    ))
                  )}
                  {/* A post sent from the Feed's share sheet: the post
                      itself, a tap into it, above whatever was written. */}
                  {shared.postId ? (
                    <SharedPostBubble
                      postId={shared.postId}
                      onOpen={(postId) => navigation.navigate("FlarePost", { postId })}
                    />
                  ) : null}
                  {shared.text ? (
                    <View
                      style={{
                        backgroundColor: item.yours ? colors.accent : colors.elevated,
                        borderRadius: radius.card,
                        paddingHorizontal: spacing(3),
                        paddingVertical: spacing(2),
                      }}
                    >
                      <MentionText
                        text={shared.text}
                        mentions={item.mentions}
                        onAccent={item.yours}
                        style={{
                          color: item.yours
                            ? colors.accentContrast
                            : colors.textPrimary,
                          fontSize: 15,
                        }}
                      />
                    </View>
                  ) : null}
                </View>
              </View>
            </View>
          );
        }}
      />

      <View
        style={{
          padding: spacing(3),
          paddingBottom: spacing(3) + (keyboardUp ? 0 : insets.bottom),
          gap: spacing(2),
          borderTopWidth: 1,
          borderTopColor: colors.border,
        }}
      >
        {blocked ? (
          <Muted>Blocked. Neither of you can message the other.</Muted>
        ) : closed ? (
          <Muted>You can't message this person.</Muted>
        ) : (
          <>
            {/* A two-way trade offer: both sides, whose move, the move. */}
            {offer ? (
              <TradeOfferCard
                offer={offer}
                onChanged={(next) => {
                  setOffer(next);
                  void load();
                }}
              />
            ) : null}
            {!tradeOpen && !tradePending && !trade?.binder ? (
              <ErrorLine message={tradeError} />
            ) : null}
            {/* "We traded", one line, only while there is something to
                do (2026-12-02). A swap from an agreed offer names the
                whole swap. */}
            {trade && tradePending ? (
              <>
                <TradeStrip
                  text={
                    trade.saidByYou
                      ? `Waiting on ${otherName} to confirm ${swapLabel ?? tradeLabel(trade)}`
                      : `${otherName} says you ${swapLabel ? "swapped" : "traded"} ${swapLabel ?? tradeLabel(trade)}`
                  }
                  awaitingYou={!trade.saidByYou}
                  onYes={() => answerTrade(true)}
                  onNo={() => answerTrade(false)}
                />
                <ErrorLine message={tradeError} />
              </>
            ) : null}
            {/* What the confirmed trade did to the binders (2026-12-02). */}
            {trade && trade.status === "confirmed" && trade.binder ? (
              <>
                <BinderStrip
                  key={trade.id}
                  state={trade.binder}
                  onAnswer={async (answer) => {
                    setTradeError(null);
                    try {
                      await answerTradeBinders(threadId, trade.id, answer);
                    } catch {
                      setTradeError("Could not do that. Try again.");
                      return;
                    }
                    await load();
                  }}
                />
                <ErrorLine message={tradeError} />
              </>
            ) : null}
            <View
              style={{ flexDirection: "row", alignItems: "flex-end", gap: spacing(2) }}
            >
              {/* The "+" (2026-12-03): Binders or Search for a card,
                  bubbling out of the button (plus-menu.tsx). */}
              <PlusMenu
                onPick={(source) => {
                  beginChatPick(threadId, tidyMessage(draft) || null);
                  navigation.navigate("ChatPick", {
                    threadId,
                    source,
                    target: "tray",
                    otherId: withPlayerId,
                    otherName: withName,
                  });
                }}
              />
              <View style={{ flex: 1 }}>
                {/* Grows with what is typed up to five lines, then scrolls
                    inside: it used to climb the screen with every Return. */}
                <MentionInput
                  value={draft}
                  onChangeText={setDraft}
                  mentions={draftMentions}
                  onMentions={setDraftMentions}
                  multiline
                  scrollEnabled
                  maxLength={MESSAGE_MAX_LENGTH}
                  placeholder="Message"
                  style={{ lineHeight: composerLine, maxHeight: composerMax }}
                />
              </View>
              <AsyncButton label="Send" pendingLabel="Sending…" onPress={send} />
            </View>
            <ErrorLine message={error} />
            {/* No settled line and no "We traded" pill under the box
                (2026-12-02: "simple and contextual"): a confirmed trade
                leaves its line in the chat, and "We traded" is in the
                "⋯" until there is something to answer. */}
            {/* The form the pill and the "⋯" both open: it sits under
                the composer. A Flare or a want names its card; a
                direct message asks for one, and which way it went. */}
            {tradeOpen ? (
              <View
                style={{
                  gap: spacing(3),
                  borderRadius: 10,
                  borderWidth: 1,
                  borderColor: colors.border,
                  backgroundColor: colors.elevated,
                  padding: spacing(3),
                }}
              >
                {kind === "direct" ? (
                  <>
                    {tradeCard ? (
                      <PickedCardRow
                        card={tradeCard}
                        onChange={() => setTradeCard(null)}
                      />
                    ) : (
                      <CardPicker
                        onPick={(hit, printingId) => setTradeCard({ hit, printingId })}
                      />
                    )}
                    <DirectionToggle
                      value={tradeDirection}
                      onChange={setTradeDirection}
                      labels={{ got: "I got it", gave: "I gave it" }}
                    />
                  </>
                ) : (
                  <Text
                    style={{
                      color: colors.textPrimary,
                      fontWeight: "600",
                      fontSize: 14,
                    }}
                  >
                    Traded: {cardName}
                  </Text>
                )}
                <View
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    justifyContent: "space-between",
                  }}
                >
                  <Text
                    style={{
                      color: colors.textPrimary,
                      fontWeight: "700",
                      fontSize: 13,
                    }}
                  >
                    Copies
                  </Text>
                  <Stepper
                    value={tradeQuantity}
                    min={1}
                    max={THREAD_TRADE_QUANTITY_MAX}
                    onChange={setTradeQuantity}
                    label="copies"
                  />
                </View>
                <Muted>{WE_TRADED_HINT}</Muted>
                <View
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: spacing(3),
                  }}
                >
                  <AsyncButton
                    label="Mark as traded"
                    pendingLabel="Marking…"
                    onPress={markTraded}
                  />
                  <Tap onPress={closeTradeForm} hitSlop={6} accessibilityLabel="Cancel">
                    <Text
                      style={{ color: colors.accent, fontWeight: "700", fontSize: 13 }}
                    >
                      Cancel
                    </Text>
                  </Tap>
                </View>
                <ErrorLine message={tradeError} />
              </View>
            ) : null}
          </>
        )}
      </View>
      <ActionSheet
        items={menuOpen ? menuItems : null}
        onClose={() => setMenuOpen(false)}
      />
      <ReportSheet target={report} onClose={() => setReport(null)} />
    </KeyboardAvoidingView>
  );
}

/**
 * The header, Instagram's: their face, their name with the @handle
 * under it, and a tap on any of it opens their profile.
 */
function ThreadHeader({
  name,
  handle,
  playerId,
  avatarUrl,
  onOpen,
}: {
  name: string;
  handle: string | null;
  playerId: string | null;
  avatarUrl: string | null;
  onOpen?: () => void;
}) {
  const row = (
    <View style={{ flexDirection: "row", alignItems: "center", gap: spacing(2) }}>
      {playerId ? (
        <PlayerAvatar
          displayName={name}
          seed={playerId}
          avatarUrl={avatarUrl}
          size={32}
        />
      ) : null}
      <View style={{ flexShrink: 1, minWidth: 0 }}>
        <Text
          numberOfLines={1}
          style={{
            color: colors.textPrimary,
            fontSize: 16,
            fontWeight: "600",
          }}
        >
          {name}
        </Text>
        {handle ? (
          <Text numberOfLines={1} style={{ color: colors.textMuted, fontSize: 12 }}>
            @{handle}
          </Text>
        ) : null}
      </View>
    </View>
  );
  if (!onOpen) return row;
  return (
    <Tap onPress={onOpen} accessibilityLabel={`Open ${name}'s profile`}>
      {row}
    </Tap>
  );
}

/** The card a message carries, small, opening the card's page. */
function CardBubble({
  card,
  onOpen,
}: {
  card: NonNullable<LocalThreadMessage["card"]>;
  onOpen: (cardId: string) => void;
}) {
  return (
    <Tap onPress={() => onOpen(card.cardId)} accessibilityLabel={`Open ${card.name}`}>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: spacing(2),
          borderRadius: 10,
          borderWidth: 1,
          borderColor: colors.border,
          backgroundColor: colors.elevated,
          padding: spacing(2),
        }}
      >
        <View
          style={{
            width: 44,
            aspectRatio: 60 / 84,
            borderRadius: 4,
            borderWidth: 1,
            borderColor: colors.border,
            backgroundColor: colors.elevated,
            overflow: "hidden",
          }}
        >
          {card.imageUrl ? (
            <RemoteImage
              uri={card.imageUrl}
              style={{ width: "100%", height: "100%" }}
            />
          ) : null}
        </View>
        <View style={{ flexShrink: 1, minWidth: 0 }}>
          <Text
            numberOfLines={1}
            style={{ color: colors.textPrimary, fontWeight: "600", fontSize: 14 }}
          >
            {card.name}
          </Text>
          <Text numberOfLines={1} style={{ color: colors.textMuted, fontSize: 12 }}>
            {card.number}
          </Text>
        </View>
      </View>
    </Tap>
  );
}
