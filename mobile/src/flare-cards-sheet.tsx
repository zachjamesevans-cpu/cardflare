import { Ionicons } from "@expo/vector-icons";
import { HAVE_IT_COPY } from "./offer-message";
import { useEffect, useRef, useState } from "react";
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { SheetBackdrop } from "./action-menu";
import { SwipeToClose } from "./sheet-swipe";
import { getPost, type FeedCard } from "./api";
import { copiesOf, remainingOf } from "./flare-deck-pager";
import { availableLabel, cardsLabel, GONE_LABEL, printingLabel } from "./flare-copy";
import { reviewLabel, selectionSummary, wantsLine } from "./offer-copy";
import { OfferReviewSheet } from "./offer-review-sheet";
import { RemoteImage } from "./remote-image";
import { Stepper } from "./stepper";
import { colors, radius, spacing } from "./theme";
import { Button, Muted, SheetClose, Tap, Title, type ZoomPicks } from "./ui";

/**
 * The post a sheet is about: enough to list its cards and to offer on
 * them. Built from a Feed item or from the post's own screen, which
 * carry the same cards under different names.
 */
export interface FlareSheetPost {
  postId: string;
  posterName: string;
  direction: "want" | "showcase";
  yours: boolean;
  completed: boolean;
  cards: FeedCard[];
  /** Cards on the whole post, when the Feed's rail carried fewer. */
  total?: number;
}

/**
 * Every card on a Flare, in a sheet from the bottom.
 *
 * "View all 3" (and "See all 3 cards" on the carousel) opens it to
 * read; "I have these" opens it to pick. The two are one sheet because
 * the second is the first with a toggle on every row, reading
 * "I have this card" and then "Added to your offer" with the check,
 * how many, then "Review offer · N cards" into the review
 * (`OfferReviewSheet`, the same one the card viewer opens), where the
 * note and the one "Send offer" live. The same words as the viewer and
 * the hunt page, on purpose: the audit found "two wordings for one
 * action". The offer goes as ONE call with every card in it, so the
 * poster gets one line in the thread and not three.
 *
 * THE ROWS DO NOT JUMP. Every row reserves its stepper's space, drawn
 * disabled and dimmed until the row is ticked, so ticking one changes
 * nothing below it: the audit, "ticking a card expands a stepper and
 * pushes the rows down, so my next tap missed." The review button is
 * drawn from the start too, disabled until something is in.
 *
 * Owners, showcase posts and finished hunts get the list and nothing
 * to press: there is nothing to offer on any of them.
 *
 * THE SHEET KEEPS NO PICKS OF ITS OWN. They are the post's, handed in
 * as `picks` and written back through `onPicks`, the same store the
 * card viewer and the "N in your offer · Review" line read, so a card
 * ticked here is ticked there and the other way round. A pick is keyed
 * by flareId, as the viewer keys it. Opening the sheet on a post that
 * already has picks opens it picking, so they are in sight.
 */
export function FlareCardsSheet({
  open,
  picks,
  onPicks,
  onClose,
  onChanged,
}: {
  open: (FlareSheetPost & { mode: "view" | "offer" }) | null;
  /** The open post's offer in progress, flareId -> copies. */
  picks: ZoomPicks;
  onPicks: (next: ZoomPicks) => void;
  onClose: () => void;
  /** An offer landed; the list behind the sheet should re-read. */
  onChanged?: () => void;
}) {
  const insets = useSafeAreaInsets();
  const [selecting, setSelecting] = useState(false);
  const [reviewing, setReviewing] = useState(false);
  /*
   * EVERY CARD, NOT THE RAIL'S. The Feed ships a post's first twenty
   * cards; "View all 30" over a list of twenty was the count lying.
   * When the post has more than it carried, the whole post is read once
   * on opening and the list is the post's own. The website's sheet does
   * the same.
   */
  const [fullCards, setFullCards] = useState<{
    postId: string;
    cards: FeedCard[];
  } | null>(null);
  const partial = open ? (open.total ?? 0) > open.cards.length : false;
  const openPostId = open?.postId ?? null;
  useEffect(() => {
    if (!openPostId || !partial || fullCards?.postId === openPostId) return;
    let live = true;
    getPost(openPostId)
      .then(({ post }) => {
        if (live) setFullCards({ postId: openPostId, cards: post.cards });
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [openPostId, partial, fullCards]);

  /* The picks as they stand, for the moment of opening only: a tick
     afterwards must not flip the mode under the person's thumb. */
  const picksAtOpen = useRef(picks);
  picksAtOpen.current = picks;

  /* A fresh open starts in the mode it was opened in, or picking when
     the post already has picks, with nothing in review; the picks are
     the post's and come along as they are. */
  useEffect(() => {
    if (!open) return;
    setSelecting(open.mode === "offer" || Object.keys(picksAtOpen.current).length > 0);
    setReviewing(false);
  }, [open]);

  if (!open) return null;

  const cards =
    fullCards && fullCards.postId === open.postId ? fullCards.cards : open.cards;

  const canOffer = !open.yours && open.direction === "want" && !open.completed;
  const offerable = (card: FeedCard) =>
    canOffer &&
    Boolean(card.flareId) &&
    card.state !== "found" &&
    remainingOf(card) > 0;
  const picked = picks;
  const setPick = (key: string, quantity: number) => {
    const next = { ...picks };
    if (quantity <= 0) delete next[key];
    else next[key] = quantity;
    onPicks(next);
  };
  const chosen = cards.filter((card) => card.flareId && picked[card.flareId]);
  const copies = chosen.reduce(
    (sum, card) => sum + (picked[card.flareId ?? ""] ?? 0),
    0,
  );

  /* The review takes the sheet's place: one panel at a time, and "Back"
     brings the list, with its ticks, straight back. */
  if (reviewing) {
    return (
      <OfferReviewSheet
        postId={open.postId}
        addFromBinders
        posterName={open.posterName}
        lines={chosen.map((card) => ({
          flareId: card.flareId ?? "",
          name: card.cardName,
          imageUrl: card.imageUrl,
          printingLabel: card.printingLabel,
          quantity: picked[card.flareId ?? ""] ?? 1,
          max: remainingOf(card),
        }))}
        onChange={setPick}
        /* Sent: the post's picks are spent, and the list behind re-reads. */
        onSent={() => {
          onPicks({});
          onChanged?.();
        }}
        onBack={() => setReviewing(false)}
        onClose={onClose}
      />
    );
  }

  return (
    /* Fade, not slide: a sliding Modal carries its backdrop up with it,
       which was the black wall the founder saw. The blur fades in
       behind and the panel with it. */
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <SheetBackdrop />
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <Pressable onPress={onClose} style={{ flex: 1, justifyContent: "flex-end" }}>
          {/* Left edge or a pull down from the title row closes it
              (src/sheet-swipe.tsx), and it claims its own taps. */}
          <SwipeToClose
            onClose={onClose}
            style={{
              backgroundColor: colors.surface,
              borderTopLeftRadius: radius.panel,
              borderTopRightRadius: radius.panel,
              borderWidth: 1,
              borderColor: colors.border,
              padding: spacing(4),
              paddingBottom: spacing(4) + insets.bottom,
              gap: spacing(3),
              maxHeight: "88%",
            }}
          >
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                gap: spacing(2),
              }}
            >
              <Title>
                {selecting
                  ? "What do you have?"
                  : `${cardsLabel(Math.max(cards.length, open.total ?? 0))}`}
              </Title>
              <SheetClose onPress={onClose} />
            </View>

            <>
              <ScrollView
                style={{ flexGrow: 0 }}
                keyboardDismissMode="on-drag"
                contentContainerStyle={{ gap: spacing(2) }}
              >
                {cards.map((card) => {
                  const key = card.flareId ?? card.cardId;
                  const count = picked[key] ?? 0;
                  const remaining = remainingOf(card);
                  const can = selecting && offerable(card);
                  return (
                    /* The art fills the left of the row, top to bottom;
                       everything else is one left-aligned column beside
                       it. The founder, on the first cut: "the card would
                       be larger in view, and take up the whole left side
                       of the panel. No text below it, and only text to
                       the right and everything aligned." */
                    <View
                      key={card.cardId}
                      style={{
                        flexDirection: "row",
                        alignItems: "stretch",
                        gap: spacing(3),
                        borderRadius: radius.control,
                        borderWidth: 1,
                        borderColor: count > 0 ? colors.accent : colors.border,
                        backgroundColor: colors.elevated,
                        padding: spacing(3),
                        opacity: selecting && !can ? 0.6 : 1,
                      }}
                    >
                      <View
                        style={{
                          width: 88,
                          height: 123,
                          flexShrink: 0,
                          borderRadius: 8,
                          borderWidth: 1,
                          borderColor: colors.border,
                          overflow: "hidden",
                          backgroundColor: colors.surface,
                        }}
                      >
                        <RemoteImage
                          uri={card.imageUrl}
                          style={{ width: "100%", height: "100%" }}
                        />
                      </View>
                      <View style={{ flex: 1, minWidth: 0, gap: spacing(1.5) }}>
                        <Text
                          numberOfLines={1}
                          style={{
                            color: colors.textPrimary,
                            fontWeight: "600",
                            fontSize: 14,
                          }}
                        >
                          {card.cardName}
                        </Text>
                        {/* One meta line: the printing, a middle dot, the
                            want line in the accent. */}
                        <Text
                          numberOfLines={1}
                          style={{ color: colors.textMuted, fontSize: 12 }}
                        >
                          {printingLabel(card.printingLabel)}
                          {" · "}
                          <Text
                            style={{
                              color:
                                remaining === 0 && open.direction === "want"
                                  ? colors.textMuted
                                  : colors.accent,
                              fontWeight: "600",
                            }}
                          >
                            {open.direction === "showcase"
                              ? card.state === "found"
                                ? GONE_LABEL
                                : availableLabel(copiesOf(card))
                              : wantsLine(copiesOf(card), remaining)}
                          </Text>
                        </Text>
                        {card.youOffered ? (
                          <Text style={{ color: colors.textSecondary, fontSize: 12 }}>
                            {HAVE_IT_COPY.sentTag}
                          </Text>
                        ) : null}
                        {can ? (
                          <>
                            {/* The toggle fills the column's width. */}
                            <Tap
                              onPress={() => setPick(key, count > 0 ? 0 : 1)}
                              accessibilityLabel={
                                count > 0
                                  ? `Remove ${card.cardName} from your offer`
                                  : `Add ${card.cardName} to your offer`
                              }
                              style={{
                                alignSelf: "stretch",
                                flexDirection: "row",
                                alignItems: "center",
                                justifyContent: "center",
                                gap: 4,
                                borderRadius: 999,
                                borderWidth: 1,
                                borderColor:
                                  count > 0 ? colors.accent : colors.borderStrong,
                                backgroundColor:
                                  count > 0 ? colors.accent : "transparent",
                                paddingHorizontal: spacing(2.5),
                                paddingVertical: 6,
                              }}
                            >
                              {count > 0 ? (
                                <Ionicons
                                  name="checkmark"
                                  size={12}
                                  color={colors.accentContrast}
                                />
                              ) : null}
                              <Text
                                style={{
                                  color:
                                    count > 0
                                      ? colors.accentContrast
                                      : colors.textSecondary,
                                  fontSize: 12,
                                  fontWeight: "700",
                                }}
                              >
                                {count > 0 ? HAVE_IT_COPY.added : HAVE_IT_COPY.button}
                              </Text>
                            </Tap>
                            {/* Under it, left-aligned. Always here, disabled
                                until the row is ticked, so the rows below
                                never move. */}
                            <View style={{ alignSelf: "flex-start" }}>
                              <Stepper
                                value={count > 0 ? count : 1}
                                min={1}
                                max={remaining}
                                disabled={count === 0}
                                onChange={(value) => setPick(key, value)}
                                label={`copies of ${card.cardName} you have`}
                              />
                            </View>
                          </>
                        ) : null}
                      </View>
                    </View>
                  );
                })}
              </ScrollView>

              {selecting ? (
                <View style={{ gap: spacing(2) }}>
                  <Text
                    style={{
                      color: colors.textPrimary,
                      fontSize: 13,
                      fontWeight: "600",
                    }}
                  >
                    {chosen.length > 0
                      ? selectionSummary(chosen.length, copies)
                      : "Pick the cards you have."}
                  </Text>
                  {/* The accent as soon as one card is in; drawn disabled
                      and dimmed before that, so its space is reserved. */}
                  <View style={{ opacity: chosen.length > 0 ? 1 : 0.45 }}>
                    <Button
                      label={reviewLabel(chosen.length)}
                      disabled={chosen.length === 0}
                      onPress={() => setReviewing(true)}
                    />
                  </View>
                </View>
              ) : canOffer ? (
                <Button
                  label={offerLabel(cards.length)}
                  onPress={() => setSelecting(true)}
                />
              ) : open.completed && open.direction === "want" ? (
                <Muted>All found. Nothing left to offer on.</Muted>
              ) : null}
            </>
          </SwipeToClose>
        </Pressable>
      </KeyboardAvoidingView>
    </Modal>
  );
}

/**
 * The sheet's pick button. It was "Offer cards", which read like
 * posting a listing of your own; it now speaks the way each row's
 * toggle does ("I have this card").
 */
function offerLabel(cardCount: number): string {
  return cardCount === 1 ? "I have it" : "I have these";
}
