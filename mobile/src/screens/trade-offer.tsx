import { Ionicons } from "@expo/vector-icons";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import * as Haptics from "expo-haptics";
import { useEffect, useState } from "react";
import { ActivityIndicator, ScrollView, Text, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import type { StackParams } from "../../App";
import {
  answerTradeOffer,
  ApiError,
  getTradeOffer,
  type TradeOfferBinder,
  type TradeOfferCard,
  type TradeOfferLine,
  type TradeOfferView,
  withdrawTradeOffer,
} from "../api";
import { RemoteImage } from "../remote-image";
import { colors, gutter, radius, spacing } from "../theme";
import {
  ACCEPT,
  ASKED_FOR,
  DECLINE,
  offerProblem,
  offerStatusLine,
  SEND_BACK,
  WITHDRAW,
  YOU_GET,
  YOU_GIVE,
} from "../trade-offer-copy";
import { ErrorLine, Muted, Tap } from "../ui";

type Picks = Record<string, number>;

const toPicks = (cards: { entryId: string; quantity: number }[]): Picks =>
  Object.fromEntries(cards.map((card) => [card.entryId, card.quantity]));
/*
 * Back to lines: a binder entry by its id, a catalogue card asked for
 * (2026-12-03) by its card and art, never by the key it is drawn under.
 * The website's trade-offer-editor.tsx does the same.
 */
const toLines = (picks: Picks, offered: TradeOfferCard[]): TradeOfferLine[] =>
  Object.entries(picks).flatMap(([key, quantity]): TradeOfferLine[] => {
    const asked = offered.find((card) => card.catalogue && card.entryId === key);
    if (asked) return [{ cardId: asked.cardId, printingId: asked.printingId ?? null, quantity }];
    return key.startsWith("catalogue:") ? [] : [{ entryId: key, quantity }];
  });
/* The catalogue cards on one side, drawn as one more shelf to pick from. */
const withAsked = (binders: TradeOfferBinder[], cards: TradeOfferCard[]): TradeOfferBinder[] => {
  const asked = cards.filter(
    (card) => card.catalogue || !binders.some((binder) => binder.id === card.binderId),
  );
  return asked.length > 0
    ? [...binders, { id: "asked", name: ASKED_FOR, cover: "", cards: asked }]
    : binders;
};
const same = (a: Picks, b: Picks) =>
  Object.keys(a).length === Object.keys(b).length &&
  Object.entries(a).every(([key, value]) => b[key] === value);

/**
 * One trade offer, both sides' binders open (2026-12-02): tap what you
 * want from theirs and what you will give from yours, then send it back,
 * accept it, or decline. The founder: "attach one of my binders to that
 * offer so they can select things, then choose things they want and send
 * an offer back". The website's /offers/[id] is the same page.
 */
export function TradeOfferScreen({ offerId }: { offerId: string }) {
  const navigation = useNavigation<NativeStackNavigationProp<StackParams>>();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [offer, setOffer] = useState<TradeOfferView | null>(null);
  const [get, setGet] = useState<Picks>({});
  const [give, setGive] = useState<Picks>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getTradeOffer(offerId)
      .then(({ offer: read }) => {
        setOffer(read);
        setGet(toPicks(read.youGet));
        setGive(toPicks(read.youGive));
      })
      .catch(() => setError("Could not open the offer."));
  }, [offerId]);

  useEffect(() => {
    if (offer) navigation.setOptions({ title: `Trade with ${offer.them.displayName}` });
  }, [navigation, offer]);

  if (!offer) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.canvas, padding: gutter }}>
        {error ? <ErrorLine message={error} /> : <ActivityIndicator color={colors.accent} />}
      </View>
    );
  }

  const editable = offer.yourTurn;
  const changed = !same(get, toPicks(offer.youGet)) || !same(give, toPicks(offer.youGive));
  const tile = Math.floor((width - gutter * 2 - spacing(2) * 3) / 4);

  const act = async (
    answer:
      | { action: "change"; get: TradeOfferLine[]; give: TradeOfferLine[] }
      | { action: "accept" }
      | { action: "decline" }
      | { action: "withdraw" },
  ) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await (answer.action === "withdraw"
        ? withdrawTradeOffer(offer.id)
        : answerTradeOffer(offer.id, answer));
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      navigation.goBack();
    } catch (caught) {
      setError(offerProblem(caught instanceof ApiError ? caught.code : null));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.canvas }}>
      <ScrollView
        contentContainerStyle={{
          padding: gutter,
          gap: spacing(5),
          paddingBottom: spacing(30) + insets.bottom,
        }}
      >
        <Muted>
          {offerStatusLine(offer.status, offer.yourTurn, offer.them.displayName, offer.withdrawnBy)}
        </Muted>
        {offer.note ? (
          <Text style={{ color: colors.textSecondary, fontSize: 14 }}>{`“${offer.note}”`}</Text>
        ) : null}
        <Half
          title={`${YOU_GET} · from ${offer.them.displayName}`}
          binders={withAsked(offer.theirBinders, offer.youGet)}
          picks={get}
          tile={tile}
          editable={editable}
          onPicks={setGet}
        />
        <Half
          title={`${YOU_GIVE} · from your binders`}
          binders={withAsked(offer.yourBinders, offer.youGive)}
          picks={give}
          tile={tile}
          editable={editable}
          onPicks={setGive}
          empty="No binders of yours are on this offer."
        />
      </ScrollView>

      {editable ? (
        <View
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            bottom: 0,
            gap: spacing(2),
            padding: gutter,
            paddingBottom: gutter + insets.bottom,
            borderTopWidth: 1,
            borderTopColor: colors.border,
            backgroundColor: colors.canvas,
          }}
        >
          <ErrorLine message={error} />
          <Text style={{ color: colors.textSecondary, fontSize: 13 }}>
            {`You get ${Object.keys(get).length} · you give ${Object.keys(give).length}`}
          </Text>
          <View style={{ flexDirection: "row", gap: spacing(2) }}>
            {changed || offer.youGet.length === 0 ? (
              <Tap
                disabled={busy || (Object.keys(get).length === 0 && Object.keys(give).length === 0)}
                onPress={() =>
                  void act({
                    action: "change",
                    get: toLines(get, offer.youGet),
                    give: toLines(give, offer.youGive),
                  })
                }
                accessibilityRole="button"
                style={button(true)}
              >
                <Text style={buttonText(true)}>{SEND_BACK}</Text>
              </Tap>
            ) : (
              <Tap disabled={busy} onPress={() => void act({ action: "accept" })} accessibilityRole="button" style={button(true)}>
                <Text style={buttonText(true)}>{ACCEPT}</Text>
              </Tap>
            )}
            <Tap disabled={busy} onPress={() => void act({ action: "decline" })} accessibilityRole="button" style={button(false)}>
              <Text style={buttonText(false)}>{DECLINE}</Text>
            </Tap>
          </View>
        </View>
      ) : offer.status === "open" || offer.status === "countered" ? (
        /* Their move: the one thing left to do is take it back. */
        <View
          style={{
            gap: spacing(2),
            padding: gutter,
            paddingBottom: gutter + insets.bottom,
            borderTopWidth: 1,
            borderTopColor: colors.border,
          }}
        >
          <ErrorLine message={error} />
          <Tap
            disabled={busy}
            onPress={() => void act({ action: "withdraw" })}
            accessibilityRole="button"
            style={{ ...button(false), flex: 0 }}
          >
            <Text style={buttonText(false)}>{WITHDRAW}</Text>
          </Tap>
        </View>
      ) : null}
    </View>
  );
}

/** One side: its binders, every card a tap in or out. */
function Half({
  title,
  binders,
  picks,
  tile,
  editable,
  onPicks,
  empty,
}: {
  title: string;
  binders: TradeOfferBinder[];
  picks: Picks;
  tile: number;
  editable: boolean;
  onPicks: (next: Picks) => void;
  empty?: string;
}) {
  return (
    <View style={{ gap: spacing(3) }}>
      <Text style={{ color: colors.textPrimary, fontSize: 17, fontWeight: "800" }}>{title}</Text>
      {binders.length === 0 ? <Muted>{empty ?? "Nothing to pick from."}</Muted> : null}
      {binders.map((binder) => (
        <View key={binder.id} style={{ gap: spacing(2) }}>
          <Text style={{ color: colors.textMuted, fontSize: 13, fontWeight: "700" }}>{binder.name}</Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing(2) }}>
            {binder.cards.map((card) => {
              const on = Boolean(picks[card.entryId]);
              return (
                <Tap
                  key={card.entryId}
                  disabled={!editable}
                  onPress={() => {
                    const next = { ...picks };
                    if (on) delete next[card.entryId];
                    else next[card.entryId] = 1;
                    onPicks(next);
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
                    opacity: editable || on ? 1 : 0.45,
                  }}
                >
                  <RemoteImage
                    uri={card.imageUrl}
                    style={{ width: tile - 4, height: Math.round((tile - 4) * 1.4), borderRadius: 4, backgroundColor: colors.elevated }}
                  />
                  {on ? (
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
                  ) : null}
                </Tap>
              );
            })}
          </View>
        </View>
      ))}
    </View>
  );
}

const button = (primary: boolean) => ({
  flex: 1,
  alignItems: "center" as const,
  borderRadius: radius.control,
  borderWidth: 1,
  borderColor: primary ? colors.accent : colors.border,
  backgroundColor: primary ? colors.accent : "transparent",
  paddingVertical: spacing(3),
});

const buttonText = (primary: boolean) => ({
  color: primary ? colors.accentContrast : colors.textPrimary,
  fontSize: 15,
  fontWeight: "800" as const,
});
