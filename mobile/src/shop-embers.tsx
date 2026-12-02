import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { useEffect, useState } from "react";
import { ActivityIndicator, ScrollView, Text, useWindowDimensions, View } from "react-native";

import { buyEmbers, embersDemo, emberPrices, startEmbersSync } from "./embers-iap";
import {
  BOUGHT_EMBERS_NOTE,
  EMBER_PACKS,
  EMBERS_INTRO,
  EMBERS_PENDING,
  EMBERS_UNAVAILABLE,
  EMBERS_UNCONFIRMED,
  TRY_AGAIN,
  bonusLabel,
  embersAddedLine,
  type EmberPack,
} from "./shop-rules";
import { colors, gutter, radius, spacing } from "./theme";
import { Muted, Tap } from "./ui";

/**
 * The Embers tab (2026-12-03): Embers for money, as StoreKit
 * consumables (embers-iap.ts). Apple's own price string when the store
 * answers; the website's price and a calm line when it does not (the
 * simulator, or products not yet live in App Store Connect). Demo mode
 * "buys" on the spot without a payment sheet.
 */
export function EmbersTab({
  playerId,
  onAdded,
}: {
  playerId: string;
  /** Embers landed: the screen re-reads the balance. */
  onAdded: () => void;
}) {
  const { width } = useWindowDimensions();
  const demo = embersDemo();
  /* undefined = still asking the store; null = no store here. */
  const [prices, setPrices] = useState<Record<string, string> | null | undefined>(
    demo ? null : undefined,
  );
  const [busy, setBusy] = useState<string | null>(null);
  const [line, setLine] = useState<{ text: string; good: boolean } | null>(null);

  useEffect(() => {
    let alive = true;
    if (!demo) {
      void emberPrices().then((answer) => alive && setPrices(answer));
      /* Anything paid for and never delivered lands now. */
      void startEmbersSync().then((added) => {
        if (alive && added > 0) {
          setLine({ text: embersAddedLine(added), good: true });
          onAdded();
        }
      });
    }
    return () => {
      alive = false;
    };
  }, [demo, onAdded]);

  const canBuy = demo || Boolean(prices);

  const buy = async (pack: EmberPack) => {
    if (!canBuy || busy) return;
    setBusy(pack.id);
    setLine(null);
    const outcome = await buyEmbers(pack, playerId);
    setBusy(null);
    switch (outcome.kind) {
      case "added":
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        setLine({ text: embersAddedLine(outcome.embers), good: true });
        onAdded();
        return;
      case "cancelled":
        return;
      case "pending":
        setLine({ text: EMBERS_PENDING, good: false });
        return;
      case "unconfirmed":
        setLine({ text: EMBERS_UNCONFIRMED, good: false });
        return;
      case "unavailable":
        setPrices(null);
        setLine({ text: EMBERS_UNAVAILABLE, good: false });
        return;
      default:
        setLine({ text: TRY_AGAIN, good: false });
    }
  };

  const column = Math.floor((width - gutter * 2 - spacing(3)) / 2);

  return (
    <ScrollView contentContainerStyle={{ padding: gutter, paddingBottom: spacing(12), gap: spacing(4) }}>
      <Muted>{EMBERS_INTRO}</Muted>

      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing(3) }}>
        {EMBER_PACKS.map((pack, index) => {
          const price = prices?.[pack.appleProductId] ?? pack.priceLabel;
          const pending = busy === pack.id;
          return (
            <Tap
              key={pack.id}
              onPress={() => void buy(pack)}
              disabled={!canBuy || busy !== null}
              accessibilityLabel={`${pack.embers} Embers, ${price}`}
              style={{
                width: column,
                borderRadius: radius.card,
                borderWidth: 1,
                borderColor: index === EMBER_PACKS.length - 1 ? colors.ember : colors.border,
                backgroundColor: colors.elevated,
                padding: spacing(4),
                gap: spacing(3),
                alignItems: "center",
                opacity: canBuy ? 1 : 0.75,
              }}
            >
              <View style={{ height: 20, alignItems: "center" }}>
                {pack.bonus > 0 ? (
                  <View
                    style={{
                      borderRadius: 999,
                      backgroundColor: colors.accentTint,
                      paddingHorizontal: spacing(2),
                      paddingVertical: 2,
                    }}
                  >
                    <Text style={{ color: colors.success, fontSize: 12, fontWeight: "800" }}>
                      {bonusLabel(pack.bonus)}
                    </Text>
                  </View>
                ) : null}
              </View>
              <View style={{ height: 48, justifyContent: "center" }}>
                <Ionicons name="flame" size={22 + index * 8} color={colors.ember} />
              </View>
              <Text
                style={{
                  color: colors.textPrimary,
                  fontSize: 26,
                  fontWeight: "900",
                  fontVariant: ["tabular-nums"],
                }}
              >
                {pack.embers.toLocaleString("en-US")}
              </Text>
              <Text style={{ color: colors.textMuted, fontSize: 13, marginTop: -spacing(2) }}>Embers</Text>
              <View
                style={{
                  alignSelf: "stretch",
                  borderRadius: 999,
                  backgroundColor: canBuy ? colors.accent : colors.surface,
                  paddingVertical: spacing(2),
                  alignItems: "center",
                }}
              >
                {pending ? (
                  <ActivityIndicator size="small" color={colors.accentContrast} />
                ) : (
                  <Text
                    style={{
                      color: canBuy ? colors.accentContrast : colors.textSecondary,
                      fontSize: 15,
                      fontWeight: "800",
                    }}
                  >
                    {price}
                  </Text>
                )}
              </View>
            </Tap>
          );
        })}
      </View>

      {line ? (
        <Text
          style={{
            color: line.good ? colors.success : colors.warning,
            fontSize: 15,
            fontWeight: "700",
          }}
        >
          {line.text}
        </Text>
      ) : null}
      {prices === null && !demo && !line ? <Muted>{EMBERS_UNAVAILABLE}</Muted> : null}
      {prices === undefined ? <ActivityIndicator color={colors.accent} /> : null}

      <View style={{ flexDirection: "row", gap: spacing(2), alignItems: "flex-start" }}>
        <Ionicons name="information-circle-outline" size={16} color={colors.textMuted} />
        <Text style={{ flex: 1, color: colors.textMuted, fontSize: 13, lineHeight: 18 }}>
          {BOUGHT_EMBERS_NOTE}
        </Text>
      </View>
    </ScrollView>
  );
}
