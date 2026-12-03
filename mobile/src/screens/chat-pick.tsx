import { Ionicons } from "@expo/vector-icons";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import * as Haptics from "expo-haptics";
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  ScrollView,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import type { StackParams } from "../../App";
import {
  getBinder,
  listBinders,
  peekPlayer,
  shareCardsInChat,
  type BinderSummary,
} from "../api";
import { CHAT_CARDS_COPY, pickedCount } from "../chat-cards-copy";
import {
  catalogueKey,
  chatPick,
  isPicked,
  shareSent,
  togglePick,
  trayToOffer,
  trayToShare,
  useChatPick,
  type PickedCard,
  type PickTarget,
} from "../chat-pick";
import { RemoteImage } from "../remote-image";
import { colors, gutter, radius, spacing } from "../theme";
import { AsyncButton, Button, ErrorLine, Muted, Tap } from "../ui";
import { SearchLabScreen } from "./search-lab";

export type ChatPickSource = "binders" | "search";

/** One pile a binder chip opens: a binder, or their Flares. */
interface Shelf {
  id: string;
  name: string;
  /** Read when opened; null until then. */
  cards: PickedCard[] | null;
}

/**
 * THE "+" IN A CONVERSATION, PICKING (2026-12-03).
 *
 * Binders, or Search for a card, with one tray at the foot that keeps
 * what was picked from both. The founder: "Binders: a picker of the
 * player's own binders, then cards"; "Search for a card: the app's
 * normal card search", which is the Search tab's own screen here, as
 * Add to showcase uses it: a result opens the real Card screen, every
 * art to swipe, with "Add to your picks" for the art on show.
 *
 * The same screen fills a side of an offer's review: "You give" shows
 * only your binders (nothing else may go there), "You get" shows theirs
 * and their Flares first, then the search. The tray's buttons follow
 * the pile: Send to chat and Offer for the "+", Done for a side.
 */
export function ChatPickScreen({
  threadId,
  source: startSource,
  target,
  otherId,
  otherName,
}: {
  threadId: string;
  source: ChatPickSource;
  target: PickTarget;
  otherId: string | null;
  otherName: string | null;
}) {
  const navigation = useNavigation<NativeStackNavigationProp<StackParams>>();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const picks = useChatPick();
  const pile = picks[target];
  /* "You give" is your binders and nothing else. */
  const [source, setSource] = useState<ChatPickSource>(
    target === "give" ? "binders" : startSource,
  );
  const theirs = target === "get";
  const [shelves, setShelves] = useState<Shelf[] | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    navigation.setOptions({
      title:
        source === "search"
          ? CHAT_CARDS_COPY.searchTitle
          : theirs
            ? (otherName ?? CHAT_CARDS_COPY.theirBinders)
            : CHAT_CARDS_COPY.yourBinders,
    });
  }, [navigation, source, theirs, otherName]);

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
        if (live) setError("Could not load the binders.");
      }
    })();
    return () => {
      live = false;
    };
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
          (current ?? []).map((entry) =>
            entry.id === shelf.id ? { ...entry, cards } : entry,
          ),
        );
      })
      .catch(() => live && setError("Could not open that binder."));
    return () => {
      live = false;
    };
  }, [open, shelves, theirs, otherId]);

  const tile = Math.floor((width - gutter * 2 - spacing(2) * 3) / 4);
  const shelf = shelves?.find((entry) => entry.id === open) ?? null;
  const trayHeight = 150 + insets.bottom;

  const sendToChat = async () => {
    setError(null);
    try {
      await shareCardsInChat(threadId, trayToShare(), chatPick().note);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
        () => {},
      );
      shareSent();
      navigation.goBack();
    } catch {
      setError("Could not send that. Try again in a moment.");
    }
  };

  const offer = () => {
    trayToOffer();
    navigation.replace("OfferDraft", { threadId, otherId, otherName });
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.canvas }}>
      {/* Binders or Search; "You give" is binders only. */}
      {target !== "give" ? (
        <View
          style={{
            flexDirection: "row",
            gap: spacing(2),
            paddingHorizontal: gutter,
            paddingTop: spacing(3),
            paddingBottom: spacing(2),
          }}
        >
          {(["binders", "search"] as const).map((kind) => (
            <Tap
              key={kind}
              onPress={() => setSource(kind)}
              accessibilityRole="tab"
              accessibilityState={{ selected: source === kind }}
              style={{
                flex: 1,
                alignItems: "center",
                borderRadius: 999,
                borderWidth: 1,
                borderColor: source === kind ? colors.accent : colors.border,
                backgroundColor: source === kind ? colors.accentTint : "transparent",
                paddingVertical: spacing(2),
              }}
            >
              <Text
                style={{
                  color: source === kind ? colors.accent : colors.textSecondary,
                  fontSize: 14,
                  fontWeight: "700",
                }}
              >
                {kind === "binders"
                  ? theirs
                    ? CHAT_CARDS_COPY.theirBinders
                    : CHAT_CARDS_COPY.yourBinders
                  : CHAT_CARDS_COPY.search}
              </Text>
            </Tap>
          ))}
        </View>
      ) : null}

      {source === "search" ? (
        <SearchLabScreen chatPick bottomInset={trayHeight} />
      ) : (
        <ScrollView
          contentContainerStyle={{
            padding: gutter,
            gap: spacing(3),
            paddingBottom: trayHeight + spacing(4),
          }}
        >
          {shelves === null ? (
            error ? null : (
              <ActivityIndicator color={colors.accent} />
            )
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
                      color:
                        entry.id === open ? colors.textPrimary : colors.textSecondary,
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
          {shelf && shelf.cards === null ? (
            <ActivityIndicator color={colors.accent} />
          ) : null}
          {shelf?.cards && shelf.cards.length === 0 ? (
            <Muted>{CHAT_CARDS_COPY.emptyBinder}</Muted>
          ) : null}
          {shelf?.cards ? (
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing(2) }}>
              {shelf.cards.map((card) => {
                const on = isPicked(card.key, target);
                return (
                  <Tap
                    key={card.key}
                    onPress={() => {
                      togglePick(card, target);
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
          <ErrorLine message={error} />
        </ScrollView>
      )}

      {/* THE TRAY: what was picked, from both sources. */}
      <View
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          bottom: 0,
          gap: spacing(2),
          paddingHorizontal: gutter,
          paddingTop: spacing(3),
          paddingBottom: insets.bottom + spacing(3),
          borderTopWidth: 1,
          borderTopColor: colors.border,
          backgroundColor: colors.surface,
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: spacing(2) }}>
          <Text style={{ color: colors.textPrimary, fontSize: 14, fontWeight: "700" }}>
            {pickedCount(pile.length)}
          </Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={{ flex: 1 }}
            contentContainerStyle={{ gap: spacing(1.5) }}
          >
            {pile.map((card) => (
              <Tap
                key={card.key}
                onPress={() => togglePick(card, target)}
                accessibilityLabel={`Remove ${card.name}`}
              >
                <RemoteImage
                  uri={card.imageUrl}
                  style={{
                    width: 30,
                    height: 42,
                    borderRadius: 3,
                    backgroundColor: colors.elevated,
                  }}
                />
              </Tap>
            ))}
          </ScrollView>
        </View>
        {target === "tray" ? (
          <View style={{ flexDirection: "row", gap: spacing(2) }}>
            <View style={{ flex: 1, opacity: pile.length === 0 ? 0.4 : 1 }}>
              <AsyncButton
                label={CHAT_CARDS_COPY.sendToChat}
                pendingLabel="Sending…"
                variant="secondary"
                disabled={pile.length === 0}
                onPress={sendToChat}
              />
            </View>
            <View style={{ flex: 1, opacity: pile.length === 0 ? 0.4 : 1 }}>
              <Button
                label={CHAT_CARDS_COPY.offer}
                disabled={pile.length === 0}
                onPress={offer}
              />
            </View>
          </View>
        ) : (
          <Button label={CHAT_CARDS_COPY.done} onPress={() => navigation.goBack()} />
        )}
        {source === "search" ? <ErrorLine message={error} /> : null}
      </View>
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
