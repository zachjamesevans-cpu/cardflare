import { Ionicons } from "@expo/vector-icons";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useEffect, useState } from "react";
import { ActivityIndicator, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import type { StackParams } from "../../App";
import { openDirectThread, serverMessage, storedAccessToken } from "../api";
import { useLabFlag } from "../lab-flags";
import { asMatchCard, flareAsMatchCard } from "../lab/mutual-card";
import { theyHaveForYou, theyWantFromYou } from "../lab/match-data";
import type { MatchCard } from "../api";
import { RemoteImage } from "../remote-image";
import { colors, gutter, spacing } from "../theme";
import { ErrorLine, Tap } from "../ui";

/**
 * TRADE POSSIBILITIES (experiment "mutual"): both sides of a possible
 * trade with one player, side by side. Tap cards to choose them, then
 * Message: the existing direct conversation opens with a draft naming
 * the cards (nothing is sent until Send is tapped there).
 */
export function LabCompareScreen({ playerId, name }: { playerId: string; name: string }) {
  const navigation = useNavigation<NativeStackNavigationProp<StackParams>>();
  const insets = useSafeAreaInsets();
  /* Experiment "proposals": the same picks as a structured proposal. */
  const proposals = useLabFlag("proposals");
  const first = name.split(" ")[0];
  const [get, setGet] = useState<MatchCard[] | null>(null);
  const [give, setGive] = useState<MatchCard[] | null>(null);
  const [pickedGet, setPickedGet] = useState<Set<string>>(new Set());
  const [pickedGive, setPickedGive] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    void Promise.all([theyHaveForYou(playerId), theyWantFromYou(playerId)]).then(([have, want]) => {
      if (!live) return;
      const g = have.map(asMatchCard);
      const v = want.map(flareAsMatchCard);
      setGet(g);
      setGive(v);
      /* Everything chosen to start: the obvious trade is the whole match. */
      setPickedGet(new Set(g.map((card) => card.cardId)));
      setPickedGive(new Set(v.map((card) => card.cardId)));
    });
    return () => {
      live = false;
    };
  }, [playerId]);

  const toggle = (set: Set<string>, update: (next: Set<string>) => void, cardId: string) => {
    const next = new Set(set);
    if (next.has(cardId)) next.delete(cardId);
    else next.add(cardId);
    update(next);
  };

  const chosenGet = (get ?? []).filter((card) => pickedGet.has(card.cardId));
  const chosenGive = (give ?? []).filter((card) => pickedGive.has(card.cardId));
  const total = chosenGet.length + chosenGive.length;

  const draft = () => {
    const names = (cards: MatchCard[]) => cards.map((card) => card.name).join(", ");
    const parts = [`Hi ${first}, up for a trade?`];
    if (chosenGet.length) parts.push(`I'm after your ${names(chosenGet)}.`);
    if (chosenGive.length) parts.push(`I have your ${names(chosenGive)}.`);
    return parts.join(" ");
  };

  const message = async () => {
    if (busy || total === 0) return;
    if (!(await storedAccessToken())) {
      navigation.navigate("SignIn");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const result = await openDirectThread(playerId);
      if (!result.threadId) throw new Error(result.message ?? "Could not open the conversation.");
      navigation.navigate("LocalThread", { threadId: result.threadId, draft: draft() });
    } catch (caught) {
      setError(serverMessage(caught) ?? "Could not open the conversation. Try again in a moment.");
    } finally {
      setBusy(false);
    }
  };

  if (!get || !give) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.canvas }}>
        <ActivityIndicator color={colors.accent} />
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.canvas }}>
      <ScrollView contentContainerStyle={{ padding: gutter, gap: spacing(5), paddingBottom: spacing(30) }}>
        <Side
          title={`You get from ${first}`}
          empty={`${first} has nothing on your Flares right now.`}
          cards={get}
          picked={pickedGet}
          onToggle={(cardId) => toggle(pickedGet, setPickedGet, cardId)}
        />
        <View style={{ alignItems: "center" }}>
          <Ionicons name="swap-vertical" size={20} color={colors.textMuted} />
        </View>
        <Side
          title={`You give ${first}`}
          empty={`You have nothing on ${first}'s Flares right now.`}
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
        <Text style={{ color: colors.textSecondary, fontSize: 12, textAlign: "center" }}>
          {`${chosenGet.length} to get · ${chosenGive.length} to give`}
        </Text>
        <View style={{ flexDirection: "row", gap: spacing(2) }}>
          {proposals ? (
            <FooterButton
              label="Propose trade"
              secondary
              disabled={total === 0}
              onPress={() =>
                navigation.navigate("LabProposal", {
                  playerId,
                  name,
                  get: JSON.stringify(chosenGet),
                  give: JSON.stringify(chosenGive),
                })
              }
            />
          ) : null}
          <FooterButton
            label={busy ? "Opening…" : `Message ${first}`}
            disabled={total === 0 || busy}
            onPress={() => void message()}
          />
        </View>
      </View>
    </View>
  );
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
  cards: MatchCard[];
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

