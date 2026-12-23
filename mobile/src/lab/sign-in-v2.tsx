import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useEffect, useRef, useState } from "react";
import {
  AccessibilityInfo,
  ActivityIndicator,
  Animated,
  AppState,
  Easing,
  Image,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
  useWindowDimensions,
  type TextInputProps,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { friendlyError, requestResetCode, resetPasswordWithCode, signIn } from "../api";
import { AppleSignInButton } from "../apple-sign-in";
import { authConfigured } from "../config";
import { startProSync } from "../pro";
import { registerForPush } from "../push";
import { colors } from "../theme";

/**
 * EXPERIMENT signInV2Enabled (2026-12-23): the sign-in screen, redone as
 * a full-screen, branded front door. A fan of three real cards from the
 * welcome wall's bundled art across the top (blurred, darkened, fading
 * into black), the wordmark and the tagline over it, and the form sitting
 * on the background with no panel round it. Every call is the original
 * screen's (signIn, the Apple button, the in-app reset by code); only the
 * look is new. The original is screens/sign-in.tsx with the flag off.
 *
 * Built on React Native's own Animated, not Reanimated or Skia: this can
 * be the first screen a fresh install shows, and the launch path loads
 * neither (welcome.tsx).
 */

export const MARGIN = 24;
const FIELD_HEIGHT = 54;
const CORNER = 14;
const CARD_RATIO = 88 / 63;
/** Each composition holds this long, then crossfades to the next. */
const HOLD_MS = 8000;
const FADE_MS = 1800;

const WORDMARK = require("../../assets/wordmark-soft.png");
const WORDMARK_SOURCE = Image.resolveAssetSource(WORDMARK);

/** Three cards a game, bundled with the app: no network, first frame. */
const COMPOSITIONS: readonly (readonly number[])[] = [
  [
    require("../../assets/welcome-cards/onepiece-op01-001a.jpg"),
    require("../../assets/welcome-cards/onepiece-op01-120a.jpg"),
    require("../../assets/welcome-cards/onepiece-op05-119a.jpg"),
  ],
  [
    require("../../assets/welcome-cards/pokemon-sv3pt5-205.jpg"),
    require("../../assets/welcome-cards/pokemon-base1-4.jpg"),
    require("../../assets/welcome-cards/pokemon-swsh7-215.jpg"),
  ],
  [
    require("../../assets/welcome-cards/magicthegathering-lea-161.jpg"),
    require("../../assets/welcome-cards/magicthegathering-lea-232.jpg"),
    require("../../assets/welcome-cards/magicthegathering-lea-174.jpg"),
  ],
  [
    require("../../assets/welcome-cards/lorcana-tfc-115.jpg"),
    require("../../assets/welcome-cards/lorcana-tfc-207.jpg"),
    require("../../assets/welcome-cards/lorcana-tfc-189.jpg"),
  ],
];

export const SIGN_IN_V2_TAGLINE = "Your next trade is closer than you think.";

type Mode = "sign-in" | "reset-email" | "reset-code";

export function SignInV2({
  onSignedIn,
  onCreateAccount,
  onBack,
  startComposition,
}: {
  onSignedIn: () => void;
  onCreateAccount?: () => void;
  onBack?: () => void;
  /** Which game's cards show first (screenshots). */
  startComposition?: number;
}) {
  const insets = useSafeAreaInsets();

  const [mode, setMode] = useState<Mode>("sign-in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [code, setCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const passwordRef = useRef<TextInput>(null);
  const busyRef = useRef(false);

  /* The branding, then the form: short, and never in the way of a tap. */
  const brandIn = useRef(new Animated.Value(0)).current;
  const formIn = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.stagger(120, [
      Animated.timing(brandIn, { toValue: 1, duration: 420, useNativeDriver: true }),
      Animated.timing(formIn, {
        toValue: 1,
        duration: 380,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]).start();
  }, [brandIn, formIn]);

  const finish = async () => {
    await registerForPush();
    void startProSync().catch(() => {});
    onSignedIn();
  };

  /* One submission at a time, whichever button started it. */
  const run = async (work: () => Promise<void>) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError(null);
    try {
      await work();
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const submit = () =>
    run(async () => {
      Keyboard.dismiss();
      try {
        const result = await signIn(email, password);
        if (!result.ok) {
          setError(result.message);
          return;
        }
        await finish();
      } catch (caught) {
        setError(`Could not sign in. ${friendlyError(caught)}`);
      }
    });

  const sendCode = () =>
    run(async () => {
      const result = await requestResetCode(email.trim());
      if (!result.ok) {
        setError(result.message);
        return;
      }
      setCode("");
      setMode("reset-code");
    });

  const reset = () =>
    run(async () => {
      try {
        const result = await resetPasswordWithCode({
          email: email.trim(),
          code: code.trim(),
          password: newPassword,
        });
        if (!result.ok) {
          setError(result.message);
          return;
        }
        await finish();
      } catch (caught) {
        setError(`Could not reset your password. ${friendlyError(caught)}`);
      }
    });

  const toMode = (next: Mode) => {
    setError(null);
    setMode(next);
  };

  const canSignIn = email.includes("@") && password.length > 0 && !busy;

  return (
    <View style={{ flex: 1, backgroundColor: colors.canvas }}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          contentContainerStyle={{ flexGrow: 1, paddingBottom: insets.bottom + 16 }}
        >
          {/* A tap anywhere off a field puts the keyboard away. */}
          <Pressable onPress={Keyboard.dismiss} accessible={false} style={{ flexGrow: 1 }}>
            <AuthHero tagline={SIGN_IN_V2_TAGLINE} start={startComposition} reveal={brandIn} />

            {/* THE FORM, on the background: no panel, no border. */}
            <Animated.View
              style={{
                paddingHorizontal: MARGIN,
                paddingTop: 28,
                gap: 14,
                opacity: formIn,
                transform: [
                  {
                    translateY: formIn.interpolate({
                      inputRange: [0, 1],
                      outputRange: [12, 0],
                    }),
                  },
                ],
              }}
            >
              {mode === "sign-in" ? (
                <>
                  <Text
                    accessibilityRole="header"
                    style={{ color: colors.textPrimary, fontSize: 28, fontWeight: "700" }}
                  >
                    Welcome back
                  </Text>
                  <AppleSignInButton
                    kind="sign-in"
                    divider={false}
                    large
                    onSignedIn={() => onSignedIn()}
                  />
                  <OrDivider />
                  <Field
                    value={email}
                    onChangeText={setEmail}
                    placeholder="Email address"
                    autoCapitalize="none"
                    autoCorrect={false}
                    keyboardType="email-address"
                    textContentType="username"
                    autoComplete="email"
                    returnKeyType="next"
                    onSubmitEditing={() => passwordRef.current?.focus()}
                    blurOnSubmit={false}
                  />
                  <Field
                    ref={passwordRef}
                    value={password}
                    onChangeText={setPassword}
                    placeholder="Password"
                    secureTextEntry={!showPassword}
                    textContentType="password"
                    autoComplete="current-password"
                    autoCapitalize="none"
                    autoCorrect={false}
                    returnKeyType="go"
                    onSubmitEditing={() => {
                      if (canSignIn) void submit();
                    }}
                    trailing={
                      <Pressable
                        onPress={() => setShowPassword((shown) => !shown)}
                        accessibilityRole="button"
                        accessibilityLabel={showPassword ? "Hide password" : "Show password"}
                        hitSlop={10}
                      >
                        <Ionicons
                          name={showPassword ? "eye-off-outline" : "eye-outline"}
                          size={20}
                          color={colors.textMuted}
                        />
                      </Pressable>
                    }
                  />
                  <Pressable
                    onPress={() => toMode("reset-email")}
                    accessibilityRole="link"
                    hitSlop={8}
                    style={{ alignSelf: "flex-end", marginTop: -4 }}
                  >
                    <Text style={{ color: colors.textSecondary, fontSize: 13, fontWeight: "500" }}>
                      Forgot password?
                    </Text>
                  </Pressable>
                  <InlineError
                    message={authConfigured() ? error : "Sign-in is not configured in this build."}
                  />
                  <PrimaryButton
                    label="Sign in"
                    busy={busy}
                    disabled={!canSignIn}
                    onPress={() => void submit()}
                  />
                  {onCreateAccount ? (
                    <Text
                      style={{
                        color: colors.textSecondary,
                        fontSize: 15,
                        textAlign: "center",
                        marginTop: 4,
                      }}
                    >
                      Don&apos;t have an account?{" "}
                      <Text
                        onPress={onCreateAccount}
                        accessibilityRole="link"
                        suppressHighlighting
                        style={{ color: colors.accent, fontWeight: "600" }}
                      >
                        Sign up
                      </Text>
                    </Text>
                  ) : null}
                </>
              ) : (
                <>
                  <Text
                    accessibilityRole="header"
                    style={{ color: colors.textPrimary, fontSize: 28, fontWeight: "700" }}
                  >
                    Reset password
                  </Text>
                  {mode === "reset-email" ? (
                    <>
                      <Field
                        value={email}
                        onChangeText={setEmail}
                        placeholder="Email address"
                        autoCapitalize="none"
                        autoCorrect={false}
                        keyboardType="email-address"
                        textContentType="username"
                        autoComplete="email"
                        returnKeyType="send"
                        onSubmitEditing={() => void sendCode()}
                      />
                      <InlineError message={error} />
                      <PrimaryButton
                        label="Send code"
                        busy={busy}
                        disabled={!email.includes("@") || busy}
                        onPress={() => void sendCode()}
                      />
                    </>
                  ) : (
                    <>
                      <Text style={{ color: colors.textSecondary, fontSize: 15 }}>
                        {`We sent a code to ${email.trim()}.`}
                      </Text>
                      <Field
                        value={code}
                        onChangeText={(next) => setCode(next.replace(/\D/g, "").slice(0, 10))}
                        placeholder="Code"
                        keyboardType="number-pad"
                        textContentType="oneTimeCode"
                        autoComplete="one-time-code"
                      />
                      <Field
                        value={newPassword}
                        onChangeText={setNewPassword}
                        placeholder="New password (at least 8 characters)"
                        secureTextEntry
                        textContentType="newPassword"
                        autoComplete="new-password"
                        passwordRules="minlength: 8;"
                        autoCapitalize="none"
                        autoCorrect={false}
                      />
                      <InlineError message={error} />
                      <PrimaryButton
                        label="Set password"
                        busy={busy}
                        disabled={code.length < 6 || newPassword.length < 8 || busy}
                        onPress={() => void reset()}
                      />
                      <QuietLink label="Send a new code" onPress={() => void sendCode()} />
                    </>
                  )}
                  <QuietLink label="Back to sign in" onPress={() => toMode("sign-in")} />
                </>
              )}
            </Animated.View>

          </Pressable>
        </ScrollView>
      </KeyboardAvoidingView>

      {onBack ? <BackChevron onPress={onBack} /> : null}
    </View>
  );
}

/**
 * The top of both redesigned auth screens: the card fan, the wordmark and
 * a line under it. `compact` is Sign Up's, shorter by about a quarter to
 * make room for its fields, the cards scaled with it.
 */
export function AuthHero({
  tagline,
  start,
  reveal,
  compact = false,
}: {
  tagline: string;
  start?: number;
  /** The branding's fade-in, run by the screen. */
  reveal: Animated.Value;
  compact?: boolean;
}) {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const scale = compact ? 0.74 : 1;
  const heroHeight = Math.round(Math.min(height * 0.38, 360) * scale + insets.top * 0.4);
  /* The same size on both screens. */
  const wordmarkWidth = Math.min(210, width * 0.55);
  return (
    <View style={{ height: heroHeight, overflow: "hidden" }}>
      <CardFan width={width} height={heroHeight} start={start} top={insets.top} scale={scale} />
      <Animated.View
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          bottom: compact ? 12 : 18,
          alignItems: "center",
          gap: compact ? 8 : 10,
          opacity: reveal,
        }}
      >
        <Image
          source={WORDMARK}
          accessibilityLabel="cardflare"
          style={{
            width: wordmarkWidth,
            height: wordmarkWidth * (WORDMARK_SOURCE.height / WORDMARK_SOURCE.width),
            resizeMode: "contain",
          }}
        />
        <Text
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.85}
          style={{
            color: "rgba(242,245,247,0.86)",
            fontSize: 15,
            fontWeight: "500",
            textAlign: "center",
            paddingHorizontal: MARGIN,
          }}
        >
          {tagline}
        </Text>
      </Animated.View>
    </View>
  );
}

/** Back, top left, in the safe area: no "Back" word at the foot. */
export function BackChevron({ onPress }: { onPress: () => void }) {
  const insets = useSafeAreaInsets();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel="Back"
      hitSlop={8}
      style={{
        position: "absolute",
        top: insets.top + 8,
        left: 16,
        width: 36,
        height: 36,
        borderRadius: 18,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: "rgba(0,0,0,0.45)",
      }}
    >
      <Ionicons name="chevron-back" size={20} color={colors.textPrimary} />
    </Pressable>
  );
}

/** Which game's cards show now, kept across screens: Sign In to Sign Up
    carries on with the same cards instead of starting over. */
let lastComposition = 0;

/**
 * Three cards fanned across the top, crossfading to another game's
 * every HOLD_MS. Still under Reduce Motion, paused while the app is in
 * the background, and drawn from bundled art: no network, no layout
 * movement, nothing rendering between fades.
 *
 * SMOOTH (2026-12-23, the founder: the art "buzzes" in and "flashes when
 * it's fully faded in"): two layers that are never remounted. The top
 * one fades in over the bottom, and next time fades out to show it.
 * Only the layer nobody can see is handed new cards, a whole hold
 * (HOLD_MS) before it is shown, so they have drawn. The old way swapped the bottom layer's cards
 * and unmounted the top in the same frame, and the blurred images
 * redrawing was the flash.
 */
export function CardFan({
  width,
  height,
  start,
  top,
  scale = 1,
}: {
  width: number;
  height: number;
  start?: number;
  /** Clear of the status bar: the fan starts under it. */
  top: number;
  /** Sign Up's shorter hero draws the cards smaller. */
  scale?: number;
}) {
  const first = (start ?? lastComposition) % COMPOSITIONS.length;
  /* The two layers' cards, and whether the top one is showing. */
  const [bottom, setBottom] = useState(first);
  const [upper, setUpper] = useState((first + 1) % COMPOSITIONS.length);
  const upperShown = useRef(false);
  const fade = useRef(new Animated.Value(0)).current;
  const [still, setStill] = useState(false);
  const [active, setActive] = useState(AppState.currentState === "active");

  useEffect(() => {
    lastComposition = first;
    let live = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((reduce) => {
        if (live) setStill(reduce);
      })
      .catch(() => {});
    const motion = AccessibilityInfo.addEventListener("reduceMotionChanged", setStill);
    const app = AppState.addEventListener("change", (state) => setActive(state === "active"));
    return () => {
      live = false;
      motion.remove();
      app.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (still || !active) return;
    const timer = setTimeout(() => {
      const showing = upperShown.current;
      /* The hidden layer is the one about to appear: it was given its
         cards at the end of the last fade, so they have long drawn. */
      Animated.timing(fade, {
        toValue: showing ? 0 : 1,
        duration: FADE_MS,
        easing: Easing.inOut(Easing.quad),
        useNativeDriver: true,
      }).start(({ finished }) => {
        if (!finished) return;
        upperShown.current = !showing;
        const now = showing ? bottom : upper;
        lastComposition = now;
        const coming = (now + 1) % COMPOSITIONS.length;
        /* New cards for the layer that just went out of sight. */
        if (showing) setUpper(coming);
        else setBottom(coming);
        setTick((n) => n + 1);
      });
    }, HOLD_MS);
    return () => clearTimeout(timer);
  }, [tick, still, active, fade, bottom, upper]);

  return (
    <View pointerEvents="none" style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }}>
      <Fan cards={COMPOSITIONS[bottom]!} width={width} height={height} top={top} scale={scale} />
      <Animated.View
        style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, opacity: fade }}
      >
        <Fan cards={COMPOSITIONS[upper]!} width={width} height={height} top={top} scale={scale} />
      </Animated.View>
      {/* Darkened for the words over it, then into the black. */}
      <View
        style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "rgba(0,0,0,0.3)" }}
      />
      <LinearGradient
        colors={["rgba(0,0,0,0.3)", "rgba(0,0,0,0)", "rgba(0,0,0,0.7)", colors.canvas]}
        locations={[0, 0.25, 0.62, 0.86]}
        style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }}
      />
    </View>
  );
}

function Fan({
  cards,
  width,
  height,
  top,
  scale = 1,
}: {
  cards: readonly number[];
  width: number;
  height: number;
  top: number;
  scale?: number;
}) {
  const cardWidth = Math.round(Math.min(width * 0.42, 210) * scale);
  const cardHeight = Math.round(cardWidth * CARD_RATIO);
  const centerX = width / 2 - cardWidth / 2;
  /* Under the status bar, and low enough that every card's foot is in
     the fade to black: no edge behind the wordmark. */
  const baseY = top + 36;
  const spread = cardWidth * 0.62;
  /* Drawn in this order, the centre card last so it lies on top: no
     zIndex, which on iOS lifted the cards over the dark and the fade. */
  const place = [
    { left: centerX - spread, top: baseY + 26, rotate: "-12deg" },
    { left: centerX + spread, top: baseY + 26, rotate: "12deg" },
    { left: centerX, top: baseY - 8, rotate: "0deg" },
  ];
  /* Sides first, the centre card on top. Their own layer, so the
     stacking stays among the cards and the dark and the fade lie over
     all three. */
  const order = [0, 2, 1];
  return (
    <View style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }}>
      {[0, 1, 2].map((slot) => {
        const at = place[slot]!;
        return (
          <Image
            key={slot}
            source={cards[order[slot]!]!}
            blurRadius={4}
            style={{
              position: "absolute",
              left: at.left,
              top: at.top,
              width: cardWidth,
              height: cardHeight,
              borderRadius: Math.round(cardWidth * 0.045),
              transform: [{ rotate: at.rotate }],
            }}
          />
        );
      })}
    </View>
  );
}

/** "or" between two hairlines. */
export function OrDivider() {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
      <View style={{ flex: 1, height: 1, backgroundColor: "rgba(255,255,255,0.10)" }} />
      <Text style={{ color: colors.textMuted, fontSize: 13 }}>or</Text>
      <View style={{ flex: 1, height: 1, backgroundColor: "rgba(255,255,255,0.10)" }} />
    </View>
  );
}

/**
 * A field on the background: translucent charcoal, a hairline that
 * turns lime while it has the cursor, and room on the right for an eye.
 */
export const Field = ({
  ref,
  trailing,
  leading,
  ...props
}: TextInputProps & {
  ref?: React.Ref<TextInput>;
  trailing?: React.ReactNode;
  /** A fixed mark before the words: Sign Up's "@". */
  leading?: string;
}) => {
  const [focused, setFocused] = useState(false);
  return (
    <View
      style={{
        height: FIELD_HEIGHT,
        borderRadius: CORNER,
        borderWidth: 1,
        borderColor: focused ? colors.accent : "rgba(255,255,255,0.10)",
        backgroundColor: "rgba(255,255,255,0.06)",
        flexDirection: "row",
        alignItems: "center",
        paddingHorizontal: 16,
        gap: 10,
      }}
    >
      {leading ? (
        <Text style={{ color: colors.textMuted, fontSize: 16, marginRight: -8 }}>{leading}</Text>
      ) : null}
      <TextInput
        ref={ref}
        {...props}
        placeholderTextColor={colors.textMuted}
        onFocus={(event) => {
          setFocused(true);
          props.onFocus?.(event);
        }}
        onBlur={(event) => {
          setFocused(false);
          props.onBlur?.(event);
        }}
        style={{ flex: 1, color: colors.textPrimary, fontSize: 16, height: "100%" }}
      />
      {trailing}
    </View>
  );
};

export function PrimaryButton({
  label,
  busy,
  disabled,
  onPress,
}: {
  label: string;
  busy: boolean;
  disabled: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || busy}
      accessibilityRole="button"
      accessibilityState={{ disabled: disabled || busy, busy }}
      style={({ pressed }) => ({
        height: FIELD_HEIGHT,
        borderRadius: CORNER,
        backgroundColor: colors.accent,
        alignItems: "center",
        justifyContent: "center",
        opacity: disabled && !busy ? 0.45 : pressed ? 0.85 : 1,
        transform: [{ scale: pressed ? 0.985 : 1 }],
      })}
    >
      {busy ? (
        <ActivityIndicator color={colors.accentContrast} />
      ) : (
        <Text style={{ color: colors.accentContrast, fontSize: 16, fontWeight: "600" }}>
          {label}
        </Text>
      )}
    </Pressable>
  );
}

export function InlineError({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <Text accessibilityLiveRegion="polite" style={{ color: colors.danger, fontSize: 14 }}>
      {message}
    </Text>
  );
}

export function QuietLink({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="link" hitSlop={10} style={{ alignSelf: "center", paddingVertical: 8 }}>
      <Text style={{ color: colors.textSecondary, fontSize: 15 }}>{label}</Text>
    </Pressable>
  );
}
