import { cookies } from "next/headers";
import { NextResponse } from "next/server";

import { INVITE_COOKIE, inviteHandle } from "@/lib/players/referral-rules";

export const dynamic = "force-dynamic";

/** Thirty days: long enough to come back to sign-up later the same month. */
const INVITE_COOKIE_SECONDS = 30 * 24 * 60 * 60;

/**
 * "Sign up on the web" from an invite page (/i/<handle>): remember the
 * inviter in a cookie, so sign-up fills them in even if the visitor
 * wanders off and comes back, then open sign-up with the inviter named.
 * The sign-up form is still the source of truth: the field can be
 * cleared or changed, and the server checks the handle again.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ handle: string }> },
): Promise<Response> {
  const raw = (await params).handle;
  let handle: string | null = null;
  try {
    handle = inviteHandle(decodeURIComponent(raw));
  } catch {
    handle = null;
  }
  const target = new URL(handle ? `/signup?invite=${handle}` : "/signup", request.url);
  if (handle) {
    (await cookies()).set(INVITE_COOKIE, handle, {
      maxAge: INVITE_COOKIE_SECONDS,
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
    });
  }
  return NextResponse.redirect(target, 303);
}
