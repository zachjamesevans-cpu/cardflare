import * as Haptics from "expo-haptics";
import { MentionText } from "./card-mention-input";
import type { CardMention } from "./card-mentions";
import { Pressable, Text, View } from "react-native";

import { DotsButton } from "./action-menu";
import type { PostComment } from "./api";
import { PlayerAvatar } from "./player-avatar";
import { colors, radius, spacing } from "./theme";
import { Tap } from "./ui";

/**
 * One line of a post's thread: the face, the name, an OFFER tag when it
 * is an offer, the words, and a "⋯". Hold it for its menu (Report, or
 * Delete when it is yours or on your post), the way Instagram does; the
 * "⋯" stays beside it for anyone who does not know to hold, and
 * VoiceOver offers the same as a named action. The post screen and the
 * comments sheet draw the same line.
 */
export function CommentLine({
  comment,
  onOpenProfile,
  onMenu,
  onOpenCard,
}: {
  /** A card mention tapped (card-mentions experiment). */
  onOpenCard?: (mention: CardMention, origin?: { x: number; y: number }) => void;
  comment: PostComment;
  onOpenProfile: () => void;
  /** Null when there is nothing to offer. */
  onMenu: (() => void) | null;
}) {
  return (
    <Pressable
      onLongPress={
        onMenu
          ? () => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
              onMenu();
            }
          : undefined
      }
      delayLongPress={350}
      accessibilityActions={onMenu ? [{ name: "menu", label: "More options" }] : []}
      onAccessibilityAction={() => onMenu?.()}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "flex-start",
        gap: spacing(2.5),
        marginHorizontal: -spacing(1.5),
        paddingHorizontal: spacing(1.5),
        paddingVertical: spacing(1),
        borderRadius: radius.control,
        backgroundColor: pressed ? colors.elevated : "transparent",
      })}
    >
      <Tap onPress={onOpenProfile} accessibilityLabel={`${comment.displayName}'s profile`}>
        <PlayerAvatar
          displayName={comment.displayName}
          seed={comment.playerId}
          avatarUrl={comment.avatarUrl}
          frame={comment.frame}
          ring={comment.ring}
          size={32}
        />
      </Tap>
      <View style={{ flex: 1, gap: 2 }}>
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            flexWrap: "wrap",
            gap: spacing(1.5),
          }}
        >
          <Text style={{ color: colors.textPrimary, fontWeight: "700", fontSize: 14 }}>
            {comment.displayName}
          </Text>
          {comment.kind === "offer" ? (
            /* The OFFER line: a hand up on a named card. */
            <View
              style={{
                borderRadius: radius.control,
                borderWidth: 1,
                borderColor: colors.accentMuted,
                backgroundColor: colors.elevated,
                paddingHorizontal: spacing(2),
                paddingVertical: 1,
              }}
            >
              <Text
                maxFontSizeMultiplier={1.3}
                style={{
                  color: colors.accent,
                  fontSize: 11,
                  fontWeight: "700",
                  letterSpacing: 0.5,
                }}
              >
                {(comment.cardName ? `Offered ${comment.cardName}` : "Offered it").toUpperCase()}
              </Text>
            </View>
          ) : null}
        </View>
        <MentionText
          text={comment.body}
          mentions={comment.mentions}
          onOpenCard={onOpenCard}
          style={{ color: colors.textPrimary, fontSize: 15 }}
        />
      </View>
      <DotsButton onPress={onMenu} label="More about this comment" />
    </Pressable>
  );
}
