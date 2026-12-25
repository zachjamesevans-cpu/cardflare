import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

/** Sign in with Apple (2026-12-22): the founder, "let's just do sign up with apple for now". */

const read = (path: string) =>
  readFileSync(resolve(import.meta.dirname, "../..", path), "utf8");

describe("the app", () => {
  const button = read("mobile/src/apple-sign-in.tsx");

  it("never crashes a build without the native module, and hides the button there", () => {
    expect(button).toContain('require("expo-apple-authentication")');
    expect(button).not.toMatch(/^import .* from "expo-apple-authentication"/m);
    expect(button).toContain(
      "if (!available || !AppleAuthentication || !Crypto) return null;",
    );
  });

  it("hashes a fresh nonce for Apple and sends the raw one to the server", () => {
    expect(button).toContain(
      "Hash.digestStringAsync(Hash.CryptoDigestAlgorithm.SHA256, nonce)",
    );
    expect(button).toContain("nonce: hashed");
    expect(button).toMatch(
      /signInWithApple\(\{\s*idToken: credential\.identityToken,\s*nonce,/,
    );
  });

  it("is on sign-up and sign-in, with the capability switched on", () => {
    expect(read("mobile/src/screens/welcome.tsx")).toContain(
      '<AppleSignInButton\n          kind="sign-up"',
    );
    expect(read("mobile/src/screens/sign-in.tsx")).toContain(
      '<AppleSignInButton kind="sign-in"',
    );
    const app = JSON.parse(read("mobile/app.json"));
    expect(app.expo.ios.usesAppleSignIn).toBe(true);
    expect(app.expo.plugins).toContain("expo-apple-authentication");
  });
});

describe("the server", () => {
  const route = read("src/app/api/v1/auth/route.ts");
  const signup = read("src/lib/auth/signup.ts");

  it("has Supabase check Apple's token and nonce, rate-limited, then makes the player once", () => {
    expect(route).toContain('action: z.literal("apple")');
    expect(route).toContain("grant_type=id_token");
    expect(route).toMatch(
      /provider: "apple",\s*id_token: body\.idToken,\s*nonce: body\.nonce/,
    );
    expect(route).toContain("`app-apple:${await clientKey()}`");
    expect(route).toContain(
      "ensureProviderPlayer(result.user, body.displayName ?? null)",
    );
  });

  it("makes a players row only for a new account that is not a store's", () => {
    const ensure = signup.slice(
      signup.indexOf("export async function ensureProviderPlayer"),
    );
    expect(ensure).toContain("if (existing) return { created: false, ok: true };");
    expect(ensure).toContain('.eq("role", "owner")');
    expect(ensure).toContain("privaterelay\\.appleid\\.com");
    expect(ensure).toContain("followWelcomeAccount(user.id)");
  });

  it("does the same for the website's Apple sign-in, and shows the button on sign-up", () => {
    const callback = read("src/app/auth/callback/route.ts");
    expect(callback).toContain('if (provider && provider !== "email")');
    expect(callback).toContain("ensureProviderPlayer(data.user");
    expect(read("src/app/signup/page.tsx")).toContain(
      "<ProviderButtons next={next} />",
    );
  });
});
