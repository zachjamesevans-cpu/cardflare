import { useFocusEffect, useNavigation } from "@react-navigation/native";
import type {
  NativeStackNavigationProp,
  NativeStackScreenProps,
} from "@react-navigation/native-stack";
import { CameraView, useCameraPermissions } from "expo-camera";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Linking, StyleSheet, Text, View } from "react-native";

import type { StackParams } from "../../App";
import {
  forgetRoom,
  redeemHandshake,
  rememberRoom,
  rememberRoomGame,
  threadTradeFailureMessage,
  type TradeConfirmed,
} from "../api";
import { EmberBurst, tradeBurst } from "../ember-burst";
import { readHandshake } from "../handshake-link";
import { markArrival, openRoom } from "../open-room";
import { FOREIGN_CODE, readScannedCode } from "../scan-code";

import { AsyncButton, Body, Button, Card, Title } from "../ui";
import { colors, gutter, spacing } from "../theme";

/** How long "That isn't a cardflare code" stays up after a foreign scan. */
const FOREIGN_NOTICE_MS = 2500;

/**
 * The QR scanner. A cardflare code arrives as a URL (cardflare.gg/e/CODE)
 * from the printed poster, or as a bare code; anything else is refused
 * by name (src/scan-code.ts) rather than guessed at. First scan wins —
 * the camera keeps firing events after a hit, and navigating twice would
 * stack two room screens — and coming back to the screen (Back from the
 * room) re-arms it, or the camera would sit there deaf.
 */
export function ScanScreen({
  onCode,
  forTrade = false,
}: {
  onCode: (code: string) => void;
  /** Opened from a trade's "Scan their code": the hint says so. */
  forTrade?: boolean;
}) {
  const navigation = useNavigation<NativeStackNavigationProp<StackParams>>();
  const [permission, requestPermission] = useCameraPermissions();
  const fired = useRef(false);
  const [foreign, setForeign] = useState(false);
  /* The trade handshake: a scanned code confirms it, and the burst says
     what it came to (src/handshake-link.ts). */
  const [confirmed, setConfirmed] = useState<TradeConfirmed | null>(null);
  const [tradeNote, setTradeNote] = useState<string | null>(null);
  const foreignTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useFocusEffect(
    useCallback(() => {
      fired.current = false;
    }, []),
  );

  useEffect(
    () => () => {
      if (foreignTimer.current) clearTimeout(foreignTimer.current);
    },
    [],
  );

  const enterCode = () => {
    /* The Room with no remembered code is the code form: the same door
       Nights' "Enter event code" uses. */
    void forgetRoom()
      .catch(() => {})
      .finally(() => openRoom(navigation));
  };

  if (!permission?.granted) {
    return (
      <View style={{ padding: gutter }}>
        <Card>
          <Title>Camera access</Title>
          <Body>
            The camera is only used to read the code on the store&rsquo;s counter.
          </Body>
          {permission && !permission.canAskAgain ? (
            /* iOS asks once. After a refusal the only way back is the
               Settings app, so the button has to go there rather than
               call a prompt that will never show again. */
            <AsyncButton
              label="Open Settings"
              pendingLabel="Opening…"
              onPress={() => Linking.openSettings().catch(() => {})}
            />
          ) : (
            <AsyncButton
              label="Allow camera"
              pendingLabel="Asking…"
              onPress={() => requestPermission()}
            />
          )}
          <Button label="Enter a code instead" variant="secondary" onPress={enterCode} />
        </Card>
      </View>
    );
  }

  return (
    <View style={styles.fill}>
      <CameraView
        style={styles.fill}
        barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
        onBarcodeScanned={({ data }) => {
          if (fired.current) return;

          const handshake = readHandshake(data);
          if (handshake) {
            fired.current = true;
            setForeign(false);
            setTradeNote(null);
            redeemHandshake(handshake)
              .then(({ trade }) => setConfirmed(trade))
              .catch((caught) => {
                setTradeNote(threadTradeFailureMessage(caught));
                /* Re-armed after a beat, so the same stale code is not
                   sent again forty times a second. */
                setTimeout(() => {
                  fired.current = false;
                }, FOREIGN_NOTICE_MS);
              });
            return;
          }

          const scanned = readScannedCode(data);
          if (scanned.kind === "foreign") {
            /* The camera reports the same code many times a second, so
               the notice is held for a moment rather than flickered. */
            setForeign(true);
            if (foreignTimer.current) clearTimeout(foreignTimer.current);
            foreignTimer.current = setTimeout(() => setForeign(false), FOREIGN_NOTICE_MS);
            return;
          }

          setForeign(false);
          fired.current = true;
          // Remembered before navigating so the Room tab finds it.
          /* Read off the counter: the phone is in the shop. */
          markArrival(scanned.code);
          void Promise.all([rememberRoom(scanned.code), rememberRoomGame(scanned.game)])
            .then(() => onCode(scanned.code))
            .catch(() => {
              /* The keychain refused; let the next scan try again
                 rather than leaving the camera deaf. */
              fired.current = false;
            });
        }}
      />
      <View style={styles.hint}>
        {tradeNote ? (
          <Text style={styles.foreign} accessibilityLiveRegion="polite">
            {tradeNote}
          </Text>
        ) : foreign ? (
          <Text style={styles.foreign} accessibilityLiveRegion="polite">
            {FOREIGN_CODE}
          </Text>
        ) : (
          <Body>
            {forTrade
              ? "Point at the trade code on their screen."
              : "Point at the code on the counter."}
          </Body>
        )}
        {forTrade ? null : (
          <Button label="Enter a code instead" variant="secondary" onPress={enterCode} />
        )}
      </View>
      <EmberBurst
        burst={confirmed ? tradeBurst(confirmed) : null}
        onDone={() => {
          setConfirmed(null);
          if (navigation.canGoBack()) navigation.goBack();
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  hint: {
    position: "absolute",
    bottom: spacing(10),
    alignSelf: "center",
    alignItems: "center",
    gap: spacing(2),
    get backgroundColor() {
      return colors.surface;
    },
    borderRadius: 10,
    paddingVertical: spacing(2),
    paddingHorizontal: spacing(4),
  },
  foreign: { color: colors.danger, fontSize: 15, fontWeight: "600" },
});

/**
 * A trade's handshake link opened by the phone's own camera
 * (cardflare.gg/t/TOKEN, claimed by the app): confirmed as the screen
 * opens, the burst, and back to wherever the app was.
 */
export function HandshakeLinkScreen({
  route,
  navigation,
}: NativeStackScreenProps<StackParams, "Handshake">) {
  const token = readHandshake(route.params.token);
  const [confirmed, setConfirmed] = useState<TradeConfirmed | null>(null);
  const [note, setNote] = useState<string | null>(
    token ? null : "That isn't a cardflare trade code.",
  );
  const sent = useRef(false);

  useEffect(() => {
    if (!token || sent.current) return;
    sent.current = true;
    redeemHandshake(token)
      .then(({ trade }) => setConfirmed(trade))
      .catch((caught) => setNote(threadTradeFailureMessage(caught)));
  }, [token]);

  const leave = () => {
    setConfirmed(null);
    if (navigation.canGoBack()) navigation.goBack();
    else navigation.navigate("Tabs");
  };

  return (
    <View style={{ padding: gutter, gap: spacing(3) }}>
      <Card>
        {note ? (
          <>
            <Title>Could not confirm</Title>
            <Body>{note}</Body>
            <Button label="Done" variant="secondary" onPress={leave} />
          </>
        ) : (
          <View style={{ flexDirection: "row", alignItems: "center", gap: spacing(2) }}>
            <ActivityIndicator color={colors.textPrimary} />
            <Body>Confirming your trade…</Body>
          </View>
        )}
      </Card>
      <EmberBurst burst={confirmed ? tradeBurst(confirmed) : null} onDone={leave} />
    </View>
  );
}
