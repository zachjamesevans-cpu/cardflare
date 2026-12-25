"use client";

import Link from "next/link";
import { useActionState } from "react";

import { SubmitButton } from "@/components/ui/submit-button";
import { TextInput } from "@/components/ui/controls";
import { Field, describedBy, fieldIds } from "@/components/ui/field";
import { PASSWORD_MIN } from "@/lib/auth/signup-rules";
import { storeAccountAction } from "@/lib/stores/store-start-actions";
import {
  STORE_ACCOUNT_IDLE,
  type StoreAccountState,
} from "@/lib/stores/store-start-schema";

/**
 * The account step, signed out: one address and one password. New
 * addresses get an account; an address that already has one is simply
 * signed in. Either way the flow carries on where it was.
 */
export function AccountForm({ next }: { next: string }) {
  const [state, action] = useActionState<StoreAccountState, FormData>(
    storeAccountAction,
    STORE_ACCOUNT_IDLE,
  );
  const error = state.status === "error" ? state : null;

  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      <input type="hidden" name="next" value={next} />
      <Field name="email" label="Email">
        <TextInput
          {...fieldIds("email")}
          name="email"
          type="email"
          defaultValue={error?.email ?? ""}
          required
          autoComplete="email"
          inputMode="email"
          aria-describedby={describedBy("email", false, false)}
        />
      </Field>
      <Field
        name="password"
        label="Password"
        hint={`New here? Pick one, at least ${PASSWORD_MIN} characters. Have an account? Use yours.`}
      >
        <TextInput
          {...fieldIds("password")}
          name="password"
          type="password"
          required
          minLength={PASSWORD_MIN}
          autoComplete="current-password"
          aria-describedby={describedBy("password", false, true)}
        />
      </Field>

      {error && (
        <p role="alert" className="text-sm text-danger">
          {error.message}{" "}
          {error.forgot && (
            <Link
              href="/login/reset"
              className="text-accent underline-offset-4 hover:underline"
            >
              Get a sign-in link
            </Link>
          )}
        </p>
      )}

      <SubmitButton
        label="Continue"
        size="lg"
        className="w-full"
        pendingLabel="One moment…"
      />
    </form>
  );
}
