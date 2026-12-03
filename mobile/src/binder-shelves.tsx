import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { useEffect, useState } from "react";
import { ActivityIndicator, ScrollView, Text, useWindowDimensions, View } from "react-native";

import { getBinder, listBinders, peekPlayer, type BinderSummary } from "./api";
import { CHAT_CARDS_COPY } from "./chat-cards-copy";
import { catalogueKey, type PickedCard } from "./chat-pick";
import { RemoteImage } from "./remote-image";
import { colors, gutter, radius, spacing } from "./theme";
import { Muted, Tap } from "./ui";

/** One pile a binder chip opens: a binder, or their Flares. */
interface Shelf {
  id: string;
  name: string;
  /** Read when opened; null until then. */
  cards: PickedCard[] | null;
}

/**
 * BINDERS TO PICK FROM, AS CHIPS AND A GRID (2026-12-03).
 *
 * Yours (every binder, private included: "maybe you want to offer a
 * card from your private collection"), or theirs up for trade and their
 * Flares. A chip opens a binder; a tap on a card picks it, a checkmark
 * says so. The conversation's "+" (screens/chat-pick.tsx) and every
 * offer sheet's "+" (offer-plus.tsx) draw this one picker.
 */
export function BinderShelves({
  theirs,
  otherId,
  isPicked,
  onToggle,
  onError,
  inset = gutter,
}: {
  theirs: boolean;
  otherId: string | null;
  isPicked: (key: string) => boolean;
  onToggle: (card: PickedCard) => void;
  onError?: (message: string) => void;
  /** The space either side, for the grid's tile size. */
  inset?: number;
}) {
  const { width } = useWindowDimensions();
  const [shelves, setShelves] = useState<Shelf[] | null>(null);
  const [open, setOpen] = useState<string | null>(null);

  /* The binders, closed: yours, or theirs up for trade and their Flares. */
  useEffect(() => {
    let live = true;
    void (async () => {
      try {
        if (theirs && otherId) {
          const [{ binders }, profile] = await Promise.all([
            listBinders(otherId),
            peekPlayer(otherId).catch(() => null),
          ]);
          const flares = (profile?.flares ?? []).filter(
            (flare) => flare.direction === "offering",
          );
          const flareShelf: Shelf[] = flares.length
            ? [
                {
                  id: "flares",
                  name: CHAT_CARDS_COPY.theirFlares,
                  cards: flares.map((flare) => ({
                    key: catalogueKey(flare.cardId, null),
                    cardId: flare.cardId,
                    printingId: null,
                    name: flare.cardName,
                    number: flare.cardNumber,
                    imageUrl: flare.imageUrl,
                    entryId: null,
                    from: null,
                    quantity: 1,
                    max: Math.max(1, flare.quantity),
                  })),
                },
              ]
            : [];
          if (!live) return;
          const list = [...binderShelves(binders), ...flareShelf];
          setShelves(list);
          setOpen((current) => current ?? list[0]?.id ?? null);
        } else {
          const { binders } = await listBinders();
          if (!live) return;
          const list = binderShelves(binders);
          setShelves(list);
          setOpen((current) => current ?? list[0]?.id ?? null);
        }
      } catch {
        if (live) {
          setShelves([]);
          onError?.("Could not load the binders.");
        }
      }
    })();
    return () => {
      live = false;
    };
    // `onError` is a setter from the caller; the read is once per owner.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [theirs, otherId]);

  /* A binder's cards, read the first time it is opened. */
  useEffect(() => {
    const shelf = shelves?.find((entry) => entry.id === open);
    if (!shelf || shelf.cards) return;
    let live = true;
    getBinder(theirs ? (otherId ?? undefined) : undefined, shelf.id)
      .then(({ binder }) => {
        if (!live) return;
        const cards: PickedCard[] = binder.cards
          .filter((card) => card.quantity > 0)
          .map((card) => ({
            key: card.entryId,
            cardId: card.cardId,
            printingId: null,
            name: card.name,
            number: card.number,
            imageUrl: card.imageUrl,
            entryId: card.entryId,
            from: theirs ? "them" : "you",
            quantity: 1,
            max: Math.max(1, card.quantity),
          }));
        setShelves((current) =>
          (current ?? []).map((entry) => (entry.id === shelf.id ? { ...entry, cards } : entry)),
        );
      })
      .catch(() => live && onError?.("Could not open that binder."));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, shelves, theirs, otherId]);

  const tile = Math.floor((width - inset * 2 - spacing(2) * 3) / 4);
  const shelf = shelves?.find((entry) => entry.id === open) ?? null;

  return (
    <View style={{ gap: spacing(3) }}>
      {shelves === null ? (
        <ActivityIndicator color={colors.accent} />
      ) : shelves.length === 0 ? (
        <Muted>{CHAT_CARDS_COPY.noBinders}</Muted>
      ) : (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: spacing(2) }}
        >
          {shelves.map((entry) => (
            <Tap
              key={entry.id}
              onPress={() => setOpen(entry.id)}
              accessibilityRole="tab"
              accessibilityState={{ selected: entry.id === open }}
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: spacing(1.5),
                borderRadius: radius.control,
                borderWidth: 1,
                borderColor: entry.id === open ? colors.accent : colors.border,
                backgroundColor: colors.elevated,
                paddingHorizontal: spacing(3),
                paddingVertical: spacing(2),
              }}
            >
              <Ionicons
                name={entry.id === "flares" ? "flame-outline" : "albums-outline"}
                size={15}
                color={entry.id === open ? colors.accent : colors.textSecondary}
              />
              <Text
                style={{
                  color: entry.id === open ? colors.textPrimary : colors.textSecondary,
                  fontSize: 14,
                  fontWeight: "700",
                }}
              >
                {entry.name}
              </Text>
            </Tap>
          ))}
        </ScrollView>
      )}
      {shelf && shelf.cards === null ? <ActivityIndicator color={colors.accent} /> : null}
      {shelf?.cards && shelf.cards.length === 0 ? (
        <Muted>{CHAT_CARDS_COPY.emptyBinder}</Muted>
      ) : null}
      {shelf?.cards ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing(2) }}>
          {shelf.cards.map((card) => {
            const on = isPicked(card.key);
            return (
              <Tap
                key={card.key}
                onPress={() => {
                  onToggle(card);
                  void Haptics.selectionAsync().catch(() => {});
                }}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: on }}
                accessibilityLabel={card.name}
                style={{
                  width: tile,
                  borderRadius: 6,
                  borderWidth: 2,
                  borderColor: on ? colors.accent : "transparent",
                }}
              >
                <RemoteImage
                  uri={card.imageUrl}
                  style={{
                    width: tile - 4,
                    height: Math.round((tile - 4) * 1.4),
                    borderRadius: 4,
                    backgroundColor: colors.elevated,
                  }}
                />
                {on ? <Check /> : null}
              </Tap>
            );
          })}
        </View>
      ) : null}
    </View>
  );
}

function binderShelves(binders: BinderSummary[]): Shelf[] {
  return binders
    .filter((binder) => binder.count > 0)
    .map((binder) => ({ id: binder.id, name: binder.name, cards: null }));
}

function Check() {
  return (
    <View
      style={{
        position: "absolute",
        top: 4,
        right: 4,
        width: 20,
        height: 20,
        borderRadius: 10,
        backgroundColor: colors.accent,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Ionicons name="checkmark" size={13} color={colors.accentContrast} />
    </View>
  );
}
