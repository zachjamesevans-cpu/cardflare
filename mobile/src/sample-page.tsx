import { useEffect, useState } from "react";
import { Text, View } from "react-native";

import { getScanDemo, type PocketOutcome } from "./api";
import { API_BASE } from "./config";
import { RemoteImage } from "./remote-image";
import {
  SAMPLE_LINE,
  SAMPLE_PAGE,
  SAMPLE_READING,
  sampleMatchedLine,
  SCAN_AGAIN,
  SCAN_REFUSALS,
} from "./scan-copy";
import { colors, spacing } from "./theme";
import { Button, Loading } from "./ui";

/**
 * "Try a sample page": a real binder page, read by the real scanner
 * (the website's src/lib/cards/scan-demo.ts), its nine pockets shown as
 * the check shows them. Costs nothing: the answer is the same for
 * everybody and kept. The website draws the same
 * (src/components/cards/sample-page.tsx).
 */
type Demo = { photo: string; pockets: PocketOutcome[] };

/* Read when drawn, never at load: the theme can change under it. */
const ring = (status: string | undefined): string =>
  status === "matched"
    ? colors.accent
    : status === "ambiguous"
      ? colors.warning
      : status === "unrecognized"
        ? colors.danger
        : colors.border;

export function SamplePage({
  action,
}: {
  /** "Scan your own card", or nothing when the free scans are gone. */
  action: { label: string; onPress: () => void } | null;
}) {
  const [demo, setDemo] = useState<Demo | null | "failed">(null);
  const [attempt, setAttempt] = useState(0);
  const [width, setWidth] = useState(0);

  useEffect(() => {
    let live = true;
    getScanDemo()
      .then((next) => {
        if (live) setDemo(next);
      })
      .catch(() => {
        if (live) setDemo("failed");
      });
    return () => {
      live = false;
    };
  }, [attempt]);

  if (demo === null) {
    return (
      <View style={{ flex: 1, justifyContent: "center" }}>
        <Loading label={SAMPLE_READING} />
      </View>
    );
  }
  if (demo === "failed") {
    return (
      <View style={{ flex: 1, justifyContent: "center", gap: spacing(3) }}>
        <Text
          accessibilityLiveRegion="polite"
          style={{ color: colors.textPrimary, fontSize: 16, textAlign: "center" }}
        >
          {SCAN_REFUSALS.unavailable}
        </Text>
        <Button label={SCAN_AGAIN} variant="secondary" onPress={() => setAttempt((n) => n + 1)} />
      </View>
    );
  }

  const cards = demo.pockets.filter((pocket) => pocket.status !== "empty");
  const matched = cards.filter((pocket) => pocket.status === "matched").length;
  const gap = spacing(2.5);
  const cell = width > 0 ? (width - gap * 2) / 3 : 0;
  return (
    <View style={{ gap: spacing(3), alignItems: "center" }}>
      <Text accessibilityRole="header" style={{ color: colors.textPrimary, fontSize: 20, fontWeight: "800" }}>
        {SAMPLE_PAGE}
      </Text>
      <RemoteImage
        uri={`${API_BASE}${demo.photo}`}
        contentFit="contain"
        accessibilityLabel="A binder page of nine cards"
        style={{ width: 200, height: 270, borderRadius: 12 }}
      />
      <Text style={{ color: colors.textPrimary, fontSize: 14, fontWeight: "700" }}>
        {sampleMatchedLine(matched, cards.length)}
      </Text>
      <View
        onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
        style={{ alignSelf: "stretch", flexDirection: "row", flexWrap: "wrap", gap }}
      >
        {cell > 0
          ? demo.pockets.map((pocket) => {
              const match = pocket.state === "found" ? pocket.matches[0] : null;
              const printing =
                match?.card.printings.find((p) => p.id === match.printingId) ??
                match?.card.printings[0];
              return (
                <View key={pocket.slot} style={{ width: cell, gap: 4, alignItems: "center" }}>
                  <View
                    style={{
                      width: cell,
                      height: (cell * 7) / 5,
                      borderRadius: 8,
                      borderWidth: 2,
                      borderColor: ring(pocket.status),
                      backgroundColor: colors.elevated,
                      overflow: "hidden",
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    {printing?.imageUrl ? (
                      <RemoteImage
                        uri={printing.imageUrl}
                        style={{ width: "100%", height: "100%" }}
                      />
                    ) : (
                      <Text style={{ color: colors.textMuted, fontSize: 12 }}>{pocket.position}</Text>
                    )}
                  </View>
                  <Text numberOfLines={1} style={{ color: colors.textSecondary, fontSize: 12 }}>
                    {match ? match.card.exactName : "—"}
                  </Text>
                </View>
              );
            })
          : null}
      </View>
      <Text style={{ color: colors.textMuted, fontSize: 12, textAlign: "center" }}>{SAMPLE_LINE}</Text>
      {action ? (
        <View style={{ alignSelf: "stretch" }}>
          <Button label={action.label} onPress={action.onPress} />
        </View>
      ) : null}
    </View>
  );
}
