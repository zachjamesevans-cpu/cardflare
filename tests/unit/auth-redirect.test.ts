import { describe, expect, it } from "vitest";

import {
  askedPath,
  DEFAULT_SIGNED_IN_PATH,
  landingPath,
  safeNextPath,
  signedInHome,
  withNext,
} from "@/lib/auth/redirect";

describe("safeNextPath", () => {
  it.each(["/store", "/admin", "/store/events/abc", "/admin?tab=stores"])(
    "keeps the in-site path %s",
    (path) => {
      expect(safeNextPath(path)).toBe(path);
    },
  );

  it.each([
    ["missing", undefined],
    ["null", null],
    ["empty", ""],
  ])("falls back when the target is %s", (_label, value) => {
    expect(safeNextPath(value)).toBe(DEFAULT_SIGNED_IN_PATH);
  });

  /*
   * An open redirect here would be a phishing page reached through a genuine
   * cardflare.gg sign-in link, wearing cardflare's credibility.
   */
  it.each([
    ["absolute http", "http://evil.example"],
    ["absolute https", "https://evil.example/login"],
    ["protocol-relative", "//evil.example"],
    ["protocol-relative with path", "//evil.example/admin"],
    ["backslash trick", "/\\evil.example"],
    ["scheme-ish", "javascript:alert(1)"],
    ["data url", "data:text/html,<script>alert(1)</script>"],
    ["bare host", "evil.example"],
    ["tab trick", "/\t/evil.example"],
    ["newline trick", "/\n/evil.example"],
  ])("refuses to redirect off-site: %s", (_label, value) => {
    expect(safeNextPath(value)).toBe(DEFAULT_SIGNED_IN_PATH);
  });

  it("never returns something a browser reads as another origin", () => {
    const candidates = [
      "//evil.example",
      "https://evil.example",
      "/\\evil.example",
      "\\\\evil.example",
    ];

    for (const candidate of candidates) {
      const resolved = safeNextPath(candidate);
      const url = new URL(resolved, "https://cardflare.gg");
      expect(url.origin).toBe("https://cardflare.gg");
    }
  });
});

describe("askedPath and landingPath", () => {
  it("tells nowhere from somewhere", () => {
    expect(askedPath("/p/1?tab=binder")).toBe("/p/1?tab=binder");
    for (const none of [
      undefined,
      null,
      "",
      "//evil.example",
      "https://evil.example",
    ]) {
      expect(askedPath(none)).toBeUndefined();
    }
  });

  it("sends a player home to the Feed and everybody with a console to it", () => {
    expect(signedInHome("player")).toBe("/feed");
    expect(signedInHome("player", ["s1"])).toBe("/store");
    expect(signedInHome("store")).toBe("/store");
    expect(signedInHome("admin")).toBe("/store");
  });

  it("asks who they are only when they were headed nowhere", async () => {
    const never = async () => {
      throw new Error("asked");
    };
    await expect(landingPath("/hunts/1", never)).resolves.toBe("/hunts/1");
    await expect(
      landingPath("//evil.example", async () => ({ kind: "player" })),
    ).resolves.toBe("/feed");
  });
});

describe("withNext", () => {
  it("carries a path along, whatever the address already has", () => {
    expect(withNext("/signup", "/e/K3M9PZ?a=1&b=2")).toBe(
      "/signup?next=%2Fe%2FK3M9PZ%3Fa%3D1%26b%3D2",
    );
    expect(withNext("/login?error=unavailable", "/p/1")).toBe(
      "/login?error=unavailable&next=%2Fp%2F1",
    );
    expect(withNext("/login", undefined)).toBe("/login");
  });
});
