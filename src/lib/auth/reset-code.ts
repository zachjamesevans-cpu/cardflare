import "server-only";

import { isEmailConfigured, sendEmail } from "@/lib/email/client";
import { resetCodeEmail } from "@/lib/email/reset-code";
import { getSupabaseAdmin } from "@/lib/supabase/admin";

/**
 * Password reset inside the app (2026-12-23): a six-digit code by email,
 * then the code and a new password typed into the app, which comes back
 * signed in. No website in the middle.
 *
 * The code is Supabase's own recovery one-time code, minted with the
 * admin API (the same `generateLink` the website's reset link uses) and
 * sent by cardflare's own mail, so it works on any device and is not held
 * to Supabase's two-emails-an-hour sender. An address with no account
 * mints nothing and the phone is told "sent" either way: nothing leaks.
 */
export async function sendResetCode(email: string): Promise<void> {
  if (!isEmailConfigured()) {
    console.error("Reset code not sent: email is not configured.");
    return;
  }
  const { data, error } = await getSupabaseAdmin().auth.admin.generateLink({
    type: "recovery",
    email,
  });
  const code = data?.properties?.email_otp;
  if (error || !code) return;
  const sent = await sendEmail(resetCodeEmail(email, code));
  if (sent.status !== "sent") {
    console.error(
      "Reset code email failed",
      sent.status === "failed" ? sent.reason : sent.status,
    );
  }
}

export type ResetOutcome =
  | { ok: true; accessToken: string; refreshToken: string }
  | { ok: false; error: "bad-code" | "unavailable" };

/**
 * The code checked (Supabase's /verify, recovery), the new password set
 * on that account, and the session the check opened handed back, so the
 * phone is signed in. A wrong or used code is one answer, "bad-code".
 */
export async function resetWithCode(
  url: string,
  anonKey: string,
  email: string,
  code: string,
  password: string,
): Promise<ResetOutcome> {
  try {
    const upstream = await fetch(`${url}/auth/v1/verify`, {
      method: "POST",
      headers: { "content-type": "application/json", apikey: anonKey },
      body: JSON.stringify({ type: "recovery", email, token: code }),
      signal: AbortSignal.timeout(10_000),
    });
    const result = (await upstream.json().catch(() => ({}))) as {
      access_token?: string;
      refresh_token?: string;
      user?: { id?: string };
    };
    const userId = result.user?.id;
    if (!upstream.ok || !result.access_token || !userId) {
      return { ok: false, error: "bad-code" };
    }
    const { error } = await getSupabaseAdmin().auth.admin.updateUserById(userId, {
      password,
    });
    if (error) {
      console.error("Could not set the new password", error.message);
      return { ok: false, error: "unavailable" };
    }
    return {
      ok: true,
      accessToken: result.access_token,
      refreshToken: result.refresh_token ?? "",
    };
  } catch {
    return { ok: false, error: "unavailable" };
  }
}
