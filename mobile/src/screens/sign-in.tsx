import { useState } from "react";
import { Text, View } from "react-native";

import { friendlyError, requestResetCode, resetPasswordWithCode, signIn } from "../api";
import { AppleSignInButton } from "../apple-sign-in";
import { authConfigured } from "../config";
import { startProSync } from "../pro";
import { registerForPush } from "../push";
import { useLabFlag } from "../lab-flags";
import { SignInV2 } from "../lab/sign-in-v2";
import { Button, Card, ErrorLine, Input, Muted, Title } from "../ui";
import { colors, gutter, spacing } from "../theme";

/**
 * Password sign-in against the same accounts as the website. Optional by
 * design: the whole room loop works as a guest, and this screen says so
 * rather than pretending an account is required.
 */
export function SignInScreen({
  onSignedIn,
  onCreateAccount,
  onBack,
}: {
  onSignedIn: () => void;
  /** The redesign's back chevron (lab/sign-in-v2.tsx); the original has none of its own. */
  onBack?: () => void;
  /**
   * "New here? Create an account". Somebody who tapped Sign in without
   * an account had no way across to sign-up from this screen; every
   * caller has a sign-up to send them to, and says where.
   */
  onCreateAccount?: () => void;
}) {
  /* EXPERIMENT signInV2Enabled: the redesigned screen, same calls. */
  const v2 = useLabFlag("signInV2Enabled");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /*
   * Forgot password, in the app (2026-12-23, the founder: "we need to
   * have password reset built into the app and not redirect them to the
   * website"): the address, then the six-digit code from the email and a
   * new password, and the phone is signed in.
   */
  const [mode, setMode] = useState<"sign-in" | "reset-email" | "reset-code">("sign-in");
  const [code, setCode] = useState("");
  const [newPassword, setNewPassword] = useState("");

  const finishSignIn = async () => {
    await registerForPush();
    void startProSync().catch(() => {});
    onSignedIn();
  };

  const sendCode = async () => {
    setBusy(true);
    setError(null);
    try {
      const result = await requestResetCode(email.trim());
      if (!result.ok) {
        setError(result.message);
        return;
      }
      setCode("");
      setMode("reset-code");
    } finally {
      setBusy(false);
    }
  };

  const resetPassword = async () => {
    setBusy(true);
    setError(null);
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
      await finishSignIn();
    } catch (caught) {
      setError(`Could not reset your password. ${friendlyError(caught)}`);
    } finally {
      setBusy(false);
    }
  };

  const toMode = (next: typeof mode) => {
    setError(null);
    setMode(next);
  };

  const submit = async () => {
    setBusy(true);
    setError(null);

    try {
      const result = await signIn(email, password);

      if (!result.ok) {
        setError(result.message);
        return;
      }

      // The moment push becomes worth asking for: a signed-in account
      // can actually receive something. A Pro bought on this Apple ID
      // before signing in is finished now, too.
      await finishSignIn();
    } catch (caught) {
      /* The keychain, usually: a throw here used to leave the button
         stuck on "Signing in…" with nothing said. */
      setError(`Could not sign in. ${friendlyError(caught)}`);
    } finally {
      setBusy(false);
    }
  };

  if (v2) {
    return (
      <SignInV2
        onSignedIn={onSignedIn}
        onCreateAccount={onCreateAccount}
        onBack={onBack}
      />
    );
  }

  return (
    <View
      style={{
        paddingHorizontal: gutter,
        paddingVertical: spacing(4),
        gap: spacing(4),
      }}
    >
      {mode !== "sign-in" ? (
        <Card>
          <Title>Reset password</Title>
          <ErrorLine message={error} />
          {mode === "reset-email" ? (
            <>
              <Input
                value={email}
                onChangeText={setEmail}
                placeholder="Email"
                autoCapitalize="none"
                autoCorrect={false}
                textContentType="username"
                autoComplete="email"
                keyboardType="email-address"
              />
              <Button
                label={busy ? "Sending…" : "Send code"}
                onPress={sendCode}
                busy={busy}
                disabled={!email.includes("@")}
              />
            </>
          ) : (
            <>
              <Muted>{`We sent a code to ${email.trim()}.`}</Muted>
              <Input
                value={code}
                onChangeText={(next) => setCode(next.replace(/\D/g, "").slice(0, 10))}
                placeholder="Code"
                keyboardType="number-pad"
                textContentType="oneTimeCode"
                autoComplete="one-time-code"
              />
              <Input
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
              <Button
                label={busy ? "Saving…" : "Set password"}
                onPress={resetPassword}
                busy={busy}
                disabled={code.length < 6 || newPassword.length < 8}
              />
              <SmallLink label="Send a new code" onPress={() => void sendCode()} />
            </>
          )}
          <SmallLink label="Back to sign in" onPress={() => toMode("sign-in")} />
        </Card>
      ) : (
      <Card>
        <Title>Sign in</Title>
        {/* One tap with Apple (2026-12-22), the email form under it. No
            paragraph (2026-12-23, the founder: "too much text here"). */}
        <AppleSignInButton kind="sign-in" onSignedIn={() => onSignedIn()} />

        <ErrorLine
          message={
            authConfigured() ? error : "Sign-in is not configured in this build."
          }
        />

        <Input
          value={email}
          onChangeText={setEmail}
          placeholder="Email"
          autoCapitalize="none"
          autoCorrect={false}
          textContentType="username"
          autoComplete="email"
          keyboardType="email-address"
        />
        <Input
          value={password}
          onChangeText={setPassword}
          placeholder="Password"
          secureTextEntry
          textContentType="password"
          autoComplete="current-password"
          autoCapitalize="none"
          autoCorrect={false}
        />

        <Button label={busy ? "Signing in…" : "Sign in"} onPress={submit} busy={busy} />

        <SmallLink label="Forgot password?" onPress={() => toMode("reset-email")} />
      </Card>
      )}

      {onCreateAccount ? (
        <Text style={{ color: colors.textSecondary, textAlign: "center" }}>
          New here?{" "}
          <Text
            onPress={onCreateAccount}
            accessibilityRole="link"
            style={{ color: colors.accent, fontWeight: "700" }}
          >
            Create an account
          </Text>
        </Text>
      ) : null}
    </View>
  );
}

/** A quiet centred link under a form: "Forgot password?", "Back to sign in". */
function SmallLink({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Text
      onPress={onPress}
      accessibilityRole="link"
      suppressHighlighting
      style={{ color: colors.textMuted, fontSize: 14, textAlign: "center", paddingVertical: 2 }}
    >
      {label}
    </Text>
  );
}
