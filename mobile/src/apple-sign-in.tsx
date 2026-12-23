import { useEffect, useState } from "react";
import { Ionicons } from "@expo/vector-icons";
import { Platform, Text, View } from "react-native";

import { signInWithApple } from "./api";
import { startProSync } from "./pro";
import { registerForPush } from "./push";
import { radius, spacing } from "./theme";
import { ErrorLine, Muted, Tap } from "./ui";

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
  divider = true,
  large = false,
  label,
}: {
  /** The words on it, when not "Sign up/in with Apple": Sign Up V2's "Continue with Apple". */
  label?: string;
  /** The sign-in redesign's size (lab/sign-in-v2.tsx): 54pt, its fields' corners. */
  large?: boolean;
  /** "or with email" under it; off on the first screen, where the next button says it. */
  divider?: boolean;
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
      {/* Our own button, Apple's logo and words in white (2026-12-22, the
          founder: Apple's drawn button's text "doesn't match create
          account and looks a little funky"). The same height, corners and
          type as every Button (ui.tsx), which Apple's guidelines allow
          for a custom Sign in with Apple button. */}
      <Tap
        onPress={() => void press()}
        disabled={busy}
        accessibilityRole="button"
        accessibilityLabel={label ?? (kind === "sign-up" ? "Sign up with Apple" : "Sign in with Apple")}
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "center",
          gap: spacing(2),
          minHeight: large ? 54 : 48,
          paddingVertical: spacing(3),
          paddingHorizontal: spacing(5),
          borderRadius: large ? 14 : radius.control,
          backgroundColor: "#ffffff",
          opacity: busy ? 0.6 : 1,
        }}
      >
        <Ionicons name="logo-apple" size={18} color="#000000" />
        <Text style={{ color: "#000000", fontSize: large ? 16 : 15, fontWeight: large ? "600" : "700" }}>
          {label ?? (kind === "sign-up" ? "Sign up with Apple" : "Sign in with Apple")}
        </Text>
      </Tap>
      <ErrorLine message={error} />
      {divider ? (
        <View style={{ alignItems: "center" }}>
          <Muted>or with email</Muted>
        </View>
      ) : null}
    </View>
  );
}

/**
 * A fresh Apple authorization code, for deleting an account made with
 * Apple: the server trades it for Apple's token and revokes that (App
 * Store 5.1.1(v), src/lib/auth/apple-revoke.ts). Apple's own sheet asks
 * the person to confirm. Null when they cancel or Apple is unavailable.
 */
export async function appleAuthorizationCode(): Promise<string | null> {
  if (!AppleAuthentication) return null;
  try {
    const credential = await AppleAuthentication.signInAsync({ requestedScopes: [] });
    return credential.authorizationCode ?? null;
  } catch {
    return null;
  }
}
