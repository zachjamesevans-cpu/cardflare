import { Ionicons } from "@expo/vector-icons";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import * as Haptics from "expo-haptics";
import { useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, Text, View } from "react-native";
import { useHeaderHeight } from "@react-navigation/elements";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import type { StackParams } from "../../App";
import { ApiError, createThreadOffer } from "../api";
import {
  lineOf,
  offerSent,
  pickInto,
  removePick,
  setPickQuantity,
  useChatPick,
  type PickedCard,
  type PickTarget,
} from "../chat-pick";
import { BINDER_OFFER_COPY } from "../binder-offer-copy";
import { CardRail, STRIP_TILE } from "../flare-deck-pager";
import { REMOVE_FROM_OFFER } from "../offer-message";
import { QuantityBadge } from "../quantity-badge";
import { Stepper } from "../stepper";
import { colors, gutter, spacing } from "../theme";
import {
  ADD_TO_SIDE,
  GIVE_NOT_YOURS,
  OFFER_NEEDS_A_CARD,
  SEND_OFFER,
  SIDE_EMPTY_GET,
  SIDE_EMPTY_GIVE,
  YOU_GET,
  YOU_GIVE,
} from "../trade-offer-copy";
import {
  AsyncButton,
  CardImage,
  ErrorLine,
  Input,
  Muted,
  OfferCardViewer,
  Tap,
} from "../ui";

/**
 * REVIEW OFFER, BOTH SIDES (2026-12-03).
 *
 * The founder: an offer says who gets what. Two labelled rows, "You
 * give" and "You get", each the review's own row of compact cards (the
 * Feed strip's rail, as the one-sided review has had since build 122),
 * a tap opening the full card view with "Remove from offer". Each side
 * has its Add: "You give" opens your binders and nothing else; "You
 * get" opens their binders and Flares, then the whole catalogue. One
 * side may be empty (give-only is the old offer, get-only a request);
 * both empty and Send is off, with a line saying why.
 *
 * The website's review in the conversation is the same sheet.
 */
export function OfferDraftScreen({
  threadId,
  otherId,
  otherName,
}: {
  threadId: string;
  otherId: string | null;
  otherName: string | null;
}) {
  const navigation = useNavigation<NativeStackNavigationProp<StackParams>>();
  const insets = useSafeAreaInsets();
  const headerHeight = useHeaderHeight();
  const picks = useChatPick();
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [viewing, setViewing] = useState<{ side: PickTarget; index: number } | null>(
    null,
  );
  const empty = picks.give.length === 0 && picks.get.length === 0;

  const add = (side: "give" | "get") => {
    pickInto(side);
    navigation.navigate("ChatPick", {
      threadId,
      source: "binders",
      target: side,
      otherId,
      otherName,
    });
  };

  const send = async () => {
    if (empty) return;
    setError(null);
    try {
      await createThreadOffer({
        threadId,
        give: picks.give.map(lineOf),
        get: picks.get.map(lineOf),
        note: note.trim() || null,
      });
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
        () => {},
      );
      offerSent();
      navigation.goBack();
    } catch (caught) {
      setError(
        caught instanceof ApiError && caught.code === "not-yours"
          ? GIVE_NOT_YOURS
          : "Could not send the offer. Try again in a moment.",
      );
    }
  };

  const side = (target: "give" | "get") => {
    const cards = target === "give" ? picks.give : picks.get;
    return (
      <View style={{ gap: spacing(2) }}>
        <View style={{ flexDirection: "row", alignItems: "center" }}>
          <Text
            style={{
              flex: 1,
              color: colors.textPrimary,
              fontSize: 16,
              fontWeight: "800",
            }}
          >
            {`${target === "give" ? YOU_GIVE : YOU_GET}${cards.length ? ` · ${cards.length}` : ""}`}
          </Text>
          <Tap
            onPress={() => add(target)}
            accessibilityRole="button"
            accessibilityLabel={`${ADD_TO_SIDE} to ${target === "give" ? YOU_GIVE : YOU_GET}`}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: spacing(1),
              borderRadius: 999,
              borderWidth: 1,
              borderColor: colors.accent,
              paddingHorizontal: spacing(3),
              paddingVertical: spacing(1.5),
            }}
          >
            <Ionicons name="add" size={16} color={colors.accent} />
            <Text style={{ color: colors.accent, fontSize: 13, fontWeight: "800" }}>
              {ADD_TO_SIDE}
            </Text>
          </Tap>
        </View>
        {cards.length > 0 ? (
          <CardRail bleed={gutter}>
            {cards.map((card, index) => (
              <View key={card.key} style={{ width: STRIP_TILE }}>
                <CardImage
                  imageUrl={card.imageUrl}
                  width={STRIP_TILE}
                  name={card.name}
                  cardNumber={card.number}
                  onTap={() => setViewing({ side: target, index })}
                  onLongPress={() => setViewing({ side: target, index })}
                />
                <QuantityBadge
                  quantity={card.quantity}
                  size="md"
                  style={{ position: "absolute", top: 4, left: 4 }}
                />
              </View>
            ))}
          </CardRail>
        ) : (
          <Muted>{target === "give" ? SIDE_EMPTY_GIVE : SIDE_EMPTY_GET}</Muted>
        )}
      </View>
    );
  };

  const viewed: readonly PickedCard[] = viewing
    ? viewing.side === "give"
      ? picks.give
      : picks.get
    : [];

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: colors.canvas }}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      keyboardVerticalOffset={Platform.OS === "ios" ? headerHeight : 0}
    >
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          padding: gutter,
          gap: spacing(5),
          paddingBottom: spacing(8) + insets.bottom,
        }}
      >
        {otherName ? <Muted>{`Trade with ${otherName}`}</Muted> : null}
        {/* Them on top, you below (founder, 2026-12-03), as every
            trade block in the chat reads. */}
        {side("get")}
        <View style={{ alignItems: "center" }}>
          <Ionicons name="swap-vertical" size={20} color={colors.textMuted} />
        </View>
        {side("give")}
        <Input
          value={note}
          onChangeText={setNote}
          placeholder={BINDER_OFFER_COPY.notePlaceholder}
          maxLength={500}
          multiline
          style={{ minHeight: 64, textAlignVertical: "top" }}
        />
        <View style={{ gap: spacing(2) }}>
          <View style={{ opacity: empty ? 0.4 : 1 }}>
            <AsyncButton
              label={SEND_OFFER}
              pendingLabel="Sending…"
              disabled={empty}
              onPress={send}
            />
          </View>
          {empty ? (
            <Text style={{ color: colors.textSecondary, fontSize: 13 }}>
              {OFFER_NEEDS_A_CARD}
            </Text>
          ) : null}
          <ErrorLine message={error} />
        </View>
      </ScrollView>
      {viewing && viewed.length > 0 ? (
        <OfferCardViewer
          cards={viewed.map((card) => ({
            key: card.key,
            imageUrl: card.imageUrl,
            name: card.name,
            caption: card.number,
          }))}
          index={viewing.index}
          onClose={() => setViewing(null)}
          onRemove={(key) => removePick(key, viewing.side)}
          removeLabel={REMOVE_FROM_OFFER}
          below={(key) => {
            const card = viewed.find((entry) => entry.key === key);
            if (!card || card.max <= 1) return null;
            return (
              <Stepper
                value={card.quantity}
                min={1}
                max={card.max}
                onChange={(value) => setPickQuantity(key, viewing.side, value)}
                label={`copies of ${card.name}`}
              />
            );
          }}
        />
      ) : null}
    </KeyboardAvoidingView>
  );
}
