import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import * as Haptics from "expo-haptics";
import { useEffect, useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import type { StackParams } from "../../App";
import { shareCardsInChat } from "../api";
import { CHAT_CARDS_COPY, pickedCount } from "../chat-cards-copy";
import {
  chatPick,
  isPicked,
  shareSent,
  togglePick,
  trayToOffer,
  trayToShare,
  useChatPick,
  type PickTarget,
} from "../chat-pick";
import { RemoteImage } from "../remote-image";
import { colors, gutter, spacing } from "../theme";
import { AsyncButton, Button, ErrorLine, Tap } from "../ui";
import { BinderShelves } from "../binder-shelves";
import { SearchLabScreen } from "./search-lab";

export type ChatPickSource = "binders" | "search";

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
  const picks = useChatPick();
  const pile = picks[target];
  /* "You give" is your binders and nothing else. */
  const [source, setSource] = useState<ChatPickSource>(
    target === "give" ? "binders" : startSource,
  );
  const theirs = target === "get";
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
          <BinderShelves
            theirs={theirs}
            otherId={otherId}
            isPicked={(key) => isPicked(key, target)}
            onToggle={(card) => togglePick(card, target)}
            onError={setError}
          />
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
