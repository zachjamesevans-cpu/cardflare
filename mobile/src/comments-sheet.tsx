import { Ionicons } from "@expo/vector-icons";
import { useEffect, useRef, useState } from "react";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";

import type { StackParams } from "../App";
import {
  MentionInput,
  MentionList,
  type MentionPick,
  type MentionSuggestions,
} from "./card-mention-input";
import { liveMentions, type CardMention } from "./card-mentions";
import {
  Alert,
  Animated,
  Easing,
  Keyboard,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  Text,
  type TextInput,
  useWindowDimensions,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Reanimated, {
  Easing as ReEasing,
  FadeIn,
  FadeInDown,
  FadeOut,
  LinearTransition,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";

import { ActionSheet, type ActionItem } from "./action-menu";
import {
  commentOnPost,
  deletePostComment,
  friendlyError,
  POST_COMMENT_MAX,
  type ThreadComment,
} from "./api";
import { CommentLine } from "./comment-line";
import { keepComments, loadComments, peekComments } from "./comment-cache";
import { markFeedStale } from "./feed-refresh";
import { Frosted } from "./frosted";
import { ReportSheet, type ReportTarget } from "./report-sheet";
import { colors, CONTROL_HEIGHT, gutter, radius, spacing } from "./theme";
import { Button, ErrorLine, Loading, Muted, Tap } from "./ui";

/**
 * A post's comments, in a sheet that slides up over the Feed, the way
 * Instagram does it. The founder (2026-11-28): "it takes 7 seconds just
 * to load, and it opens up an entire new page, when it should just swipe
 * up from bottom to show comments".
 *
 * It opens at once: the Feed has usually fetched the thread already
 * (comment-cache.ts), and when it has not, only the thread is asked for
 * (GET /api/v1/posts/:id/comments), not the whole post. A swipe down on
 * its top, or a tap above it, closes it. The post screen
 * (screens/flare-post.tsx) stays for shared links and notices.
 *
 * Our own sheet in a Modal rather than iOS's form sheet: inside a form
 * sheet with a set height, iOS pushed the thread's scroll view down by
 * the uncovered part of the screen, under the comment box.
 */

/* The sheet's roll as the field takes or loses the cursor: the keyboard's
   own pace. */
const ROLL = { duration: 260, easing: ReEasing.out(ReEasing.cubic) };

/* iOS's keyboard curve, near enough, over the keyboard's own duration. */
const keyboardPace = (duration?: number) => ({
  duration: duration && duration > 0 ? duration : 250,
  easing: ReEasing.bezier(0.17, 0.59, 0.4, 0.77),
});

/** How much of the screen the sheet takes. */
export const COMMENTS_SHEET = 0.75;
/* The sheet's height while typing, room for the @ card list: four 58pt
   rows and their padding, the field and its bar, and the grabber. */
const MENTION_ROOM = 4 * 58 + 8 + 16 + 84 + 32 + 58;

export function CommentsSheet({
  postId,
  onClose,
  cards = [],
}: {
  /** The post's cards: first when "@" is typed with nothing after it. */
  cards?: MentionPick[];
  /** Kept for the callers: a mention now opens its card over the comments. */
  onOpenCard?: (cardId: string, printingId: string | null) => void;
  /** Null: closed. */
  postId: string | null;
  onClose: () => void;
  /** Kept for the callers: the comments screen opens profiles itself. */
  onOpenProfile?: (playerId: string) => void;
}) {
  /*
   * The comments are a screen of their own now (2026-12-23, the founder:
   * opening a card from a comment "dismisses the comments sheet, briefly
   * exposes the original feed ... When the user dismisses card details,
   * they are returned to the feed"). As a pop-up they sat above the whole
   * app, so nothing could open over them. As the "Comments" screen the
   * card opens on top of them and closes back onto them, the conversation
   * untouched underneath. The callers still just name a post.
   */
  const navigation = useNavigation<NativeStackNavigationProp<StackParams>>();
  useEffect(() => {
    if (!postId) return;
    navigation.navigate("Comments", { postId, cards });
    onClose();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [postId]);
  return null;
}

/** The "Comments" screen (App.tsx): the sheet, with the app's navigation behind it. */
export function CommentsScreen({ postId, cards }: { postId: string; cards: MentionPick[] }) {
  const navigation = useNavigation<NativeStackNavigationProp<StackParams>>();
  return (
    <Sheet
      postId={postId}
      postCards={cards}
      onClose={() => navigation.goBack()}
      onOpenProfile={(playerId) => navigation.navigate("PlayerProfile", { playerId })}
      onOpenCard={(cardId, printingId, origin) =>
        navigation.navigate("Card", { cardId, printingId, origin: origin ?? undefined })
      }
    />
  );
}

function Sheet({
  postId,
  onClose,
  onOpenProfile,
  postCards,
  onOpenCard,
}: {
  postId: string;
  onClose: () => void;
  onOpenProfile: (playerId: string) => void;
  postCards: MentionPick[];
  onOpenCard?: (
    cardId: string,
    printingId: string | null,
    origin?: { x: number; y: number },
  ) => void;
}) {
  /*
   * A mention tapped: its card page opens straight over the comments, one
   * tap, no preview in between (2026-12-23, "one tap to inspect, one swipe
   * to return"). The keyboard goes down with it, and comes back up when the
   * card is closed if it was up when the name was tapped.
   */
  const inputRef = useRef<TextInput | null>(null);
  const reopenKeyboard = useRef(false);
  const navigation = useNavigation<NativeStackNavigationProp<StackParams>>();
  useEffect(
    () =>
      navigation.addListener("focus", () => {
        if (!reopenKeyboard.current) return;
        reopenKeyboard.current = false;
        inputRef.current?.focus();
      }),
    [navigation],
  );
  const openCard = (mention: CardMention, origin?: { x: number; y: number }) => {
    reopenKeyboard.current = keyboardHeight > 0;
    Keyboard.dismiss();
    onOpenCard?.(mention.cardId, mention.printingId, origin);
  };
  /* The comments there when the sheet opened: only ones posted after
     slide in (a new comment, 2026-12-23), not the whole thread. */
  const firstIds = useRef<Set<string> | null>(null);
  const reduceMotion = useReducedMotion();
  const { height: screenHeight } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  /* Pulled down by its top: follows the finger, closes past a third of
     its height or on a quick flick, springs back otherwise. */
  const pull = useRef(new Animated.Value(0)).current;
  const sheetHeight = Math.round(screenHeight * COMMENTS_SHEET);
  /* The comment box has the cursor: the sheet keeps room for the card
     list from then on, keyboard or not (a hardware keyboard shows none). */
  const [typing, setTyping] = useState(false);
  /* The keyboard's room under the sheet, animated with it (below). */
  const keyboardRoom = useSharedValue(0);
  /* How tall the keyboard stands, so the sheet fits above it. */
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  useEffect(() => {
    /* The room under the sheet moves with the keyboard, on iOS's own
       time and curve for it, both ways: a tracker reading the keyboard
       frame by frame left the room up as it went down, and the comment box
       jumped (2026-12-23, the founder: "it like glitches"). */
    const shown = Keyboard.addListener("keyboardWillShow", (event) => {
      keyboardRoom.value = withTiming(event.endCoordinates.height, keyboardPace(event.duration));
      setKeyboardHeight(event.endCoordinates.height);
    });
    const hidden = Keyboard.addListener("keyboardWillHide", (event) => {
      keyboardRoom.value = withTiming(0, keyboardPace(event.duration));
      setKeyboardHeight(0);
    });
    return () => {
      shown.remove();
      hidden.remove();
    };
  }, []);
  /*
   * The sheet's size and the room under it, run on the UI thread with the
   * keyboard (2026-12-23, the founder: tapping "Add a comment" made the
   * comments "teleport to the top, but really they should roll to the top
   * smoothly"). The sheet grows as the field takes the cursor and rises on
   * the keyboard as it comes up, the comments riding its top.
   */
  const opened = useSharedValue(0);
  const roomAbove = insets.top + spacing(2);
  const fitted = Math.round(screenHeight * 0.3);
  const typingRoom = Math.max(MENTION_ROOM, sheetHeight);
  const sized = useAnimatedStyle(() => {
    const room = screenHeight - roomAbove - keyboardRoom.value;
    /* Fitted to the thread when reading, a third of the screen at least
       and three quarters at most (2026-12-22); while typing, all the room
       there is, so an "@" moves nothing (2026-12-23). */
    const least = fitted + (typingRoom - fitted) * opened.value;
    return {
      minHeight: Math.min(least, room),
      maxHeight: Math.min(sheetHeight, room),
    };
  });
  const underKeyboard = useAnimatedStyle(() => ({ height: keyboardRoom.value }));
  /* The home indicator's gap under the field, gone as the keyboard covers it. */
  const footGap = spacing(3);
  const homeIndicator = insets.bottom;
  const composerFoot = useAnimatedStyle(() => ({
    paddingBottom: footGap + Math.max(0, homeIndicator - keyboardRoom.value),
  }));
  /* Slides up as it opens. */
  const enter = useRef(new Animated.Value(sheetHeight)).current;
  useEffect(() => {
    Animated.spring(enter, {
      toValue: 0,
      damping: 24,
      stiffness: 220,
      mass: 0.9,
      useNativeDriver: true,
    }).start();
  }, [enter]);
  /*
   * Closing rolls it back down the way it came up (2026-12-22, the
   * founder: "it just instantly disappears when i want it to roll down
   * same way it rolled up"), then the comments close. Once only.
   */
  const closing = useRef(false);
  const closeDown = () => {
    if (closing.current) return;
    closing.current = true;
    Keyboard.dismiss();
    Animated.timing(enter, {
      toValue: sheetHeight + 40,
      duration: 240,
      easing: Easing.in(Easing.cubic),
      useNativeDriver: true,
    }).start(() => onClose());
  };
  const grab = useRef(
    PanResponder.create({
      /* The top of the sheet is only a handle: it takes the touch at once. */
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: (_e, g) => g.dy > 6 && Math.abs(g.dy) > Math.abs(g.dx),
      onPanResponderMove: (_e, g) => pull.setValue(Math.max(0, g.dy)),
      onPanResponderRelease: (_e, g) => {
        if (g.dy > sheetHeight / 3 || g.vy > 1.2) closeDown();
        else Animated.spring(pull, { toValue: 0, useNativeDriver: true }).start();
      },
      onPanResponderTerminate: () =>
        Animated.spring(pull, { toValue: 0, useNativeDriver: true }).start(),
    }),
  ).current;
  const [thread, setThread] = useState<ThreadComment[] | null>(() => peekComments(postId));
  const [loadError, setLoadError] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  /*
   * An "@" being typed: the card list takes the comments' place in the
   * same room, the way Instagram does it (2026-12-23). The comments stay
   * mounted underneath, so they come back where they were scrolled to.
   * A query with a space that finds nothing is just words again ("meet
   * @ 5"), and the comments come back.
   */
  const [suggestions, setSuggestions] = useState<MentionSuggestions | null>(null);
  const mentionMode =
    suggestions !== null &&
    (suggestions.picks.length > 0 || suggestions.searching || !/\s/.test(suggestions.query.trim()));
  const [error, setError] = useState<string | null>(null);
  const [menu, setMenu] = useState<ThreadComment | null>(null);
  const [report, setReport] = useState<ReportTarget | null>(null);
  const [attempt, setAttempt] = useState(0);

  /* Always asked again, quietly: what was kept draws first. */
  useEffect(() => {
    let live = true;
    loadComments(postId)
      .then((fresh) => {
        if (live) {
          setThread(fresh);
          setLoadError(null);
        }
      })
      .catch((caught) => {
        if (live) setLoadError(`Couldn't load comments. ${friendlyError(caught)}`);
      });
    return () => {
      live = false;
    };
  }, [postId, attempt]);

  const change = (next: ThreadComment[]) => {
    setThread(next);
    keepComments(postId, next);
    /* The Feed's count is the server's: read again when it shows. */
    markFeedStale();
  };

  /* The thread as last read or changed, not as it was at the tap: a fresh
     read may have landed while the server answered (comment-cache.ts). */
  const latest = () => peekComments(postId) ?? thread ?? [];

  /* Cards mentioned in the draft (card-mentions.ts), in text order. */
  const [draftMentions, setDraftMentions] = useState<CardMention[]>([]);
  const send = async () => {
    const body = draft.trim();
    if (!body) return;
    setError(null);
    try {
      const { comment } = await commentOnPost(postId, body, liveMentions(body, draftMentions));
      /* Only what was sent is cleared: words typed while it went stay. */
      setDraft((now) => (now === draft ? "" : now));
      setDraftMentions([]);
      change([
        ...latest().filter((row) => row.id !== comment.id),
        { ...comment, mine: true, deletable: true },
      ]);
    } catch (caught) {
      setError(`That did not post. ${friendlyError(caught)}`);
    }
  };

  const remove = (comment: ThreadComment) => {
    Alert.alert("Delete this comment?", "It is gone for everyone.", [
      { text: "Keep", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: () => {
          setError(null);
          void deletePostComment(postId, comment.id)
            .then(() => change(latest().filter((row) => row.id !== comment.id)))
            .catch(() => setError("Could not delete that. Try again in a moment."));
        },
      },
    ]);
  };

  const actions = (comment: ThreadComment): ActionItem[] | null => {
    const items: ActionItem[] = [
      ...(comment.mine
        ? []
        : [
            {
              key: "report",
              label: "Report",
              icon: "flag-outline" as const,
              onPress: () => setReport({ kind: "comment", targetId: comment.id }),
            },
          ]),
      ...(comment.deletable
        ? [
            {
              key: "delete",
              label: "Delete",
              icon: "trash-outline" as const,
              onPress: () => remove(comment),
            },
          ]
        : []),
    ];
    return items.length > 0 ? items : null;
  };

  return (
    <View
      /* Under the status bar at most, and above the keyboard: the space
         under the sheet follows the keyboard frame by frame (below). */
      style={{ flex: 1, justifyContent: "flex-end", paddingTop: insets.top + spacing(2) }}
    >
      {/* Above the sheet: the Feed, dimmed; a tap there closes. */}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Close comments"
        /* With the keyboard up, the first tap above only puts it away;
           with it down, a tap above closes the comments. */
        onPress={() => (keyboardHeight > 0 ? Keyboard.dismiss() : closeDown())}
        style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }}
      >
        {/* The dim, as deep as the sheet is up: it darkens as the sheet
            rises and lifts as it rolls down or is pulled away. */}
        <Animated.View
          pointerEvents="none"
          style={{
            flex: 1,
            backgroundColor: "rgba(0,0,0,0.35)",
            opacity: Animated.add(enter, pull).interpolate({
              inputRange: [0, sheetHeight],
              outputRange: [1, 0],
              extrapolate: "clamp",
            }),
          }}
        />
      </Pressable>
      <Animated.View
        style={{
          borderTopLeftRadius: 22,
          borderTopRightRadius: 22,
          overflow: "hidden",
          transform: [{ translateY: Animated.add(enter, pull) }],
        }}
      >
      {/* The glass covers the whole sheet, the keyboard's room under it
          too, so the keyboard's rounded corners show green glass behind
          them, not black (2026-12-23). */}
      <Frosted />
      <Reanimated.View style={sized}>
      {/* The grabber and the title: the part that pulls the sheet down. */}
      {/* The grabber and a centred "Comments" (2026-12-23, the Instagram
          sheet the founder asked to follow). */}
      <View
        {...grab.panHandlers}
        onTouchStart={() => {
          if (keyboardHeight > 0) Keyboard.dismiss();
        }}
        accessible
        accessibilityRole="header"
        accessibilityLabel="Comments"
        style={{ alignItems: "center", paddingTop: spacing(2), paddingBottom: spacing(3), gap: spacing(3) }}
      >
        <View style={{ width: 36, height: 5, borderRadius: 3, backgroundColor: colors.textMuted, opacity: 0.6 }} />
        <Text style={{ color: colors.textPrimary, fontSize: 15, fontWeight: "700" }}>Comments</Text>
      </View>

      {/* The room between the title and the field: the comments, or the
          card list over them while an "@" is typed. */}
      <View style={{ flexGrow: typing || keyboardHeight > 0 ? 1 : 0, flexShrink: 1 }}>

      <ScrollView
        /* While typing, the comments take the extra room the sheet keeps
           for the card list, so the field stays at the foot and the list
           opens into that room above it. */
        style={{
          flexGrow: typing || keyboardHeight > 0 ? 1 : 0,
          flexShrink: 1,
          opacity: mentionMode ? 0 : 1,
        }}
        /* Hidden under the card list, never unmounted: back where it was. */
        accessibilityElementsHidden={mentionMode}
        pointerEvents={mentionMode ? "none" : "auto"}
        contentContainerStyle={{
          flexGrow: 1,
          paddingHorizontal: gutter,
          paddingBottom: spacing(4),
        }}
        keyboardShouldPersistTaps="handled"
        /* A touch on the thread, or a drag of it, puts the keyboard away
           and the sheet settles back down (2026-12-22, the founder: it
           "doesn't roll back down when u tap out of it"). */
        keyboardDismissMode="on-drag"
      >
        {/* A tap on the thread puts the keyboard away, but a tap on a card
            name does not (2026-12-23): the name takes its own press first,
            so the keyboard, the sheet and the draft stay exactly where they
            are while its card is looked at. */}
        <Pressable
          onPress={() => {
            if (keyboardHeight > 0) Keyboard.dismiss();
          }}
          accessible={false}
          style={{
            flexGrow: 1,
            gap: spacing(2),
            /* The comments start at the top, under the title, typing or
               not, the way Instagram lays them out (2026-12-23). */
            justifyContent: "flex-start",
          }}
        >
        {thread === null ? (
          loadError ? (
            <View style={{ gap: spacing(2), paddingTop: spacing(6), alignItems: "center" }}>
              <Muted>{loadError}</Muted>
              <Button
                label="Try again"
                variant="secondary"
                onPress={() => setAttempt((n) => n + 1)}
              />
            </View>
          ) : (
            <View style={{ paddingTop: spacing(8) }}>
              <Loading label="Loading comments" />
            </View>
          )
        ) : thread.length === 0 ? (
          <View style={{ paddingTop: spacing(8), alignItems: "center" }}>
            <Muted>Nothing here yet. Say something.</Muted>
          </View>
        ) : (
          thread.map((comment) => {
            if (!firstIds.current) firstIds.current = new Set(thread.map((each) => each.id));
            const fresh = !firstIds.current.has(comment.id);
            return (
              <Reanimated.View
                key={comment.id}
                entering={fresh && !reduceMotion ? FadeInDown.springify().damping(22).stiffness(240) : undefined}
                layout={reduceMotion ? undefined : LinearTransition.duration(220)}
              >
                <CommentLine
                  comment={comment}
                  onOpenCard={openCard}
                  onOpenProfile={() => onOpenProfile(comment.playerId)}
                  onMenu={actions(comment) ? () => setMenu(comment) : null}
                />
              </Reanimated.View>
            );
          })
        )}
        </Pressable>
      </ScrollView>
      {mentionMode && suggestions ? (
        <Reanimated.View
          entering={reduceMotion ? undefined : FadeIn.duration(100)}
          exiting={reduceMotion ? undefined : FadeOut.duration(80)}
          /* No fill of its own: the sheet's frosted glass shows through,
             the same as behind the comments (2026-12-23, the founder:
             "needs to match the exact opacity / color of the comments
             background"). The comments are hidden under it instead. */
          style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }}
        >
          <MentionList suggestions={suggestions} />
        </Reanimated.View>
      ) : null}
      </View>

      <Reanimated.View
        style={[
          {
            paddingHorizontal: gutter,
            paddingTop: spacing(3),
            gap: spacing(2),
            borderTopWidth: 1,
            borderTopColor: colors.border,
          },
          composerFoot,
        ]}
      >
        <View style={{ flexDirection: "row", alignItems: "flex-end", gap: spacing(2) }}>
          <View style={{ flex: 1 }}>
            <MentionInput
              value={draft}
              onChangeText={setDraft}
              mentions={draftMentions}
              onMentions={setDraftMentions}
              context={postCards}
              inputRef={inputRef}
              onSuggestions={setSuggestions}
              onFocus={() => {
                opened.value = withTiming(1, ROLL);
                setTyping(true);
              }}
              onBlur={() => {
                opened.value = withTiming(0, ROLL);
                setTyping(false);
              }}
              multiline
              maxLength={POST_COMMENT_MAX}
              placeholder="Add a comment"
              /* On the sheet's own frosted green, a grey outline
                 (2026-12-22): no black box of its own. */
              style={{ backgroundColor: "transparent", borderColor: colors.borderStrong }}
            />
          </View>
          {/* The send arrow, only once there is something to send
              (2026-12-22, the founder: "on instagram when u type the
              comment, that's when the post button pops up ... just an
              upwards arrow"). */}
          {/* Always there, muted while there is nothing to send, so the
              field never changes width as the first letter goes in
              (2026-12-23). */}
          <SendArrow onPress={send} disabled={draft.trim().length === 0} />
        </View>
        <ErrorLine message={error} />
      </Reanimated.View>

      </Reanimated.View>
      {/* The keyboard's room, growing and shrinking with it frame by
          frame, so the sheet rides up on it rather than jumping. Part of
          the sheet, on its glass. */}
      <Reanimated.View style={underKeyboard} />
      </Animated.View>

      <ActionSheet items={menu ? actions(menu) : null} onClose={() => setMenu(null)} />
      <ReportSheet target={report} onClose={() => setReport(null)} />
    </View>
  );
}

/** A lime up-arrow that sends; dimmed while it does, never twice. */
function SendArrow({ onPress, disabled = false }: { onPress: () => Promise<void>; disabled?: boolean }) {
  const [busy, setBusy] = useState(false);
  return (
    <Animated.View>
      <Tap
        onPress={async () => {
          if (busy) return;
          setBusy(true);
          try {
            await onPress();
          } finally {
            setBusy(false);
          }
        }}
        disabled={busy || disabled}
        accessibilityRole="button"
        accessibilityState={{ disabled: busy || disabled }}
        accessibilityLabel="Post comment"
        hitSlop={6}
        style={{
          /* The field's own height and corners (ui.tsx `input`: 48pt,
             radius.control), bottom-aligned with it, so the two read
             as one bar (2026-12-22). */
          width: CONTROL_HEIGHT,
          height: CONTROL_HEIGHT,
          borderRadius: radius.control,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: disabled ? "rgba(255,255,255,0.08)" : colors.accent,
          opacity: busy ? 0.5 : 1,
        }}
      >
        <Ionicons
          name="arrow-up"
          size={22}
          color={disabled ? colors.textMuted : colors.accentContrast}
        />
      </Tap>
    </Animated.View>
  );
}
