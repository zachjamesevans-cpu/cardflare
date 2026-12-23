import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

/** EXPERIMENT signUpV2Enabled (2026-12-23): sign-up redone to match the sign-in redesign. */

const read = (path: string) =>
  readFileSync(resolve(import.meta.dirname, "../..", path), "utf8");

describe("the sign-up redesign", () => {
  const v2 = read("mobile/src/lab/sign-up-v2.tsx");
  const welcome = read("mobile/src/screens/welcome.tsx");

  it("is its own lab flag, with the original form kept when it is off", () => {
    expect(read("mobile/src/lab-flags.ts")).toContain('key: "signUpV2Enabled"');
    expect(welcome).toContain('const signUpV2 = useLabFlag("signUpV2Enabled");');
    expect(welcome).toContain('{step === "account" && !signUpV2 && (');
    expect(welcome).toContain("<AccountStep");
  });

  it("is built from the sign-in redesign's parts", () => {
    expect(v2).toMatch(/from "\.\/sign-in-v2"/);
    for (const part of [
      "<AuthHero",
      "<Field",
      "<PrimaryButton",
      "<OrDivider",
      "<BackChevron",
    ]) {
      expect(v2, part).toContain(part);
    }
  });

  it("keeps the original form's rules, call and invite handling", () => {
    expect(v2).toContain("await signUp(");
    expect(v2).toContain("inviter.trim() || undefined");
    expect(v2).toContain("clearPendingInvite();");
    expect(v2).toContain("useHandleAvailability(handle)");
    expect(v2).toContain('"The password needs at least 8 characters."');
    expect(v2).toContain("including zero tolerance for abusive content.");
    /* A pasted @ is the field's, not the handle's. */
    expect(v2).toContain('next.replace(/^@+/, "")');
  });

  it("says the brief's words", () => {
    for (const words of [
      "Your collection. Your community.",
      "Join CardFlare",
      '"Continue with Apple"',
      '"Display name"',
      '"Username"',
      '"Friend\'s username"',
      "That username is taken.",
      "At least 8 characters",
    ]) {
      expect(v2, words).toContain(words);
    }
  });
});
