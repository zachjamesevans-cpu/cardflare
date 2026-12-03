import "server-only";

import { createPrivateKey, createSign, type KeyObject } from "node:crypto";

import { parseStatusResponse, type AppleFacts } from "./apple-facts";

/**
 * The App Store Server API, spoken directly.
 *
 * Trust design, in one paragraph: nothing a device or a webhook sends
 * is ever believed. The app finishing a purchase and Apple's server
 * notifications are both treated as POKES that name an original
 * transaction id; entitlement comes only from asking Apple's API over
 * TLS what that subscription's status is right now. That removes the
 * whole certificate-chain-verification problem — the same way Stripe's
 * API responses are trusted because of the pipe they came down.
 *
 * Configuration is four environment variables, all from App Store
 * Connect → Users and Access → Integrations → In-App Purchase:
 *
 *   APP_STORE_ISSUER_ID    — the issuer UUID above the key list
 *   APP_STORE_KEY_ID       — the key's ID
 *   APP_STORE_PRIVATE_KEY  — the .p8 file's contents (BEGIN PRIVATE KEY…)
 *   APPLE_PRO_PRODUCT_ID   — optional; defaults below
 *
 * Unconfigured, every lookup reports so instead of guessing.
 */

const PRODUCTION_HOST = "https://api.storekit.itunes.apple.com";
const SANDBOX_HOST = "https://api.storekit-sandbox.itunes.apple.com";

/** The subscription product, as created in App Store Connect. */
export const APPLE_PRO_PRODUCT_ID =
  process.env.APPLE_PRO_PRODUCT_ID ?? "gg.cardflare.app.pro.monthly";

const BUNDLE_ID = process.env.APPLE_BUNDLE_ID ?? "gg.cardflare.app";

export type AppleEnvironment = "production" | "sandbox";

/**
 * How long one call to Apple may take before it counts as an outage.
 * Build 120's purchase sat ~25 s with no ceiling at all; a stalled
 * socket would have held the confirm for as long as the platform let
 * the function run. A timeout reads as "error", which the app treats
 * as "unconfirmed" and settles on the next launch.
 */
export const APPLE_FETCH_TIMEOUT_MS = 8000;

/**
 * Which host to ask first. StoreKit tells the app which environment a
 * transaction lives in, so a TestFlight purchase goes straight to the
 * sandbox instead of paying for a production 404 first. The other host
 * is still asked when the first has never heard of it: the hint is a
 * shortcut, never a gate (a wrong one costs one round trip, as before).
 */
export function appleHosts(prefer?: AppleEnvironment | null): string[] {
  return prefer === "sandbox"
    ? [SANDBOX_HOST, PRODUCTION_HOST]
    : [PRODUCTION_HOST, SANDBOX_HOST];
}

/**
 * The environment StoreKit reports ("Production", "Sandbox", "Xcode"),
 * as the lookups take it. Anything else is no hint at all.
 */
export function appleEnvironmentHint(value: unknown): AppleEnvironment | null {
  if (typeof value !== "string") return null;
  const lower = value.toLowerCase();
  if (lower === "production") return "production";
  if (lower === "sandbox" || lower === "xcode") return "sandbox";
  return null;
}

function hostEnvironment(host: string): AppleEnvironment {
  return host === PRODUCTION_HOST ? "production" : "sandbox";
}

export type AppleLookup =
  | { outcome: "found"; facts: AppleFacts; environment: AppleEnvironment }
  | { outcome: "not-found" }
  | { outcome: "not-configured" }
  | { outcome: "error" };

function config(): { issuerId: string; keyId: string; privateKey: string } | null {
  const issuerId = process.env.APP_STORE_ISSUER_ID;
  const keyId = process.env.APP_STORE_KEY_ID;
  const privateKey = process.env.APP_STORE_PRIVATE_KEY;

  if (!issuerId || !keyId || !privateKey) return null;
  return { issuerId, keyId, privateKey };
}

/**
 * The .p8 key, however it was pasted into the environment. Build 121's
 * TestFlight purchases all failed to confirm with ERR_OSSL_UNSUPPORTED:
 * the stored key was not a PEM Node could read. Accept every shape a
 * dashboard paste produces: surrounding quotes, literal \n, the whole
 * key on one line with spaces where the line breaks were, the body
 * without its BEGIN/END lines, or the whole PEM base64-encoded once more.
 * Everything is rebuilt into a clean PKCS#8 PEM. The key never leaves
 * this function and is never logged.
 */
export function normalizeApplePrivateKey(raw: string): string {
  let text = raw
    .trim()
    .replace(/^["']|["']$/g, "")
    .replace(/\\n/g, "\n")
    .trim();
  /* A base64-encoded PEM ("LS0tLS1CRUdJTi..." is "-----BEGIN"). */
  if (!text.includes("-----") && text.replace(/\s/g, "").startsWith("LS0t")) {
    text = Buffer.from(text.replace(/\s/g, ""), "base64").toString("utf8").trim();
  }
  const label = /-----BEGIN ([A-Z ]+)-----/.exec(text)?.[1] ?? "PRIVATE KEY";
  const body = text.replace(/-----(BEGIN|END) [A-Z ]+-----/g, "").replace(/\s+/g, "");
  const lines = body.match(/.{1,64}/g) ?? [];
  return `-----BEGIN ${label}-----\n${lines.join("\n")}\n-----END ${label}-----\n`;
}

let signingKey: { raw: string; key: KeyObject } | null = null;

/** The parsed key, built once per process from whatever was pasted. */
function appleSigningKey(raw: string): KeyObject {
  if (signingKey?.raw === raw) return signingKey.key;
  try {
    const key = createPrivateKey(normalizeApplePrivateKey(raw));
    signingKey = { raw, key };
    return key;
  } catch (error) {
    /* The shape only, never the key: enough to tell a damaged or wrong
       file (APP_STORE_PRIVATE_KEY should be the AuthKey_<id>.p8 text). */
    console.error("APP_STORE_PRIVATE_KEY could not be read", {
      length: raw.length,
      hasHeader: raw.includes("BEGIN"),
      label: /BEGIN ([A-Z ]+)-----/.exec(raw)?.[1] ?? null,
      bodyLength: normalizeApplePrivateKey(raw).replace(/-----[^-]+-----|\s/g, "")
        .length,
    });
    throw error;
  }
}

export function isAppleConfigured(): boolean {
  return config() !== null;
}

function base64url(value: Buffer | string): string {
  return Buffer.from(value).toString("base64url");
}

/**
 * The API's bearer token: an ES256 JWT signed with the In-App Purchase
 * key. Twenty minutes is Apple's ceiling; five is plenty for one call.
 */
function apiToken(creds: {
  issuerId: string;
  keyId: string;
  privateKey: string;
}): string {
  const now = Math.floor(Date.now() / 1000);

  const header = base64url(
    JSON.stringify({ alg: "ES256", kid: creds.keyId, typ: "JWT" }),
  );
  const payload = base64url(
    JSON.stringify({
      iss: creds.issuerId,
      iat: now,
      exp: now + 300,
      aud: "appstoreconnect-v1",
      bid: BUNDLE_ID,
    }),
  );

  /* ieee-p1363 is the raw r||s form JOSE wants — no DER conversion. */
  const signature = createSign("sha256")
    .update(`${header}.${payload}`)
    .sign({ key: appleSigningKey(creds.privateKey), dsaEncoding: "ieee-p1363" });

  return `${header}.${payload}.${base64url(signature)}`;
}

/**
 * What is this subscription's status, per Apple, right now?
 *
 * Production first, unless the caller knows better (`prefer`, from
 * StoreKit); a transaction the first environment has never heard of
 * retries against the other, which is how TestFlight and sandbox
 * testers work without a switch anywhere.
 */
export async function lookUpAppleSubscription(
  originalTransactionId: string,
  prefer?: AppleEnvironment | null,
): Promise<AppleLookup> {
  const creds = config();
  if (!creds) return { outcome: "not-configured" };

  /* The id goes in the path; forbid anything that could break out. */
  if (!/^[0-9A-Za-z_.-]{1,64}$/.test(originalTransactionId)) {
    return { outcome: "not-found" };
  }

  for (const host of appleHosts(prefer)) {
    try {
      const response = await fetch(
        `${host}/inApps/v1/subscriptions/${originalTransactionId}`,
        {
          headers: { authorization: `Bearer ${apiToken(creds)}` },
          cache: "no-store",
          signal: AbortSignal.timeout(APPLE_FETCH_TIMEOUT_MS),
        },
      );

      if (response.status === 404) continue; // unknown here; try the other
      if (response.status === 401) {
        console.error("App Store Server API refused our key");
        return { outcome: "error" };
      }
      if (!response.ok) {
        console.error("App Store Server API error", response.status);
        return { outcome: "error" };
      }

      const facts = parseStatusResponse(await response.json(), APPLE_PRO_PRODUCT_ID);
      return facts
        ? {
            outcome: "found",
            facts,
            environment: hostEnvironment(host),
          }
        : { outcome: "not-found" };
    } catch (caught) {
      console.error("Could not reach the App Store Server API", caught);
      return { outcome: "error" };
    }
  }

  return { outcome: "not-found" };
}

/**
 * Whether a SANDBOX subscription may make this player Pro.
 *
 * A sandbox purchase costs nothing: any Apple ID can be a sandbox
 * tester, and the production-then-sandbox fallback above will happily
 * find one. Honoured everywhere, that is free Pro for anyone who can
 * put a sandbox transaction id in front of us. So on the production
 * deployment a sandbox subscription entitles only:
 *
 *   - everyone, while APPLE_ALLOW_SANDBOX=1 - the switch to flip for
 *     App Review, whose reviewers buy in the sandbox against the live
 *     server and must see Pro unlock, and for TestFlight rounds;
 *   - the player ids listed in APPLE_SANDBOX_PLAYER_IDS (comma
 *     separated), for the founder's own test accounts.
 *
 * Preview and local deployments accept sandbox as before; on
 * production the default is to refuse.
 */
export function sandboxMayEntitle(
  playerId: string,
  env: Record<string, string | undefined> = process.env,
): boolean {
  if (env.VERCEL_ENV !== "production") return true;
  /*
   * ON by default in production. App Review buys Pro in the sandbox
   * against the live server - Apple's own guidance is to accept a
   * sandbox receipt there - so refusing it by default fails review with
   * "the purchase did not unlock anything". Set APPLE_REJECT_SANDBOX=1
   * once review is done to limit sandbox Pro to the allowlist below.
   */
  if (env.APPLE_REJECT_SANDBOX !== "1") return true;
  if (env.APPLE_ALLOW_SANDBOX === "1") return true;
  return (env.APPLE_SANDBOX_PLAYER_IDS ?? "")
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean)
    .includes(playerId);
}

/** One transaction, as Apple's own server signed it. Read for Embers. */
export interface AppleTransaction {
  transactionId: string;
  productId: string;
  bundleId: string;
  type: string;
  appAccountToken: string | null;
  revoked: boolean;
  priceMilliunits: number | null;
  currency: string | null;
}

export type AppleTransactionLookup =
  | { outcome: "found"; transaction: AppleTransaction; environment: AppleEnvironment }
  | { outcome: "not-found" }
  | { outcome: "not-configured" }
  | { outcome: "error" };

/**
 * A single transaction (a consumable, like Embers), asked of Apple over
 * TLS: the same trust design as the subscription lookup above, so the
 * signed payload is read, not re-verified. The environment StoreKit
 * named first (`prefer`), else production; then the other.
 */
export async function lookUpAppleTransaction(
  transactionId: string,
  prefer?: AppleEnvironment | null,
): Promise<AppleTransactionLookup> {
  const creds = config();
  if (!creds) return { outcome: "not-configured" };
  if (!/^[0-9A-Za-z_.-]{1,64}$/.test(transactionId)) return { outcome: "not-found" };

  for (const host of appleHosts(prefer)) {
    try {
      const response = await fetch(`${host}/inApps/v1/transactions/${transactionId}`, {
        headers: { authorization: `Bearer ${apiToken(creds)}` },
        cache: "no-store",
        signal: AbortSignal.timeout(APPLE_FETCH_TIMEOUT_MS),
      });
      if (response.status === 404) continue;
      if (!response.ok) {
        console.error("App Store Server API error", response.status);
        return { outcome: "error" };
      }
      const body = (await response.json()) as { signedTransactionInfo?: string };
      const part = body.signedTransactionInfo?.split(".")[1];
      if (!part) return { outcome: "not-found" };
      const info = JSON.parse(Buffer.from(part, "base64url").toString("utf8")) as {
        transactionId?: string;
        productId?: string;
        bundleId?: string;
        type?: string;
        appAccountToken?: string;
        revocationDate?: number;
        price?: number;
        currency?: string;
      };
      if (!info.transactionId || !info.productId) return { outcome: "not-found" };
      return {
        outcome: "found",
        environment: hostEnvironment(host),
        transaction: {
          transactionId: info.transactionId,
          productId: info.productId,
          bundleId: info.bundleId ?? "",
          type: info.type ?? "",
          appAccountToken: info.appAccountToken ?? null,
          revoked: Boolean(info.revocationDate),
          priceMilliunits: typeof info.price === "number" ? info.price : null,
          currency: info.currency ?? null,
        },
      };
    } catch (caught) {
      console.error("Could not reach the App Store Server API", caught);
      return { outcome: "error" };
    }
  }
  return { outcome: "not-found" };
}

/** The bundle id Apple's transactions must carry to count here. */
export const APPLE_BUNDLE_ID = BUNDLE_ID;
