import { BlurView } from "expo-blur";
import { useCallback, useEffect, useMemo, useRef, type ReactNode } from "react";
import {
  Animated,
  Easing,
  Modal,
  PanResponder,
  Pressable,
  StyleSheet,
  useWindowDimensions,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { FloatClose } from "./float-backdrop";
import { spacing } from "./theme";

/** How long the open and the close take, in ms. */
export const ZOOM_MS = 220;
/** A pull down this far closes. */
export const ZOOM_PULL_CLOSE = 90;

/** The card's width full screen: as big as fits, 63:88, never huge. */
export function zoomCardWidth(width: number, height: number): number {
  return Math.round(Math.min(width - spacing(12), ((height * 0.78) * 63) / 88, 440));
}

/**
 * A dressed card, full screen (2026-12-06). The founder: tapping the
 * card in a shop sheet opens it "large and centered, animation running
 * in full detail, over a blurred backdrop of the effect itself".
 *
 * So the card is drawn twice: once crisp in the middle, and once huge
 * behind the blur and the dim, so the frame's own colour fills the
 * screen. Tap anywhere, the X, or a pull down closes it; it scales and
 * fades both ways. Rendered while open and unmounted by `onClose`. The
 * website's twin is src/components/players/cosmetic-zoom.tsx.
 */
export function CosmeticZoom({
  onClose,
  card,
}: {
  onClose: () => void;
  /** The card, drawn at the width given. */
  card: (width: number) => ReactNode;
}) {
  const window = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const width = zoomCardWidth(window.width, window.height);
  const glow = Math.round(Math.max(window.width, (window.height * 63) / 88) * 1.5);

  const shown = useRef(new Animated.Value(0)).current;
  const pull = useRef(new Animated.Value(0)).current;
  const closing = useRef(false);

  useEffect(() => {
    Animated.timing(shown, {
      toValue: 1,
      duration: ZOOM_MS,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [shown]);

  const close = useCallback(() => {
    if (closing.current) return;
    closing.current = true;
    Animated.timing(shown, {
      toValue: 0,
      duration: ZOOM_MS,
      easing: Easing.in(Easing.cubic),
      useNativeDriver: true,
    }).start(() => onClose());
  }, [shown, onClose]);

  const swipe = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) => g.dy > 8 && Math.abs(g.dy) > Math.abs(g.dx),
        onPanResponderMove: (_, g) => pull.setValue(Math.max(0, g.dy)),
        onPanResponderRelease: (_, g) => {
          if (g.dy >= ZOOM_PULL_CLOSE || (g.dy > 16 && g.vy > 0.8)) close();
          else Animated.spring(pull, { toValue: 0, useNativeDriver: true }).start();
        },
        onPanResponderTerminate: () =>
          Animated.spring(pull, { toValue: 0, useNativeDriver: true }).start(),
      }),
    [pull, close],
  );

  const scale = shown.interpolate({ inputRange: [0, 1], outputRange: [0.86, 1] });
  const fade = Animated.multiply(
    shown,
    pull.interpolate({ inputRange: [0, 400], outputRange: [1, 0.35], extrapolate: "clamp" }),
  );

  return (
    <Modal visible transparent animationType="none" onRequestClose={close}>
      <Animated.View style={[StyleSheet.absoluteFill, { opacity: fade }]} {...swipe.panHandlers}>
        {/* The effect itself, huge, under the blur: its colour fills the screen.
            Drawn at the crisp card's size and SCALED up, never drawn at
            `glow`: a film is a WebView, and one painted at 1.5x the
            screen held the shared web process for seconds, so the
            crisp card's lava arrived ~4s after the zoom opened. Under
            a blur nobody can tell a scaled bitmap from a sharp one. */}
        <View
          pointerEvents="none"
          style={{
            position: "absolute",
            left: (window.width - width) / 2,
            top: (window.height - (width * 88) / 63) / 2,
            opacity: 0.6,
            transform: [{ scale: glow / width }],
          }}
        >
          {card(width)}
        </View>
        <BlurView intensity={90} tint="dark" style={StyleSheet.absoluteFill} pointerEvents="none" />
        <View
          pointerEvents="none"
          style={[StyleSheet.absoluteFill, { backgroundColor: "rgba(0,0,0,0.4)" }]}
        />

        <Pressable
          onPress={close}
          accessibilityRole="button"
          accessibilityLabel="Close"
          style={[StyleSheet.absoluteFill, { alignItems: "center", justifyContent: "center" }]}
        >
          <Animated.View
            style={{ transform: [{ translateY: pull }, { scale }] }}
          >
            {card(width)}
          </Animated.View>
        </Pressable>

        <View style={{ position: "absolute", top: insets.top + spacing(2), right: spacing(4) }}>
          <FloatClose onPress={close} />
        </View>
      </Animated.View>
    </Modal>
  );
}
