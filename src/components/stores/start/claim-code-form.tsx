"use client";

import { useActionState } from "react";

import { TextInput } from "@/components/ui/controls";
import { SubmitButton } from "@/components/ui/submit-button";
import { claimCodeAction } from "@/lib/stores/store-start-actions";
import { CLAIM_CODE_IDLE, type ClaimCodeState } from "@/lib/stores/store-start-schema";

/** The six digits from the email, typed back. */
export function ClaimCodeForm({ claimId, email }: { claimId: string; email: string }) {
  const [state, action] = useActionState<ClaimCodeState, FormData>(
    claimCodeAction,
    CLAIM_CODE_IDLE,
  );

  return (
    <form action={action} className="flex flex-col gap-3">
      <input type="hidden" name="claimId" value={claimId} />
      <label htmlFor="claim-code" className="text-sm text-text-secondary">
        Your address is at the shop&rsquo;s own website, so it can be yours right now.
        We sent a code to <span className="text-text-primary">{email}</span>.
      </label>
      <TextInput
        id="claim-code"
        name="code"
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="[0-9]*"
        maxLength={10}
        placeholder="123456"
        className="h-14 text-center font-mono text-2xl tracking-[0.4em]"
        aria-invalid={state.status === "error"}
      />
      {state.status === "error" && (
        <p role="alert" className="text-sm text-danger">
          {state.message}
        </p>
      )}
      <SubmitButton
        label="Confirm"
        pendingLabel="Checking…"
        size="lg"
        className="w-full"
      />
      <p className="text-xs text-text-muted">
        No code? Your claim still reaches a person at cardflare, who will check it.
      </p>
    </form>
  );
}
