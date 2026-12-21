import { Ionicons } from "@expo/vector-icons";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import * as Haptics from "expo-haptics";
import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import type { StackParams } from "../../App";
import {
  ApiError,
  createThreadOffer,
  openDirectThread,
  serverMessage,
  storedAccessToken,
  type TradeMatch,
  type TradeMatchCard,
} from "../api";
import { addPick, beginChatPick, offerSent, type PickedCard } from "../chat-pick";
import { demoOn } from "../demo/demo-mode";
import { readTradeMatch } from "../lab/match-data";
import { QuantityBadge } from "../quantity-badge";
import { RemoteImage } from "../remote-image";
import { colors, gutter, spacing } from "../theme";
import {
  COMPARE_FAILED,
  COMPARE_MAX,
  COMPARE_RETRY,
  compareCount,
  compareDraft,
  firstNameOf,
  leftOffLine,
  messageThem,
  nothingToGet,
  nothingToGive,
  youGetFrom,
  youGive,
} from "../trade-compare-copy";
import { offerProblem, SEND_OFFER } from "../trade-offer-copy";
import { ErrorLine, Muted, Tap } from "../ui";

const chosenAtFirst = (cards: TradeMatchCard[]) =>
  new Set(cards.slice(0, COMPARE_MAX).map((card) => card.cardId));

const linesOf = (cards: TradeMatchCard[]) =>
  cards.flatMap((card) =>
    card.entryId ? [{ entryId: card.entryId, quantity: card.quantity }] : [],
  );

/**
 * TRADE POSSIBILITIES: both sides of a possible trade with one player.
 * Everything starts chosen, because the obvious trade is the whole match.
 * Send offer makes it a real two-sided offer and opens the chat it lands
 * in; Message opens the same chat with the cards named and nothing sent.
 * The website's /p/<id>/trade (trade-compare.tsx) is the same screen.
 */
export function TradeCompareScreen({ playerId, name }: { playerId: string; name: string }) {
  const navigation = useNavigation<NativeStackNavigationProp<StackParams>>();
  const insets = useSafeAreaInsets();
  const first = firstNameOf(name);
  const [match, setMatch] = useState<TradeMatch | null>(null);
  const [failed, setFailed] = useState(false);
  const [pickedGet, setPickedGet] = useState<Set<string>>(new Set());
  const [pickedGive, setPickedGive] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState<"offer" | "message" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    async (live: () => boolean = () => true) => {
      try {
        const both = await readTradeMatch(playerId);
        if (!live()) return;
        setMatch(both);
        setPickedGet(chosenAtFirst(both.get));
        setPickedGive(chosenAtFirst(both.give));
      } catch {
        /* Not the same as having nothing for each other, so it says so. */
        if (live()) setFailed(true);
      }
    },
    [playerId],
  );
  useEffect(() => {
    let live = true;
    void load(() => live);
    return () => {
      live = false;
    };
  }, [load]);

  const toggle = (set: Set<string>, update: (next: Set<string>) => void, cardId: string) => {
    const next = new Set(set);
    if (next.has(cardId)) next.delete(cardId);
    else if (next.size < COMPARE_MAX) next.add(cardId);
    update(next);
  };

  const get = match?.get ?? [];
  const give = match?.give ?? [];
  const chosenGet = get.filter((card) => pickedGet.has(card.cardId));
  const chosenGive = give.filter((card) => pickedGive.has(card.cardId));
  const offerable = linesOf(chosenGet).length + linesOf(chosenGive).length > 0;
  const leftOff = leftOffLine(
    chosenGive.filter((card) => !card.entryId).map((card) => card.name),
  );

  /** The conversation both buttons land in, or null once it said why not. */
  const openChat = async (): Promise<string | null> => {
    if (!(await storedAccessToken())) {
      navigation.navigate("SignIn");
      return null;
    }
    try {
      const result = await openDirectThread(playerId);
      if (result.threadId) return result.threadId;
      setError(result.message ?? "Could not open the conversation. Try again in a moment.");
    } catch (caught) {
      setError(serverMessage(caught) ?? "Could not open the conversation. Try again in a moment.");
    }
    return null;
  };

  const sendOffer = async () => {
    if (busy || !offerable) return;
    setBusy("offer");
    setError(null);
    try {
      const threadId = await openChat();
      if (!threadId) return;
      if (demoOn()) demoFaces(threadId, chosenGive, chosenGet);
      const sent = await createThreadOffer({
        threadId,
        give: linesOf(chosenGive),
        get: linesOf(chosenGet),
        note: null,
      });
      if (demoOn()) offerSent();
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      /* In this screen's place, so Back does not return to a sent offer. */
      navigation.replace("LocalThread", { threadId: sent.threadId });
    } catch (caught) {
      setError(offerProblem(caught instanceof ApiError ? caught.code : null));
    } finally {
      setBusy(null);
    }
  };

  const message = async () => {
    if (busy) return;
    setBusy("message");
    setError(null);
    try {
      const threadId = await openChat();
      if (!threadId) return;
      navigation.navigate("LocalThread", {
        threadId,
        draft: compareDraft(
          first,
          chosenGet.map((card) => card.name),
          chosenGive.map((card) => card.name),
        ),
      });
    } finally {
      setBusy(null);
    }
  };

  if (!match) {
    return (
      <View
        style={{
          flex: 1,
          alignItems: "center",
          justifyContent: "center",
          gap: spacing(3),
          backgroundColor: colors.canvas,
        }}
      >
        {failed ? (
          <>
            <Muted>{COMPARE_FAILED}</Muted>
            <Tap
              onPress={() => {
                setFailed(false);
                void load();
              }}
              accessibilityRole="button"
              hitSlop={8}
            >
              <Text style={{ color: colors.accent, fontSize: 15, fontWeight: "700" }}>{COMPARE_RETRY}</Text>
            </Tap>
          </>
        ) : (
          <ActivityIndicator color={colors.accent} />
        )}
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.canvas }}>
      <ScrollView contentContainerStyle={{ padding: gutter, gap: spacing(5), paddingBottom: spacing(36) + insets.bottom }}>
        <Side
          title={youGetFrom(first)}
          empty={nothingToGet(first)}
          cards={get}
          picked={pickedGet}
          onToggle={(cardId) => toggle(pickedGet, setPickedGet, cardId)}
        />
        <View style={{ alignItems: "center" }}>
          <Ionicons name="swap-vertical" size={20} color={colors.textMuted} />
        </View>
        <Side
          title={youGive(first)}
          empty={nothingToGive(first)}
          cards={give}
          picked={pickedGive}
          onToggle={(cardId) => toggle(pickedGive, setPickedGive, cardId)}
        />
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
          gap: spacing(2),
          borderTopWidth: 1,
          borderTopColor: colors.border,
          backgroundColor: colors.canvas,
        }}
      >
        <ErrorLine message={error} />
        {leftOff ? (
          <Text style={{ color: colors.textMuted, fontSize: 12 }}>{leftOff}</Text>
        ) : null}
        <Text style={{ color: colors.textSecondary, fontSize: 12, textAlign: "center" }}>
          {compareCount(
            chosenGet.filter((card) => card.entryId).length,
            chosenGive.filter((card) => card.entryId).length,
          )}
        </Text>
        <View style={{ flexDirection: "row", gap: spacing(2) }}>
          <FooterButton
            secondary
            label={busy === "message" ? "Opening…" : messageThem(first)}
            disabled={busy !== null}
            onPress={() => void message()}
          />
          <FooterButton
            label={busy === "offer" ? "Opening…" : SEND_OFFER}
            disabled={busy !== null || !offerable}
            onPress={() => void sendOffer()}
          />
        </View>
      </View>
    </View>
  );
}

/** Demo mode has no server to read a card's face from: it reads the picks. */
function demoFaces(threadId: string, give: TradeMatchCard[], get: TradeMatchCard[]) {
  const face = (card: TradeMatchCard, from: "you" | "them"): PickedCard => ({
    key: card.entryId ?? card.cardId,
    cardId: card.cardId,
    printingId: card.printingId,
    name: card.name,
    number: card.number,
    imageUrl: card.imageUrl,
    entryId: card.entryId,
    from,
    quantity: card.quantity,
    max: card.quantity,
  });
  beginChatPick(threadId, null);
  for (const card of give) if (card.entryId) addPick(face(card, "you"), "give");
  for (const card of get) if (card.entryId) addPick(face(card, "them"), "get");
}

function FooterButton({
  label,
  onPress,
  disabled,
  secondary,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  secondary?: boolean;
}) {
  return (
    <Tap
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      style={{
        flex: 1,
        height: 48,
        borderRadius: 999,
        alignItems: "center",
        justifyContent: "center",
        opacity: disabled ? 0.45 : 1,
        borderWidth: secondary ? 1 : 0,
        borderColor: colors.borderStrong,
        backgroundColor: secondary ? colors.surface : colors.accent,
      }}
    >
      <Text
        style={{
          color: secondary ? colors.textPrimary : colors.accentContrast,
          fontSize: 15,
          fontWeight: "800",
        }}
      >
        {label}
      </Text>
    </Tap>
  );
}

function Side({
  title,
  empty,
  cards,
  picked,
  onToggle,
}: {
  title: string;
  empty: string;
  cards: TradeMatchCard[];
  picked: ReadonlySet<string>;
  onToggle: (cardId: string) => void;
}) {
  return (
    <View style={{ gap: spacing(2.5) }}>
      <Text style={{ color: colors.textPrimary, fontSize: 15, fontWeight: "800" }}>{title}</Text>
      {cards.length === 0 ? (
        <Text style={{ color: colors.textMuted, fontSize: 13 }}>{empty}</Text>
      ) : (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing(2) }}>
          {cards.map((card) => {
            const on = picked.has(card.cardId);
            return (
              <Tap
                key={card.cardId}
                onPress={() => onToggle(card.cardId)}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: on }}
                accessibilityLabel={card.name}
                style={{ width: "31%", gap: spacing(1) }}
              >
                <View
                  style={{
                    aspectRatio: 63 / 88,
                    borderRadius: 6,
                    overflow: "hidden",
                    borderWidth: on ? 2 : 1,
                    borderColor: on ? colors.accent : colors.border,
                    backgroundColor: colors.elevated,
                    opacity: on ? 1 : 0.55,
                  }}
                >
                  <RemoteImage uri={card.imageUrl} style={{ width: "100%", height: "100%" }} contentFit="contain" />
                  <QuantityBadge quantity={card.quantity} style={{ position: "absolute", right: 4, bottom: 4 }} />
                  {on ? (
                    <View
                      style={{
                        position: "absolute",
                        top: 4,
                        right: 4,
                        width: 20,
                        height: 20,
                        borderRadius: 10,
                        alignItems: "center",
                        justifyContent: "center",
                        backgroundColor: colors.accent,
                      }}
                    >
                      <Ionicons name="checkmark" size={13} color={colors.accentContrast} />
                    </View>
                  ) : null}
                </View>
                <Text numberOfLines={1} style={{ color: colors.textSecondary, fontSize: 11 }}>
                  {card.name}
                </Text>
              </Tap>
            );
          })}
        </View>
      )}
    </View>
  );
}

