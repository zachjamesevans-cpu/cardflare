import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import { Modal, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { createOfferTo } from "./api";
import { BinderShelves } from "./binder-shelves";
import { CHAT_CARDS_COPY, CHAT_CARDS_MAX } from "./chat-cards-copy";
import { lineOf, noteFaces, type PickedCard } from "./chat-pick";
import { colors, gutter, radius, spacing } from "./theme";
import { Button, Tap } from "./ui";

/**
 * THE "+" ON AN OFFER SHEET (2026-12-03).
 *
 * The founder, on the "Your offer" sheet of a Flare: "the + button
 * should also exist on this screen - like you should be able to add
 * cards from your binders here to offer." So the sheet's row of cards
 * ends in a "+" tile, the thumbnails' size with a dashed edge; it opens
 * the same binder picker as the conversation's "+" (every binder of
 * yours, private included, several at once), and what is picked joins
 * the offer beside the cards the sheet started with.
 *
 * The extra cards go to whoever the sheet is about as one two-sided
 * offer in your conversation with them (`createOfferTo`), "You give"
 * checked on the server like every offer's: your own binders only.
 */

/** Whom the sheet's offer is to, as the server finds them. */
export type OfferTo = { kind: "post" | "binder" | "hunt" | "player"; id: string };

/** The cards the "+" added, kept by the sheet. */
export function useOfferExtras() {
  const [extras, setExtras] = useState<PickedCard[]>([]);
  return {
    extras,
    isPicked: (key: string) => extras.some((card) => card.key === key),
    toggle: (card: PickedCard) =>
      setExtras((current) =>
        current.some((entry) => entry.key === card.key)
          ? current.filter((entry) => entry.key !== card.key)
          : current.length >= CHAT_CARDS_MAX
            ? current
            : [...current, { ...card, quantity: 1 }],
      ),
    remove: (key: string) => setExtras((current) => current.filter((card) => card.key !== key)),
    setQuantity: (key: string, quantity: number) =>
      setExtras((current) =>
        current.map((card) =>
          card.key === key
            ? { ...card, quantity: Math.max(1, Math.min(card.max, Math.round(quantity))) }
            : card,
        ),
      ),
    clear: () => setExtras([]),
  };
}

/** The extra cards, sent: after the sheet's own offer has landed. */
export async function sendOfferExtras(to: OfferTo, extras: PickedCard[]): Promise<void> {
  if (extras.length === 0) return;
  noteFaces(extras);
  await createOfferTo({ to, give: extras.map(lineOf), note: null });
}

/** The "+" tile at the end of a sheet's row: the thumbnails' size, dashed. */
export function PlusTile({ width, onPress }: { width: number; onPress: () => void }) {
  return (
    <Tap
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={CHAT_CARDS_COPY.addFromBinders}
      style={{
        width,
        aspectRatio: 63 / 88,
        borderRadius: 6,
        borderWidth: 1.5,
        borderStyle: "dashed",
        borderColor: colors.borderStrong,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: colors.elevated,
      }}
    >
      <Ionicons name="add" size={28} color={colors.accent} />
    </Tap>
  );
}

/**
 * Your binders, over the sheet: the conversation's picker, yours only.
 * A Modal of its own, so it opens on top of the sheet's Modal.
 */
export function OwnBinderPicker({
  visible,
  isPicked,
  onPick,
  count,
  onClose,
}: {
  visible: boolean;
  isPicked: (key: string) => boolean;
  /** A card tapped: in, or out again. */
  onPick: (card: PickedCard) => void;
  count: number;
  onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View
        style={{
          flex: 1,
          backgroundColor: colors.canvas,
          paddingTop: insets.top + spacing(3),
        }}
      >
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "center",
            paddingHorizontal: gutter,
            paddingBottom: spacing(3),
          }}
        >
          <Text
            accessibilityRole="header"
            style={{ color: colors.textPrimary, fontSize: 17, fontWeight: "700" }}
          >
            {CHAT_CARDS_COPY.yourBinders}
          </Text>
        </View>
        <ScrollView
          contentContainerStyle={{ padding: gutter, paddingBottom: spacing(30) + insets.bottom }}
        >
          <BinderShelves theirs={false} otherId={null} isPicked={isPicked} onToggle={onPick} />
        </ScrollView>
        <View
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            bottom: 0,
            paddingHorizontal: gutter,
            paddingTop: spacing(3),
            paddingBottom: insets.bottom + spacing(3),
            borderTopWidth: 1,
            borderTopColor: colors.border,
            backgroundColor: colors.surface,
            borderTopLeftRadius: radius.panel,
            borderTopRightRadius: radius.panel,
          }}
        >
          <Button
            label={count > 0 ? `${CHAT_CARDS_COPY.done} (${count})` : CHAT_CARDS_COPY.done}
            onPress={onClose}
          />
        </View>
      </View>
    </Modal>
  );
}
