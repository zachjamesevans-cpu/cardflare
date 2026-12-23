import { Ionicons } from "@expo/vector-icons";
import { useEffect, useRef, useState } from "react";
import {
  AccessibilityInfo,
  ActivityIndicator,
  Animated,
  Easing,
  Keyboard,
  KeyboardAvoidingView,
  LayoutAnimation,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  Text,
  View,
  type TextInput,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { signUp } from "../api";
import { AppleSignInButton } from "../apple-sign-in";
import { API_BASE } from "../config";
import { emailTypoPrompt, emailTypoSuggestion } from "../email-typo";
import { HANDLE_MAX, HANDLE_MIN, handleWhileTyping } from "../handle";
import { useHandleAvailability } from "../handle-availability";
import { clearPendingInvite, usePendingInvite } from "../invite-link";
import { REWARD_LINE, SIGNUP_INVITE_LABEL } from "../referral-rules";
import { colors } from "../theme";
import {
  AuthHero,
  BackChevron,
  Field,
  InlineError,
  MARGIN,
  OrDivider,
  PrimaryButton,
} from "./sign-in-v2";

/**
 * EXPERIMENT signUpV2Enabled (2026-12-23): the sign-up screen redone to
 * match the sign-in redesign (lab/sign-in-v2.tsx), from the same parts:
 * the card fan (shorter here, and carrying on with the same game's
 * cards), the fields, the buttons, the divider and the back chevron.
 * Every rule and call is the original form's (welcome.tsx AccountStep):
 * the same checks in the same words, the same signUp, the same live
 * handle check, the same invite handling. Only the look and the order
 * of the fields are new.
 */

export const SIGN_UP_V2_TAGLINE = "Your collection. Your community.";

export function SignUpV2({
  preview,
  onDone,
  onApple,
  onSignIn,
  onBack,
}: {
  /** Demo mode's walk-through: nothing is created. */
  preview: boolean;
  /** Made: the handle chosen, and on to games. */
  onDone: (handle: string) => void;
  /** Signed in with Apple: `created` when the account is new. */
  onApple: (created: boolean) => void;
  onSignIn: () => void;
  onBack: () => void;
}) {
  const insets = useSafeAreaInsets();
  const [name, setName] = useState("");
  const [handle, setHandle] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [passwordFocused, setPasswordFocused] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const availability = useHandleAvailability(handle);
  const emailSuggestion = emailTypoSuggestion(email);

  /* "Invited by a friend?": folded away unless an invite link already
     named somebody, and never cleared by folding it. */
  const pending = usePendingInvite();
  const [inviter, setInviter] = useState(pending ?? "");
  const [inviteOpen, setInviteOpen] = useState(Boolean(pending));
  useEffect(() => {
    if (pending) {
      setInviter(pending);
      setInviteOpen(true);
    }
  }, [pending]);

  const handleRef = useRef<TextInput>(null);
  const emailRef = useRef<TextInput>(null);
  const passwordRef = useRef<TextInput>(null);

  /* The same entrance as Sign In: the branding, then the form. */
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

  const chevron = useRef(new Animated.Value(inviteOpen ? 1 : 0)).current;
  const toggleInvite = () => {
    const next = !inviteOpen;
    void AccessibilityInfo.isReduceMotionEnabled().then((reduce) => {
      if (!reduce) LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
      setInviteOpen(next);
      Animated.timing(chevron, {
        toValue: next ? 1 : 0,
        duration: reduce ? 0 : 200,
        useNativeDriver: true,
      }).start();
    });
  };

  /* The original form's checks, in its words, then its one call. */
  const submit = async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError(null);
    try {
      if (name.trim().length < 2) {
        setError("Please put in a name people will recognise.");
        return;
      }
      if (handle.trim().length < HANDLE_MIN) {
        setError(`A handle needs at least ${HANDLE_MIN} characters.`);
        return;
      }
      if (email.trim() === "") {
        setError("That email address does not look right.");
        return;
      }
      if (password.length < 8) {
        setError("The password needs at least 8 characters.");
        return;
      }
      if (preview) {
        onDone(handle.trim());
        return;
      }
      const result = await signUp(
        email,
        password,
        name.trim(),
        handle.trim(),
        inviter.trim() || undefined,
      );
      if (!result.ok) {
        setError(result.message);
        return;
      }
      clearPendingInvite();
      onDone(handle.trim());
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const handleNote =
    availability === "taken"
      ? { text: "That username is taken.", tone: colors.danger }
      : availability === "invalid"
        ? {
            text: `${HANDLE_MIN} to ${HANDLE_MAX} letters, numbers or underscores.`,
            tone: colors.textMuted,
          }
        : null;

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
          <Pressable onPress={Keyboard.dismiss} accessible={false} style={{ flexGrow: 1 }}>
            <AuthHero tagline={SIGN_UP_V2_TAGLINE} reveal={brandIn} compact />

            <Animated.View
              style={{
                paddingHorizontal: MARGIN,
                paddingTop: 20,
                gap: 11,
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
              <Text
                accessibilityRole="header"
                style={{ color: colors.textPrimary, fontSize: 28, fontWeight: "700" }}
              >
                Join CardFlare
              </Text>

              {preview ? null : (
                <>
                  <AppleSignInButton
                    kind="sign-up"
                    label="Continue with Apple"
                    divider={false}
                    large
                    onSignedIn={onApple}
                  />
                  <OrDivider />
                </>
              )}

              <Field
                value={name}
                onChangeText={setName}
                placeholder="Display name"
                autoCorrect={false}
                textContentType="name"
                autoComplete="name"
                maxLength={40}
                returnKeyType="next"
                onSubmitEditing={() => handleRef.current?.focus()}
                blurOnSubmit={false}
              />

              <Field
                ref={handleRef}
                leading="@"
                value={handle}
                /* A pasted "@zach" is "zach": the @ is the field's, not
                   the handle's. Then the original form's own shaping. */
                onChangeText={(next) => setHandle(handleWhileTyping(next.replace(/^@+/, "")))}
                placeholder="Username"
                autoCapitalize="none"
                autoCorrect={false}
                textContentType="nickname"
                maxLength={HANDLE_MAX}
                returnKeyType="next"
                onSubmitEditing={() => emailRef.current?.focus()}
                blurOnSubmit={false}
                trailing={<HandleMark status={availability} />}
              />
              {handleNote ? (
                <Text style={{ color: handleNote.tone, fontSize: 13, marginTop: -4 }}>
                  {handleNote.text}
                </Text>
              ) : null}

              <Field
                ref={emailRef}
                value={email}
                onChangeText={setEmail}
                placeholder="Email address"
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="email-address"
                /* "username": the address is the login, and iOS pairs a
                   generated password with it (the original's reasoning). */
                textContentType="username"
                autoComplete="email"
                returnKeyType="next"
                onSubmitEditing={() => passwordRef.current?.focus()}
                blurOnSubmit={false}
              />
              {emailSuggestion ? (
                <Pressable onPress={() => setEmail(emailSuggestion)} hitSlop={8}>
                  <Text style={{ color: colors.accent, fontSize: 13, marginTop: -4 }}>
                    {emailTypoPrompt(emailSuggestion)}
                  </Text>
                </Pressable>
              ) : null}

              <Field
                ref={passwordRef}
                value={password}
                onChangeText={setPassword}
                placeholder="Password"
                secureTextEntry={!showPassword}
                textContentType="newPassword"
                autoComplete="new-password"
                passwordRules="minlength: 8;"
                autoCapitalize="none"
                autoCorrect={false}
                returnKeyType="done"
                onFocus={() => setPasswordFocused(true)}
                onBlur={() => setPasswordFocused(false)}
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
              {/* The rule, once the field is in use; a lime tick once met. */}
              {passwordFocused || password.length > 0 ? (
                <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginTop: -4 }}>
                  {password.length >= 8 ? (
                    <Ionicons name="checkmark" size={14} color={colors.accent} />
                  ) : null}
                  <Text
                    style={{
                      color: password.length >= 8 ? colors.accent : colors.textMuted,
                      fontSize: 13,
                    }}
                  >
                    At least 8 characters
                  </Text>
                </View>
              ) : null}

              {/* "Invited by a friend?", folded to one quiet row. */}
              <Pressable
                onPress={toggleInvite}
                accessibilityRole="button"
                accessibilityState={{ expanded: inviteOpen }}
                hitSlop={6}
                style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 6 }}
              >
                <Ionicons name="gift-outline" size={17} color={colors.accent} />
                <Text style={{ flex: 1, color: colors.textSecondary, fontSize: 15, fontWeight: "500" }}>
                  {SIGNUP_INVITE_LABEL}
                </Text>
                <Animated.View
                  style={{
                    transform: [
                      {
                        rotate: chevron.interpolate({
                          inputRange: [0, 1],
                          outputRange: ["0deg", "180deg"],
                        }),
                      },
                    ],
                  }}
                >
                  <Ionicons name="chevron-down" size={16} color={colors.textMuted} />
                </Animated.View>
              </Pressable>
              {inviteOpen ? (
                <View style={{ gap: 6, marginTop: -4 }}>
                  <Field
                    leading="@"
                    value={inviter}
                    onChangeText={(next) => setInviter(handleWhileTyping(next.replace(/^@+/, "")))}
                    placeholder="Friend's username"
                    autoCapitalize="none"
                    autoCorrect={false}
                    textContentType="none"
                    autoComplete="off"
                    maxLength={HANDLE_MAX + 1}
                    accessibilityLabel={SIGNUP_INVITE_LABEL}
                  />
                  <Text style={{ color: colors.textMuted, fontSize: 13 }}>{REWARD_LINE}</Text>
                </View>
              ) : null}

              {/* The agreement, said where the account is made, smaller. */}
              <Text style={{ color: colors.textMuted, fontSize: 12.5, lineHeight: 18 }}>
                By creating an account you agree to the{" "}
                <Text
                  style={{ color: colors.accent, fontWeight: "600" }}
                  accessibilityRole="link"
                  onPress={() => void Linking.openURL(`${API_BASE}/terms`)}
                >
                  Terms of use
                </Text>{" "}
                and{" "}
                <Text
                  style={{ color: colors.accent, fontWeight: "600" }}
                  accessibilityRole="link"
                  onPress={() => void Linking.openURL(`${API_BASE}/privacy`)}
                >
                  Privacy policy
                </Text>
                , including zero tolerance for abusive content.
              </Text>

              <InlineError message={error} />
              <PrimaryButton
                label="Create account"
                busy={busy}
                disabled={busy}
                onPress={() => void submit()}
              />

              <Text
                style={{
                  color: colors.textSecondary,
                  fontSize: 15,
                  textAlign: "center",
                  marginTop: 4,
                }}
              >
                Already have an account?{" "}
                <Text
                  onPress={onSignIn}
                  accessibilityRole="link"
                  suppressHighlighting
                  style={{ color: colors.accent, fontWeight: "600" }}
                >
                  Sign in
                </Text>
              </Text>
            </Animated.View>
          </Pressable>
        </ScrollView>
      </KeyboardAvoidingView>
      <BackChevron onPress={onBack} />
    </View>
  );
}

/** The username's answer, at the field's right: checking, free, or taken. */
function HandleMark({ status }: { status: string }) {
  if (status === "checking") return <ActivityIndicator size="small" color={colors.textMuted} />;
  if (status === "available") {
    return (
      <Ionicons
        name="checkmark-circle"
        size={20}
        color={colors.accent}
        accessibilityLabel="Username available"
      />
    );
  }
  if (status === "taken") {
    return (
      <Ionicons
        name="alert-circle"
        size={20}
        color={colors.danger}
        accessibilityLabel="Username taken"
      />
    );
  }
  return null;
}
