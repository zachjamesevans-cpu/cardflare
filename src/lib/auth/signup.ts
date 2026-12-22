import "server-only";

import { followWelcomeAccount } from "@/lib/players/welcome-follow";
import { grantWelcomeGift } from "@/lib/players/welcome-gift";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase/admin";
import { createPlayerWithFreeName, playerForUser } from "@/lib/players/accounts";
import { handleSeedFrom } from "@/lib/players/handle";
import { starterNameFromEmail } from "@/lib/auth/signup-schema";
import { inviterAtSignup, playerByHandle } from "@/lib/players/referrals";

/**
 * Open sign-up: an account from nothing but an address and a password.
 *
 * Player accounts were invite-only through the pilot; the founder opened
 * the door once TestFlight became the invitation. The account is created
 * with the admin API and `email_confirm: true`, exactly like the invite
 * flow always has - holding the app IS the confirmation, and a
 * confirmation email between a tester and their first room is where
 * sign-ups go to die.
 *
 * The players row is created HERE, not left for a later sign-in to
 * discover: a signed-up account with no player row would be signed in
 * and profileless. The name is a placeholder off the address; the very
 * next screen asks for the real one.
 *
 * "Already registered" is reported as itself. Sign-up is the one door
 * where hiding it helps nobody: the person typing their own address
 * needs "sign in instead", and the enumeration ship sailed the moment
 * any public sign-up form existed.
 */

export type SignupOutcome =
  | { ok: true }
  | {
      ok: false;
      reason: "already-registered" | "handle-taken" | "inviter-not-found" | "failed";
    };

export async function openSignup(
  email: string,
  password: string,
  /**
   * What they typed on the way in. Sign-up asks for both now rather than
   * making the name a second screen, so the account is somebody from the
   * moment it exists instead of carrying a placeholder off the address.
   */
  identity: { displayName: string; handle: string },
  /**
   * "Invited by a friend?": the inviter's @handle, optional. Checked
   * BEFORE the account is made, so a typo is a form error rather than an
   * account with no inviter; recorded right after (referrals.ts).
   */
  inviter?: string | null,
): Promise<SignupOutcome> {
  if (!isSupabaseConfigured()) return { ok: false, reason: "failed" };

  const inviterHandle = inviter?.trim() ? inviter.trim() : null;
  if (inviterHandle && !(await playerByHandle(inviterHandle))) {
    return { ok: false, reason: "inviter-not-found" };
  }

  const admin = getSupabaseAdmin();

  const { data: created, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });

  if (error || !created?.user) {
    if (isAlreadyRegistered(error)) return { ok: false, reason: "already-registered" };
    console.error("Could not create the account", error?.message);
    return { ok: false, reason: "failed" };
  }

  const playerError = await createPlayerWithFreeName(
    admin,
    created.user.id,
    identity.displayName,
    identity.handle,
  );

  if (playerError) {
    /*
     * The auth account exists but the player row failed. Leaving the
     * half-made account behind would make a retry report "already
     * registered" with no way through, so it is cleaned up and the
     * whole thing reads as one failed attempt.
     */
    await admin.auth.admin.deleteUser(created.user.id);

    /* Told apart, because one of these is the person's to fix and the
       other is ours. A chosen handle that is taken is a form error. */
    if (playerError.message === "handle-taken") {
      return { ok: false, reason: "handle-taken" };
    }

    console.error("Could not create the player at sign-up", playerError);
    return { ok: false, reason: "failed" };
  }

  /* Somebody in their Feed on day one: the founder (welcome-follow.ts). */
  await followWelcomeAccount(created.user.id);
  /* Enough for a first card border, once (welcome-gift.ts). */
  await grantWelcomeGift(created.user.id);
  /* Who invited them, when they said (referrals.ts). Never fails sign-up. */
  if (inviterHandle) await inviterAtSignup(created.user.id, inviterHandle);

  return { ok: true };
}

function isAlreadyRegistered(
  error: { message: string; status?: number } | null,
): boolean {
  if (!error) return false;
  return (
    error.status === 422 ||
    /already (been )?registered|already exists|email_exists/i.test(error.message)
  );
}

/**
 * SIGNING UP WITH APPLE (or another provider), 2026-12-22.
 *
 * Supabase makes the auth account when somebody first signs in with
 * Apple; nothing makes their players row, so they would be signed in
 * and profileless (the website read them as "unaffiliated"). This runs
 * after every provider sign-in, on the app's Apple action and the
 * website's /auth/callback, and makes the row only the first time:
 * the name Apple gave (only on the first sign-in, and only if they
 * shared it), else one off the address, else "Collector"; a handle
 * seeded from it; then the same welcome follow and gift as a password
 * sign-up. A store owner's login is left alone (no player is made for
 * a store account), and so is anybody who already has a player.
 *
 * Returns whether a player was made, so the app can say "welcome".
 */
export async function ensureProviderPlayer(
  user: { id: string; email?: string | null },
  givenName?: string | null,
): Promise<{ created: boolean; ok: boolean }> {
  if (!isSupabaseConfigured()) return { created: false, ok: false };
  const admin = getSupabaseAdmin();
  const [existing, owner] = await Promise.all([
    playerForUser(user.id),
    admin
      .from("store_members")
      .select("store_id")
      .eq("user_id", user.id)
      .eq("role", "owner")
      .limit(1),
  ]);
  if (existing) return { created: false, ok: true };
  if ((owner.data ?? []).length > 0) return { created: false, ok: true };

  /* Apple's relay addresses (…@privaterelay.appleid.com) make a poor
     name: the person's own name when they shared it, else a plain one. */
  const relay = /privaterelay\.appleid\.com$/i.test(user.email ?? "");
  const name =
    givenName?.trim().slice(0, 40) ||
    (user.email && !relay ? starterNameFromEmail(user.email) : "") ||
    "Collector";
  const playerError = await createPlayerWithFreeName(
    admin,
    user.id,
    name,
    handleSeedFrom(name),
  );
  if (playerError) {
    console.error("Could not create the player after a provider sign-in", playerError);
    return { created: false, ok: false };
  }
  await followWelcomeAccount(user.id);
  await grantWelcomeGift(user.id);
  return { created: true, ok: true };
}
