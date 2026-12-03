"use client";

import type { ReactNode } from "react";

import { forgetAccountLocals } from "@/lib/account-locals";

/**
 * A sign-out form that also empties what this browser kept for the
 * account (lib/account-locals.ts) before the server action runs, so the
 * next account on the browser never opens to the last one's Flare
 * draft. The action itself is the server's, unchanged.
 */
export function SignOutForm({
  action,
  className,
  children,
}: {
  action: () => Promise<void>;
  className?: string;
  children: ReactNode;
}) {
  return (
    <form action={action} onSubmit={() => forgetAccountLocals()} className={className}>
      {children}
    </form>
  );
}
