import { useEffect, useState } from "react";

import { handleFromInviteUrl } from "./referral-rules";

/**
 * An invite link that opened the app before there was an account to
 * add it to (cardflare.gg/i/<handle>, referral-rules.ts).
 *
 * Signed in, the navigator's linking config opens the Invite screen and
 * none of this is needed. Signed out, the app shows the welcome gate,
 * which has no navigator, so App.tsx hands the link here and the
 * welcome reads it: the splash says who invited you and the sign-up
 * form starts with their @handle filled in. Held in memory for this
 * launch only; once used it is forgotten so it cannot name the inviter
 * of a second account made on the same phone.
 */

let pending: string | null = null;
const listeners = new Set<(handle: string | null) => void>();

/** Remember the inviter from a link that opened the app; true if it was one. */
export function noteInviteUrl(url: string | null | undefined): boolean {
  const handle = handleFromInviteUrl(url);
  if (!handle) return false;
  setPendingInvite(handle);
  return true;
}

export function setPendingInvite(handle: string | null): void {
  pending = handle;
  for (const listener of listeners) listener(pending);
}

export function pendingInvite(): string | null {
  return pending;
}

/** Sign-up used it (or the person cleared it): it must not carry over. */
export function clearPendingInvite(): void {
  setPendingInvite(null);
}

/** The inviter waiting for sign-up, kept current. */
export function usePendingInvite(): string | null {
  const [handle, setHandle] = useState(pending);
  useEffect(() => {
    const listener = (next: string | null) => setHandle(next);
    listeners.add(listener);
    listener(pending);
    return () => {
      listeners.delete(listener);
    };
  }, []);
  return handle;
}
