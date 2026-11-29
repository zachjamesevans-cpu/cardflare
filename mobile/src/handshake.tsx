import { Canvas, Path, Skia } from "@shopify/react-native-skia";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Modal, Text, View } from "react-native";

import { getHandshake, threadTradeFailureMessage, type TradeConfirmed } from "./api";
import { EmberBurst, tradeBurst } from "./ember-burst";
import { FloatBackdrop, FloatClose } from "./float-backdrop";
import { HANDSHAKE_SECONDS } from "./handshake-link";
import { colors, spacing } from "./theme";

/**
 * The trade handshake's code, for the side who said "We traded": the
 * founder (2026-11-29), "when the qr code opens, it should show a
 * countdown of 30 seconds before the qr code changes." The other side
 * scans it with the Scan screen (or any phone camera), and this screen
 * turns into the burst the moment they do: it asks every two seconds.
 * The website shows the same (src/components/trades/handshake.tsx).
 */

const POLL_MS = 2000;
const QR_SIZE = 240;

type Shown = { rows: string[]; expiresAt: number };

export function HandshakeCodeModal({
  tradeId,
  withName,
  visible,
  onClose,
  onConfirmed,
}: {
  tradeId: string;
  withName: string | null;
  visible: boolean;
  onClose: () => void;
  onConfirmed: () => void;
}) {
  const [shown, setShown] = useState<Shown | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<TradeConfirmed | null>(null);
  const [now, setNow] = useState(() => Date.now());

  const poll = useCallback(async () => {
    try {
      const { state } = await getHandshake(tradeId);
      setError(null);
      if (state.status === "confirmed") {
        setDone(state);
        return;
      }
      setShown({ rows: state.rows, expiresAt: Date.now() + state.expiresInMs });
    } catch (caught) {
      setError(threadTradeFailureMessage(caught));
    }
  }, [tradeId]);

  useEffect(() => {
    if (!visible || done) return;
    void poll();
    const asking = setInterval(() => void poll(), POLL_MS);
    const ticking = setInterval(() => setNow(Date.now()), 250);
    return () => {
      clearInterval(asking);
      clearInterval(ticking);
    };
  }, [visible, done, poll]);

  const left = shown ? Math.max(0, shown.expiresAt - now) : 0;
  /* A fresh code the moment the countdown runs out, not a poll later. */
  useEffect(() => {
    if (visible && shown && left === 0) void poll();
  }, [visible, shown, left, poll]);

  if (done) {
    return (
      <EmberBurst
        burst={tradeBurst(done)}
        onDone={() => {
          setDone(null);
          onConfirmed();
        }}
      />
    );
  }

  const seconds = Math.ceil(left / 1000);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <FloatBackdrop />
      <View
        style={{ position: "absolute", top: spacing(16), right: spacing(4), zIndex: 1 }}
      >
        <FloatClose onPress={onClose} />
      </View>
      <View
        style={{
          flex: 1,
          alignItems: "center",
          justifyContent: "center",
          gap: spacing(5),
          paddingHorizontal: spacing(6),
        }}
      >
        <View style={{ alignItems: "center", gap: spacing(1) }}>
          <Text
            style={{ color: colors.textPrimary, fontSize: 20, fontWeight: "800", textAlign: "center" }}
          >
            {withName ? `Show this to ${withName}` : "Show this to them"}
          </Text>
          <Text style={{ color: colors.textSecondary, fontSize: 14, textAlign: "center" }}>
            They scan it with cardflare and the trade is confirmed in person.
          </Text>
        </View>

        <View
          style={{
            backgroundColor: "white",
            borderRadius: 20,
            padding: spacing(4),
            shadowColor: colors.accent,
            shadowOpacity: 0.45,
            shadowRadius: 24,
            shadowOffset: { width: 0, height: 0 },
          }}
        >
          {shown ? (
            <QrCode rows={shown.rows} size={QR_SIZE} />
          ) : (
            <View style={{ width: QR_SIZE, height: QR_SIZE }} />
          )}
        </View>

        <Countdown left={left} seconds={seconds} />

        {error ? (
          <Text style={{ color: colors.danger, fontSize: 14, textAlign: "center" }}>{error}</Text>
        ) : null}
      </View>
    </Modal>
  );
}

/** A QR code's modules as one Skia path, black on the white card. */
export function QrCode({ rows, size }: { rows: string[]; size: number }) {
  const path = useMemo(() => {
    const n = rows.length;
    const cell = size / n;
    const built = Skia.Path.Make();
    rows.forEach((row, y) => {
      for (let x = 0; x < row.length; x += 1) {
        if (row[x] === "1") built.addRect(Skia.XYWHRect(x * cell, y * cell, cell + 0.5, cell + 0.5));
      }
    });
    return built;
  }, [rows, size]);
  return (
    <Canvas style={{ width: size, height: size }} accessibilityLabel="Trade code">
      <Path path={path} color="black" />
    </Canvas>
  );
}

/** "New code in 24s" beside a ring that drains over thirty seconds. */
function Countdown({ left, seconds }: { left: number; seconds: number }) {
  const ring = useMemo(() => {
    const circle = Skia.Path.Make();
    circle.addArc(Skia.XYWHRect(4, 4, 40, 40), -90, 360);
    return circle;
  }, []);
  const fraction = Math.min(1, left / (HANDSHAKE_SECONDS * 1000));
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: spacing(3) }}>
      <View style={{ width: 48, height: 48, alignItems: "center", justifyContent: "center" }}>
        <Canvas style={{ position: "absolute", width: 48, height: 48 }}>
          <Path path={ring} style="stroke" strokeWidth={4} color={colors.border} />
          <Path
            path={ring}
            style="stroke"
            strokeWidth={4}
            strokeCap="round"
            start={0}
            end={fraction}
            color={seconds <= 5 ? colors.ember : colors.accent}
          />
        </Canvas>
        <Text
          style={{
            color: colors.textPrimary,
            fontSize: 15,
            fontWeight: "700",
            fontVariant: ["tabular-nums"],
          }}
        >
          {seconds}
        </Text>
      </View>
      <Text style={{ color: colors.textSecondary, fontSize: 14, fontVariant: ["tabular-nums"] }}>
        {`New code in ${seconds}s`}
      </Text>
    </View>
  );
}
