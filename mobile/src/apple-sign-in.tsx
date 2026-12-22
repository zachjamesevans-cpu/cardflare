import { useEffect, useState } from "react";
import { Platform, View } from "react-native";

import { signInWithApple } from "./api";
import { startProSync } from "./pro";
import { registerForPush } from "./push";
import { spacing } from "./theme";
import { ErrorLine, Muted } from "./ui";

/*
 * The native pieces, loaded only if this binary has them. A build made
 * before Sign in with Apple (build 131 and older, and a simulator's
 * development build until it is rebuilt) has no such module, and a
 * plain import would crash the whole app on an over-the-air update.
 * Missing: no button, and the email form works as always.
 */
type AppleModule = typeof import("expo-apple-authentication");
type CryptoModule = typeof import("expo-crypto");
let AppleAuthentication: AppleModule | null = null;
let Crypto: CryptoModule | null = null;
try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  AppleAuthentication = require("expo-apple-authentication") as AppleModule;
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  Crypto = require("expo-crypto") as CryptoModule;
} catch {
  AppleAuthentication = null;
  Crypto = null;
}

/**
 * "Continue with Apple" (2026-12-22, the founder: "let's just do sign up
 * with apple for now"). Apple's own button, Apple's sheet, Face ID: one
 * tap to an account. It sits above the email form on sign-up and on
 * sign-in, with "or with email" between, and draws nothing on a phone
 * that cannot do it (not iOS, or Apple sign-in unavailable).
 *
 * THE NONCE. A random string is made here, its SHA-256 goes to Apple,
 * and the raw string goes with Apple's token to the server, which has
 * Supabase check that the token was minted for this very request: a
 * stolen token cannot be replayed.
 */
export function AppleSignInButton({
  kind,
  onSignedIn,
}: {
  /** "Sign up with Apple" on sign-up, "Sign in with Apple" on sign-in. */
  kind: "sign-up" | "sign-in";
  /** `created`: a new account (the welcome continues); else signed back in. */
  onSignedIn: (created: boolean) => void;
}) {
  const [available, setAvailable] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (Platform.OS !== "ios" || !AppleAuthentication || !Crypto) return;
    void AppleAuthentication.isAvailableAsync()
      .then(setAvailable)
      .catch(() => setAvailable(false));
  }, []);

  if (!available || !AppleAuthentication || !Crypto) return null;
  const Apple = AppleAuthentication;
  const Hash = Crypto;

  const press = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const nonce = Hash.randomUUID() + Hash.randomUUID();
      const hashed = await Hash.digestStringAsync(Hash.CryptoDigestAlgorithm.SHA256, nonce);
      const credential = await Apple.signInAsync({
        requestedScopes: [
          Apple.AppleAuthenticationScope.FULL_NAME,
          Apple.AppleAuthenticationScope.EMAIL,
        ],
        nonce: hashed,
      });
      if (!credential.identityToken) {
        setError("Apple did not finish signing you in. Try again.");
        return;
      }
      /* Apple shares the name on the first sign-in only. */
      const given = [credential.fullName?.givenName, credential.fullName?.familyName]
        .filter(Boolean)
        .join(" ")
        .trim();
      const result = await signInWithApple({
        idToken: credential.identityToken,
        nonce,
        displayName: given || undefined,
      });
      if (!result.ok) {
        setError(result.message);
        return;
      }
      await registerForPush();
      void startProSync().catch(() => {});
      onSignedIn(Boolean(result.created));
    } catch (caught) {
      /* Cancelling Apple's sheet is not an error worth a line. */
      const code = (caught as { code?: string } | null)?.code;
      if (code !== "ERR_REQUEST_CANCELED") {
        setError("Could not sign in with Apple. Try again, or use your email.");
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ gap: spacing(3) }}>
      <Apple.AppleAuthenticationButton
        buttonType={
          kind === "sign-up"
            ? Apple.AppleAuthenticationButtonType.SIGN_UP
            : Apple.AppleAuthenticationButtonType.SIGN_IN
        }
        buttonStyle={Apple.AppleAuthenticationButtonStyle.WHITE}
        cornerRadius={14}
        style={{ height: 50, width: "100%", opacity: busy ? 0.6 : 1 }}
        onPress={() => void press()}
      />
      <ErrorLine message={error} />
      <View style={{ alignItems: "center" }}>
        <Muted>or with email</Muted>
      </View>
    </View>
  );
}
