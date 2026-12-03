import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { useRef, useState } from "react";
import {
  Animated,
  Easing,
  Modal,
  Pressable,
  Text,
  useWindowDimensions,
  View,
} from "react-native";

import { CHAT_CARDS_COPY } from "./chat-cards-copy";
import { colors, radius, spacing } from "./theme";
import { Tap } from "./ui";

/** The button's size, square. */
const SIZE = 40;

/**
 * THE "+" LEFT OF THE MESSAGE BOX (2026-12-03), Instagram's.
 *
 * A tap bubbles a small menu out of the button's own corner: it scales
 * up from the bottom left on a spring and fades in, rather than a sheet
 * sliding up from the foot of the screen. Two choices, Binders and
 * Search for a card; a tap anywhere else closes it. The website's
 * composer has the same "+" and the same two words
 * (src/lib/local/chat-cards-copy.ts, twinned here).
 */
export function PlusMenu({
  onPick,
}: {
  onPick: (source: "binders" | "search") => void;
}) {
  const button = useRef<View>(null);
  const window = useWindowDimensions();
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);
  const grow = useRef(new Animated.Value(0)).current;

  const open = () => {
    void Haptics.selectionAsync().catch(() => {});
    button.current?.measureInWindow((x, y) => {
      setAt({ x, y });
      grow.setValue(0);
      Animated.spring(grow, {
        toValue: 1,
        friction: 7,
        tension: 140,
        useNativeDriver: true,
      }).start();
    });
  };

  const close = (then?: () => void) => {
    Animated.timing(grow, {
      toValue: 0,
      duration: 120,
      easing: Easing.in(Easing.quad),
      useNativeDriver: true,
    }).start(() => {
      setAt(null);
      then?.();
    });
  };

  const choose = (source: "binders" | "search") => close(() => onPick(source));

  return (
    <>
      <View ref={button} collapsable={false}>
        <Tap
          onPress={open}
          accessibilityRole="button"
          accessibilityLabel={CHAT_CARDS_COPY.plus}
          style={{
            width: SIZE,
            height: SIZE,
            borderRadius: SIZE / 2,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: at ? colors.accent : colors.elevated,
            borderWidth: 1,
            borderColor: at ? colors.accent : colors.border,
          }}
        >
          <Ionicons
            name="add"
            size={24}
            color={at ? colors.accentContrast : colors.textPrimary}
          />
        </Tap>
      </View>
      <Modal
        visible={at !== null}
        transparent
        animationType="none"
        onRequestClose={() => close()}
      >
        <Pressable
          style={{ flex: 1 }}
          onPress={() => close()}
          accessibilityLabel="Close"
        >
          {at ? (
            <Animated.View
              style={{
                position: "absolute",
                left: at.x,
                bottom: window.height - at.y + spacing(2),
                minWidth: 220,
                borderRadius: radius.panel,
                borderWidth: 1,
                borderColor: colors.border,
                backgroundColor: colors.elevated,
                paddingVertical: spacing(1.5),
                shadowColor: "#000",
                shadowOpacity: 0.45,
                shadowRadius: 18,
                shadowOffset: { width: 0, height: 8 },
                opacity: grow.interpolate({
                  inputRange: [0, 0.4, 1],
                  outputRange: [0, 1, 1],
                  extrapolate: "clamp",
                }),
                transformOrigin: "0% 100%",
                transform: [
                  {
                    scale: grow.interpolate({
                      inputRange: [0, 1],
                      outputRange: [0.2, 1],
                    }),
                  },
                ],
              }}
            >
              {/* Its own taps: a press on the menu never closes it unasked. */}
              <Pressable onPress={() => {}}>
                <Choice
                  icon="albums-outline"
                  label={CHAT_CARDS_COPY.binders}
                  onPress={() => choose("binders")}
                />
                <View
                  style={{
                    height: 1,
                    backgroundColor: colors.border,
                    marginHorizontal: spacing(3),
                  }}
                />
                <Choice
                  icon="search"
                  label={CHAT_CARDS_COPY.search}
                  onPress={() => choose("search")}
                />
              </Pressable>
            </Animated.View>
          ) : null}
        </Pressable>
      </Modal>
    </>
  );
}

function Choice({
  icon,
  label,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
}) {
  return (
    <Tap
      onPress={onPress}
      accessibilityRole="button"
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: spacing(3),
        paddingHorizontal: spacing(4),
        paddingVertical: spacing(3),
      }}
    >
      <View
        style={{
          width: 32,
          height: 32,
          borderRadius: 16,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: colors.accentTint,
        }}
      >
        <Ionicons name={icon} size={17} color={colors.accent} />
      </View>
      <Text style={{ color: colors.textPrimary, fontSize: 16, fontWeight: "600" }}>
        {label}
      </Text>
    </Tap>
  );
}
