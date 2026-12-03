import { generateKeyPairSync } from "node:crypto";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  APPLE_FETCH_TIMEOUT_MS,
  appleEnvironmentHint,
  appleHosts,
  lookUpAppleTransaction,
} from "@/lib/billing/apple";

/**
 * Build 120's purchase took ~25 s in TestFlight. One avoidable piece of
 * it: every TestFlight (sandbox) transaction was first asked of
 * Apple's PRODUCTION host, which answered 404, before the sandbox was
 * tried. StoreKit tells the app which environment it bought in, so the
 * server now asks that host first, keeps the fallback, and gives each
 * call a ceiling.
 */

const PROD = "https://api.storekit.itunes.apple.com";
const SANDBOX = "https://api.storekit-sandbox.itunes.apple.com";

function signed(info: object): string {
  const part = Buffer.from(JSON.stringify(info)).toString("base64url");
  return `e30.${part}.sig`;
}

describe("which of Apple's hosts is asked first", () => {
  it("reads StoreKit's environment names", () => {
    expect(appleEnvironmentHint("Sandbox")).toBe("sandbox");
    expect(appleEnvironmentHint("Xcode")).toBe("sandbox");
    expect(appleEnvironmentHint("Production")).toBe("production");
    expect(appleEnvironmentHint("staging")).toBeNull();
    expect(appleEnvironmentHint(undefined)).toBeNull();
  });

  it("puts the named host first and keeps the other as the fallback", () => {
    expect(appleHosts("sandbox")).toEqual([SANDBOX, PROD]);
    expect(appleHosts("production")).toEqual([PROD, SANDBOX]);
    expect(appleHosts(null)).toEqual([PROD, SANDBOX]);
  });
});

describe("lookUpAppleTransaction", () => {
  const env = { ...process.env };
  const asked: string[] = [];
  const signals: (AbortSignal | undefined)[] = [];

  beforeEach(() => {
    const { privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
    process.env.APP_STORE_ISSUER_ID = "issuer";
    process.env.APP_STORE_KEY_ID = "key";
    process.env.APP_STORE_PRIVATE_KEY = privateKey
      .export({ type: "pkcs8", format: "pem" })
      .toString();
    asked.length = 0;
    signals.length = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        asked.push(url.startsWith(SANDBOX) ? "sandbox" : "production");
        signals.push(init?.signal ?? undefined);
        if (url.startsWith(PROD)) return new Response("", { status: 404 });
        return Response.json({
          signedTransactionInfo: signed({
            transactionId: "78",
            productId: "gg.cardflare.app.cosmetic.499",
          }),
        });
      }),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    process.env = { ...env };
  });

  it("goes straight to the sandbox when StoreKit said Sandbox", async () => {
    const found = await lookUpAppleTransaction("78", "sandbox");
    expect(found.outcome).toBe("found");
    expect(asked).toEqual(["sandbox"]);
  });

  it("without a hint, still finds a sandbox purchase after production's 404", async () => {
    const found = await lookUpAppleTransaction("78");
    expect(found).toMatchObject({ outcome: "found", environment: "sandbox" });
    expect(asked).toEqual(["production", "sandbox"]);
  });

  it("gives every call a ceiling", async () => {
    await lookUpAppleTransaction("78");
    expect(APPLE_FETCH_TIMEOUT_MS).toBeLessThanOrEqual(10_000);
    expect(signals.every((signal) => signal instanceof AbortSignal)).toBe(true);
  });

  it("reads a timeout as an outage, which the app retries next launch", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new DOMException("The operation timed out.", "TimeoutError");
      }),
    );
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    expect((await lookUpAppleTransaction("78", "sandbox")).outcome).toBe("error");
    spy.mockRestore();
  });
});
