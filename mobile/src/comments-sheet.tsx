import { useEffect, useRef, useState } from "react";
import { MentionInput, MentionPreview, type MentionPick } from "./card-mention-input";
import { liveMentions, type CardMention } from "./card-mentions";
import {
  Alert,
  Animated,
  KeyboardAvoidingView,
  Modal,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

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
import { colors, gutter, spacing } from "./theme";
import { AsyncButton, Button, ErrorLine, Input, Loading, Muted } from "./ui";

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

/** How much of the screen the sheet takes. */
export const COMMENTS_SHEET = 0.75;

export function CommentsSheet({
  postId,
  onClose,
  onOpenProfile,
  cards = [],
  onOpenCard,
}: {
  /** The post's cards: first when "@" is typed with nothing after it. */
  cards?: MentionPick[];
  /** A mention's View card: the sheet closes, then the card page opens. */
  onOpenCard?: (cardId: string, printingId: string | null) => void;
  /** Null: closed. */
  postId: string | null;
  onClose: () => void;
  /** A face tapped: the sheet closes first. */
  onOpenProfile: (playerId: string) => void;
}) {
  return (
    <Modal
      visible={postId !== null}
      transparent
      /* Faded in, with the panel sliding up on its own (below), so the
         keyboard avoider measures a screen that is standing still. */
      animationType="fade"
      onRequestClose={onClose}
    >
      {postId ? (
        <Sheet
          key={postId}
          postId={postId}
          onClose={onClose}
          onOpenProfile={(playerId) => {
            onClose();
            onOpenProfile(playerId);
          }}
          postCards={cards}
          onOpenCard={
            onOpenCard
              ? (cardId, printingId) => {
                  onClose();
                  onOpenCard(cardId, printingId);
                }
              : undefined
          }
        />
      ) : null}
    </Modal>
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
  onOpenCard?: (cardId: string, printingId: string | null) => void;
}) {
  /* A mention tapped: its card over the comments, the draft kept. */
  const [peek, setPeek] = useState<CardMention | null>(null);
  const { height: screenHeight } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  /* Pulled down by its top: follows the finger, closes past a third of
     its height or on a quick flick, springs back otherwise. */
  const pull = useRef(new Animated.Value(0)).current;
  const sheetHeight = Math.round(screenHeight * COMMENTS_SHEET);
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
  const grab = useRef(
    PanResponder.create({
      /* The top of the sheet is only a handle: it takes the touch at once. */
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: (_e, g) => g.dy > 6 && Math.abs(g.dy) > Math.abs(g.dx),
      onPanResponderMove: (_e, g) => pull.setValue(Math.max(0, g.dy)),
      onPanResponderRelease: (_e, g) => {
        if (g.dy > sheetHeight / 3 || g.vy > 1.2) onClose();
        else Animated.spring(pull, { toValue: 0, useNativeDriver: true }).start();
      },
      onPanResponderTerminate: () =>
        Animated.spring(pull, { toValue: 0, useNativeDriver: true }).start(),
    }),
  ).current;
  const [thread, setThread] = useState<ThreadComment[] | null>(() => peekComments(postId));
  const [loadError, setLoadError] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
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
    <KeyboardAvoidingView
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      /* Under the status bar at most, and above the keyboard: with the
         keyboard up the sheet shrinks to what is left, and the thread
         scrolls in that. */
      style={{ flex: 1, justifyContent: "flex-end", paddingTop: insets.top + spacing(2) }}
    >
      {/* Above the sheet: the Feed, dimmed; a tap there closes. */}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Close comments"
        onPress={onClose}
        style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "rgba(0,0,0,0.35)" }}
      />
      <Animated.View
        style={{
          height: sheetHeight,
          maxHeight: "100%",
          borderTopLeftRadius: 22,
          borderTopRightRadius: 22,
          overflow: "hidden",
          transform: [{ translateY: Animated.add(enter, pull) }],
        }}
      >
      <Frosted />
      {/* The grabber and the title: the part that pulls the sheet down. */}
      <View {...grab.panHandlers} style={{ alignItems: "center", paddingTop: spacing(2) }}>
        <View style={{ width: 36, height: 5, borderRadius: 3, backgroundColor: colors.textMuted, opacity: 0.6 }} />
      <Text
        accessibilityRole="header"
        style={{
          color: colors.textPrimary,
          fontSize: 16,
          fontWeight: "700",
          textAlign: "center",
          paddingTop: spacing(3),
          paddingBottom: spacing(3),
        }}
      >
        Comments
      </Text>
      </View>

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{
          paddingHorizontal: gutter,
          paddingBottom: spacing(4),
          gap: spacing(2),
        }}
        keyboardShouldPersistTaps="handled"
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
          thread.map((comment) => (
            <CommentLine
              key={comment.id}
              comment={comment}
              onOpenCard={setPeek}
              onOpenProfile={() => onOpenProfile(comment.playerId)}
              onMenu={actions(comment) ? () => setMenu(comment) : null}
            />
          ))
        )}
      </ScrollView>

      <View
        style={{
          paddingHorizontal: gutter,
          paddingTop: spacing(3),
          paddingBottom: spacing(3) + insets.bottom,
          gap: spacing(2),
          borderTopWidth: 1,
          borderTopColor: colors.border,
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "flex-end", gap: spacing(2) }}>
          <View style={{ flex: 1 }}>
            <MentionInput
              value={draft}
              onChangeText={setDraft}
              mentions={draftMentions}
              onMentions={setDraftMentions}
              context={postCards}
              multiline
              maxLength={POST_COMMENT_MAX}
              placeholder="Add a comment"
            />
          </View>
          <AsyncButton label="Post" pendingLabel="Posting…" onPress={send} />
        </View>
        <ErrorLine message={error} />
      </View>

      </Animated.View>

      <MentionPreview
        mention={peek}
        onClose={() => setPeek(null)}
        onOpenCard={(mention) => {
          setPeek(null);
          onOpenCard?.(mention.cardId, mention.printingId);
        }}
      />
      <ActionSheet items={menu ? actions(menu) : null} onClose={() => setMenu(null)} />
      <ReportSheet target={report} onClose={() => setReport(null)} />
    </KeyboardAvoidingView>
  );
}
