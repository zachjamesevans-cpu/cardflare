import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

/** App Store 5.1.1(v): an account made with Apple has its Apple token revoked on deletion. */

const read = (path: string) =>
  readFileSync(resolve(import.meta.dirname, "../..", path), "utf8");

describe("Sign in with Apple revocation on account deletion", () => {
  const lib = read("src/lib/auth/apple-revoke.ts");
  const route = read("src/app/api/v1/me/delete/route.ts");
  const settings = read("mobile/src/screens/settings.tsx");

  it("trades a fresh code for Apple's token and revokes it, with the key only on the server", () => {
    expect(lib).toContain('import "server-only";');
    expect(lib).toContain("`${APPLE}/auth/token`");
    expect(lib).toContain("`${APPLE}/auth/revoke`");
    expect(lib).toContain('grant_type: "authorization_code"');
    expect(lib).toContain('dsaEncoding: "ieee-p1363"');
    for (const name of ["APPLE_TEAM_ID", "APPLE_SIGN_IN_KEY_ID", "APPLE_SIGN_IN_KEY"]) {
      expect(lib).toContain(`process.env.${name}`);
      expect(read("mobile/src/apple-sign-in.tsx")).not.toContain(name);
    }
  });

  it("asks an Apple account for the code, revokes, then deletes", () => {
    expect(route).toContain("isAppleAccount(player.userId)");
    expect(route).toContain('error: "apple-reauth"');
    expect(route).toContain("await revokeAppleWithCode(parsed.data.appleCode);");
    expect(route.indexOf("revokeAppleWithCode(parsed")).toBeLessThan(
      route.indexOf("await deleteAccount(player.playerId"),
    );
  });

  it("shows Apple's sheet in the app when asked, then deletes again with the code", () => {
    expect(settings).toContain('first.code === "apple-reauth"');
    expect(settings).toContain("await appleAuthorizationCode();");
    expect(settings).toContain("await deleteAccount(typed, code);");
  });
});
