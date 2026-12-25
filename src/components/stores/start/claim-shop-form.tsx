"use client";

import { useActionState, useState } from "react";
import { ChevronDown } from "lucide-react";

import { Select, TextInput, Textarea } from "@/components/ui/controls";
import { Field, describedBy, fieldIds } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { CLAIM_NOTES_LIMIT, CLAIM_ROLES } from "@/lib/stores/claim-schema";
import { claimShopAction } from "@/lib/stores/store-start-actions";
import { CLAIM_THIS_SHOP } from "@/lib/stores/store-start-copy";
import { CLAIM_SHOP_IDLE, type ClaimShopState } from "@/lib/stores/store-start-schema";

/**
 * The claim, signed in: the account already says who they are and
 * where to reply, so the form is the name (filled in), the role, and
 * two optional lines folded away.
 */
export function ClaimShopForm({
  storeId,
  defaultName,
  accountEmail,
}: {
  storeId: string;
  defaultName: string;
  accountEmail: string;
}) {
  const [state, action] = useActionState<ClaimShopState, FormData>(
    claimShopAction,
    CLAIM_SHOP_IDLE,
  );
  const errors = state.status === "error" ? state.errors : {};
  const [more, setMore] = useState(Boolean(errors.businessEmail || errors.notes));

  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      <input type="hidden" name="storeId" value={storeId} />

      <div className="grid gap-4 sm:grid-cols-[1.4fr_1fr]">
        <Field name="claimantName" label="Your name" error={errors.claimantName}>
          <TextInput
            {...fieldIds("claimantName")}
            name="claimantName"
            defaultValue={defaultName}
            required
            maxLength={120}
            autoComplete="name"
            aria-invalid={Boolean(errors.claimantName)}
            aria-describedby={describedBy(
              "claimantName",
              Boolean(errors.claimantName),
              false,
            )}
          />
        </Field>
        <Field name="claimantRole" label="Your role">
          <Select
            {...fieldIds("claimantRole")}
            name="claimantRole"
            defaultValue={CLAIM_ROLES[0]}
          >
            {CLAIM_ROLES.map((role) => (
              <option key={role} value={role}>
                {role}
              </option>
            ))}
          </Select>
        </Field>
      </div>

      <p className="text-xs text-text-muted">
        We reply to <span className="text-text-secondary">{accountEmail}</span>, the
        address on your account.
      </p>

      {more ? (
        <>
          <Field
            name="businessEmail"
            label="Shop email"
            hint="Optional. An address at the shop's own website is the quickest proof."
            error={errors.businessEmail}
          >
            <TextInput
              {...fieldIds("businessEmail")}
              name="businessEmail"
              type="email"
              autoComplete="off"
              aria-invalid={Boolean(errors.businessEmail)}
              aria-describedby={describedBy(
                "businessEmail",
                Boolean(errors.businessEmail),
                true,
              )}
            />
          </Field>
          <Field
            name="notes"
            label="Anything else"
            hint="Optional."
            error={errors.notes}
          >
            <Textarea
              {...fieldIds("notes")}
              name="notes"
              maxLength={CLAIM_NOTES_LIMIT}
              className="min-h-20"
              aria-invalid={Boolean(errors.notes)}
              aria-describedby={describedBy("notes", Boolean(errors.notes), true)}
            />
          </Field>
        </>
      ) : (
        <button
          type="button"
          onClick={() => setMore(true)}
          className="flex items-center gap-1 self-start text-sm text-text-secondary underline-offset-4 hover:text-text-primary hover:underline"
        >
          Add a shop email or a note
          <ChevronDown className="size-4" aria-hidden="true" />
        </button>
      )}

      {state.status === "error" && (
        <p role="alert" className="text-sm text-danger">
          {state.message}
        </p>
      )}

      <SubmitButton
        label={CLAIM_THIS_SHOP}
        pendingLabel="Sending…"
        size="lg"
        className="w-full"
      />
    </form>
  );
}
