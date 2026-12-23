import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

/** EXPERIMENT signInV2Enabled (2026-12-23): the sign-in redesign, behind its flag. */

const read = (path: string) =>
  readFileSync(resolve(import.meta.dirname, "../..", path), "utf8");

describe("the sign-in redesign", () => {
  const flags = read("mobile/src/lab-flags.ts");
  const original = read("mobile/src/screens/sign-in.tsx");
  const v2 = read("mobile/src/lab/sign-in-v2.tsx");

  it("is a development-only lab flag, and the original stays the default", () => {
    expect(flags).toContain('key: "signInV2Enabled"');
    expect(original).toContain('const v2 = useLabFlag("signInV2Enabled");');
    /* The original form is still there, drawn whenever the flag is off. */
    expect(original).toContain("<Title>Sign in</Title>");
    expect(original).toContain('label="Forgot password?"');
  });

  it("uses the same calls as the original: no new auth path", () => {
    for (const call of [
      "await signIn(email, password)",
      "await requestResetCode(email.trim())",
      "await resetPasswordWithCode({",
      "<AppleSignInButton",
    ]) {
      expect(v2, call).toContain(call);
    }
  });

  it("draws bundled art only, stills for Reduce Motion, and pauses in the background", () => {
    expect(v2).toContain('require("../../assets/welcome-cards/');
    expect(v2).not.toMatch(/uri:\s*["'`]https?:/);
    expect(v2).toContain("AccessibilityInfo.isReduceMotionEnabled()");
    expect(v2).toContain('AppState.addEventListener("change"');
    /* No Reanimated or Skia: this can be the first screen of a fresh install. */
    expect(v2).not.toContain("react-native-reanimated");
    expect(v2).not.toContain("@shopify/react-native-skia");
  });

  it("says the brief's words", () => {
    expect(v2).toContain("Your next trade is closer than you think.");
    expect(v2).toContain("Welcome back");
    /* Gone 2026-12-23: "its not even functional rn". */
    expect(v2).not.toContain("Continue as guest");
    expect(v2).toContain("Don&apos;t have an account?");
  });
});
