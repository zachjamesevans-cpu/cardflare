import { useEffect, useRef, type ReactNode } from "react";
import { Animated, type StyleProp, type ViewStyle } from "react-native";

/**
 * Something arriving in space already kept for it, faded rather than
 * popped: the Flare's "who has it" line, a price chart over its
 * placeholder. The website's `.cf-fade-in` (globals.css), 240 ms.
 * Re-key it to fade again for new content.
 */
export function FadeIn({
  children,
  duration = 240,
  style,
}: {
  children: ReactNode;
  duration?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const shown = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(shown, { toValue: 1, duration, useNativeDriver: true }).start();
  }, [shown, duration]);
  return <Animated.View style={[{ opacity: shown }, style]}>{children}</Animated.View>;
}
