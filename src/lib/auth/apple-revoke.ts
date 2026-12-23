import "server-only";

import { createPrivateKey, createSign } from "node:crypto";

import { getSupabaseAdmin } from "@/lib/supabase/admin";

/**
 * SIGN IN WITH APPLE: revoking on account deletion (App Store Review
 * Guideline 5.1.1(v)). When an account made with Apple is deleted, its
 * Apple token is revoked so the link also leaves the person's Apple ID
 * settings.
 *
 * Nothing about Apple is stored. At deletion the app asks Apple for a
 * fresh authorization code (the Face ID sheet), sends it with the
 * deletion, and the server trades it for Apple's refresh token and
 * revokes that, then deletes the account.
 *
 * Needs the Sign in with Apple key, from Apple Developer -> Keys, in the
 * server's environment (never in the app):
 *   APPLE_TEAM_ID         the team id
 *   APPLE_SIGN_IN_KEY_ID  the key's id
 *   APPLE_SIGN_IN_KEY     the .p8 file's contents
 * Without them `appleRevokeConfigured()` is false and deletion goes ahead
 * as it always has.
 */

const APP_BUNDLE_ID = "gg.cardflare.app";
const APPLE = "https://appleid.apple.com";

export function appleRevokeConfigured(): boolean {
  return Boolean(
    process.env.APPLE_TEAM_ID &&
    process.env.APPLE_SIGN_IN_KEY_ID &&
    process.env.APPLE_SIGN_IN_KEY,
  );
}

/** Whether this sign-in was made with Apple (Supabase's provider list). */
export async function isAppleAccount(userId: string): Promise<boolean> {
  const { data, error } = await getSupabaseAdmin().auth.admin.getUserById(userId);
  if (error || !data.user) return false;
  const providers = (data.user.app_metadata?.providers ?? []) as unknown[];
  return (
    data.user.app_metadata?.provider === "apple" ||
    providers.includes("apple") ||
    (data.user.identities ?? []).some((identity) => identity.provider === "apple")
  );
}

const base64url = (input: Buffer | string) => Buffer.from(input).toString("base64url");

/** Apple's client secret: an ES256 JWT signed with the .p8, good for five minutes. */
function clientSecret(): string {
  const now = Math.floor(Date.now() / 1000);
  const header = { alg: "ES256", kid: process.env.APPLE_SIGN_IN_KEY_ID };
  const claims = {
    iss: process.env.APPLE_TEAM_ID,
    iat: now,
    exp: now + 300,
    aud: APPLE,
    sub: APP_BUNDLE_ID,
  };
  const body = `${base64url(JSON.stringify(header))}.${base64url(JSON.stringify(claims))}`;
  /* A key pasted into an env var often has its line breaks as "\n". */
  const pem = String(process.env.APPLE_SIGN_IN_KEY).replace(/\\n/g, "\n");
  const signature = createSign("SHA256")
    .update(body)
    .sign({ key: createPrivateKey(pem), dsaEncoding: "ieee-p1363" });
  return `${body}.${base64url(signature)}`;
}

/**
 * The code traded for Apple's refresh token, and that token revoked.
 * True when Apple confirmed the revocation.
 */
export async function revokeAppleWithCode(authorizationCode: string): Promise<boolean> {
  try {
    const secret = clientSecret();
    const tokens = await fetch(`${APPLE}/auth/token`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: APP_BUNDLE_ID,
        client_secret: secret,
        code: authorizationCode,
        grant_type: "authorization_code",
      }),
      signal: AbortSignal.timeout(10_000),
    });
    const answer = (await tokens.json().catch(() => ({}))) as {
      refresh_token?: string;
      access_token?: string;
    };
    const token = answer.refresh_token ?? answer.access_token;
    if (!tokens.ok || !token) {
      console.error("Apple refused the authorization code", tokens.status);
      return false;
    }
    const revoked = await fetch(`${APPLE}/auth/revoke`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: APP_BUNDLE_ID,
        client_secret: secret,
        token,
        token_type_hint: answer.refresh_token ? "refresh_token" : "access_token",
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!revoked.ok) console.error("Apple did not revoke the token", revoked.status);
    return revoked.ok;
  } catch (error) {
    console.error("Apple revocation failed", error);
    return false;
  }
}
