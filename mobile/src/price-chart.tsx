import { useEffect, useMemo, useState } from "react";
import { Text, View, type GestureResponderEvent } from "react-native";

import { getCardPriceHistory } from "./api";
import { formatPrice } from "./card-prices";
import {
  chartDate,
  chartPath,
  pointsFor,
  PRICE_PERIODS,
  type PriceHistory,
  type PricePeriod,
} from "./price-history";
import { FadeIn } from "./fade-in";
import { colors, spacing } from "./theme";
import { Tap } from "./ui";

/**
 * The line under a card's price: near mint, day by day, over the period
 * picked beneath it. The website draws the same
 * (src/components/cards/price-chart.tsx). Drawn with Skia, required on
 * first use the way the foil kit is (foil.tsx): if Skia is missing the
 * chart is left out and the period pills still change the move.
 */

const asked = new Map<string, Promise<PriceHistory>>();

/* The last hundred days first; the older ones only when 6M is picked,
   because each hundred costs as much again (2026-12-21). */
function loadHistory(cardId: string, full: boolean): Promise<PriceHistory> {
  const key = full ? `${cardId}:full` : cardId;
  const hit = asked.get(key);
  if (hit) return hit;
  const promise = getCardPriceHistory(cardId, full)
    .then((answer) => answer.history)
    .catch((): PriceHistory => ({ state: "unavailable" }));
  asked.set(key, promise);
  void promise.then((history) => {
    if (history.state === "unavailable") asked.delete(key);
  });
  return promise;
}

type Skia = typeof import("@shopify/react-native-skia");
/* undefined = not tried yet; null = tried and Skia is not usable. */
let skia: Skia | null | undefined;
function getSkia(): Skia | null {
  if (skia === undefined) {
    try {
      skia = require("@shopify/react-native-skia") as Skia;
    } catch {
      skia = null;
    }
  }
  return skia;
}

const HEIGHT = 72;
/* The date row's line height, held while loading so nothing moves. */
const LABEL_HEIGHT = 16;

/** "#rrggbb" at an alpha, for the fill's gradient stops. */
function withAlpha(hex: string, alpha: number): string {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) return hex;
  const value = Math.round(Math.max(0, Math.min(1, alpha)) * 255)
    .toString(16)
    .padStart(2, "0");
  return `${hex}${value}`;
}

export function PriceChart({
  cardId,
  variant,
  currency,
  period,
  onPeriod,
}: {
  cardId: string;
  variant: string;
  currency: string;
  period: PricePeriod;
  onPeriod: (period: PricePeriod) => void;
}) {
  const [history, setHistory] = useState<PriceHistory | null>(null);
  const [width, setWidth] = useState(0);
  const [touched, setTouched] = useState<number | null>(null);

  useEffect(() => {
    let live = true;
    setHistory(null);
    void loadHistory(cardId, false).then((next) => {
      if (live) setHistory(next);
    });
    return () => {
      live = false;
    };
  }, [cardId]);

  /* 6M on a chart holding a hundred days: the rest, drawn when it lands. */
  const needsOlder =
    period === "180d" && history?.state === "ok" && history.partial === true;
  useEffect(() => {
    if (!needsOlder) return;
    let live = true;
    void loadHistory(cardId, true).then((next) => {
      if (live && next.state === "ok") setHistory(next);
    });
    return () => {
      live = false;
    };
  }, [cardId, needsOlder]);

  const points = useMemo(() => {
    if (history?.state !== "ok") return [];
    return pointsFor(history.series[variant] ?? [], period);
  }, [history, variant, period]);

  const kit = getSkia();
  const loading = history === null;
  const drawn = points.length >= 2 && kit !== null;
  const up = drawn && points[points.length - 1].market >= points[0].market;
  const tone = up ? colors.accent : colors.danger;
  const at = touched !== null && drawn ? points[Math.min(touched, points.length - 1)] : null;

  const line = useMemo(() => {
    if (!kit || width === 0 || points.length < 2) return null;
    const d = chartPath(points, width, HEIGHT);
    return {
      stroke: kit.Skia.Path.MakeFromSVGString(d),
      fill: kit.Skia.Path.MakeFromSVGString(`${d} L${width} ${HEIGHT} L0 ${HEIGHT} Z`),
    };
  }, [kit, width, points]);

  /* A finger on the line reads the day under it. */
  const scrub = (event: GestureResponderEvent) => {
    if (width === 0 || points.length < 2) return;
    const share = Math.max(0, Math.min(1, event.nativeEvent.locationX / width));
    setTouched(Math.round(share * (points.length - 1)));
  };

  return (
    <View style={{ gap: spacing(2) }}>
      {loading ? (
        /*
         * The chart's own space while the history is on its way, in the
         * card's colours: a faint flat line where the price will run and
         * the date row held empty. It used to be an elevated block,
         * which on the card read as a black square for a moment before
         * every line. The website's placeholder is the same.
         */
        <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ gap: 4 }}>
          <View style={{ height: HEIGHT, justifyContent: "flex-start" }}>
            <View
              style={{
                marginTop: Math.round(HEIGHT * 0.62) - 1,
                marginHorizontal: 4,
                height: 2,
                borderRadius: 1,
                backgroundColor: colors.border,
              }}
            />
          </View>
          <View style={{ height: LABEL_HEIGHT }} />
        </View>
      ) : drawn && kit ? (
        <View style={{ gap: 4 }}>
          <View
            onLayout={(event) => setWidth(Math.round(event.nativeEvent.layout.width))}
            accessibilityRole="image"
            accessibilityLabel={`Near mint price, ${chartDate(points[0].date)} ${formatPrice(points[0].market, currency)} to ${chartDate(points[points.length - 1].date)} ${formatPrice(points[points.length - 1].market, currency)}`}
            style={{ height: HEIGHT, width: "100%" }}
          >
            {line?.stroke && line.fill ? (
              /* Faded in from nothing, and never opaque: a Skia canvas's
                 first frame can land before its first draw, and that
                 frame was the black square. */
              <FadeIn>
                <kit.Canvas opaque={false} style={{ width, height: HEIGHT, backgroundColor: "transparent" }}>
                  <kit.Path path={line.fill}>
                    <kit.LinearGradient
                      start={kit.vec(0, 0)}
                      end={kit.vec(0, HEIGHT)}
                      colors={[withAlpha(tone, 0.22), withAlpha(tone, 0)]}
                    />
                  </kit.Path>
                  <kit.Path
                    path={line.stroke}
                    color={tone}
                    style="stroke"
                    strokeWidth={2}
                    strokeJoin="round"
                    strokeCap="round"
                  />
                </kit.Canvas>
              </FadeIn>
            ) : null}
            {at ? (
              <View
                pointerEvents="none"
                style={{
                  position: "absolute",
                  top: 0,
                  bottom: 0,
                  width: 1,
                  left: (points.indexOf(at) / (points.length - 1)) * width,
                  backgroundColor: colors.textMuted,
                  opacity: 0.5,
                }}
              />
            ) : null}
            {/* Over the canvas, which keeps touches to itself: the chart
                holds its own touches, so a tap on it does not fold the
                prices, and a finger on it reads the line. */}
            <View
              style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }}
              onStartShouldSetResponder={() => true}
              onResponderGrant={scrub}
              onResponderMove={scrub}
              onResponderRelease={() => setTouched(null)}
              onResponderTerminate={() => setTouched(null)}
              onResponderTerminationRequest={() => true}
            />
          </View>
          {/* The period's ends at its ends; a finger on the line reads
              that day in the middle instead. */}
          <View
            style={{
              height: LABEL_HEIGHT,
              flexDirection: "row",
              justifyContent: at ? "center" : "space-between",
              alignItems: "center",
            }}
          >
            {at ? (
              <Text style={LABEL}>{`${chartDate(at.date)} · ${formatPrice(at.market, currency)}`}</Text>
            ) : (
              <>
                <Text style={LABEL}>{chartDate(points[0].date)}</Text>
                <Text style={LABEL}>{chartDate(points[points.length - 1].date)}</Text>
              </>
            )}
          </View>
        </View>
      ) : null}
      <View
        accessibilityRole="tablist"
        accessibilityLabel="Price period"
        style={{ flexDirection: "row", justifyContent: "center", gap: 4 }}
      >
        {PRICE_PERIODS.map((entry) => {
          const on = entry.key === period;
          return (
            <Tap
              key={entry.key}
              onPress={() => onPeriod(entry.key)}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              accessibilityLabel={entry.label}
              style={{
                paddingHorizontal: spacing(2.5),
                paddingVertical: 3,
                borderRadius: 999,
                backgroundColor: on ? colors.elevated : "transparent",
              }}
            >
              <Text
                style={{
                  color: on ? colors.textPrimary : colors.textMuted,
                  fontSize: 12,
                  fontWeight: "700",
                }}
              >
                {entry.label}
              </Text>
            </Tap>
          );
        })}
      </View>
    </View>
  );
}

const LABEL = {
  /* A getter, as ui.tsx styles do: the palette can change at runtime. */
  get color() {
    return colors.textMuted;
  },
  fontSize: 12,
  lineHeight: LABEL_HEIGHT,
  fontVariant: ["tabular-nums" as const],
};
