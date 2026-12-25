"use client";

import { useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Loader2, X } from "lucide-react";

import { TextInput } from "@/components/ui/controls";
import { describedBy, Field, fieldIds } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { HANDLE_MAX, HANDLE_MIN, handleWhileTyping } from "@/lib/players/handle";
import {
  checkStoreHandleAction,
  setStoreHandleAction,
} from "@/lib/stores/handle-actions";
import { STORE_PAGE_IDLE, type StorePageState } from "@/lib/stores/page-schema";

type Availability = "idle" | "checking" | "free" | "taken" | "bad" | "yours";

/**
 * The store's @handle, in Settings (2026-12-25): the address its page
 * lives at and the name players find it by, in one pool with player
 * handles. Live availability the way the player setup's handle field
 * has it; the save is validated again on the server. The setup wizard
 * draws it too, and a save refreshes the page so its preview shows the
 * new @handle at once.
 */
export function StoreHandleForm({
  storeId,
  handle: current,
}: {
  storeId: string;
  /** The handle today, without the "@". Empty before the migration. */
  handle: string;
}) {
  const [state, action] = useActionState<StorePageState, FormData>(
    setStoreHandleAction,
    STORE_PAGE_IDLE,
  );
  const router = useRouter();
  useEffect(() => {
    if (state.status === "done") router.refresh();
  }, [state, router]);
  const [handle, setHandle] = useState(current);
  const trimmed = handle.trim();
  const tooShort = trimmed.length < HANDLE_MIN;
  const unchanged = trimmed === current;

  /* The last answer and which handle it was for, so a late answer for
     "dra" never shows while "dragonslair" is typed. */
  const [settled, setSettled] = useState<{
    handle: string;
    verdict: "free" | "taken" | "bad";
  } | null>(null);

  useEffect(() => {
    if (tooShort || unchanged) return;
    let live = true;
    const timer = setTimeout(() => {
      void checkStoreHandleAction(storeId, trimmed).then((verdict) => {
        if (live) setSettled({ handle: trimmed, verdict });
      });
    }, 350);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [storeId, trimmed, tooShort, unchanged]);

  const availability: Availability = tooShort
    ? "idle"
    : unchanged
      ? "yours"
      : settled?.handle === trimmed
        ? settled.verdict
        : "checking";

  const error = state.status === "error" ? (state.message ?? undefined) : undefined;

  return (
    <form action={action} noValidate className="flex flex-col gap-3">
      <input type="hidden" name="storeId" value={storeId} />
      <Field
        name="handle"
        label="Handle"
        hint="How players find you, and your page's address. Letters, numbers and underscores only."
        error={error}
      >
        <div className="relative">
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-text-muted"
          >
            @
          </span>
          <TextInput
            {...fieldIds("handle")}
            name="handle"
            className="w-full pl-7"
            value={handle}
            onChange={(event) => setHandle(handleWhileTyping(event.target.value))}
            required
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            maxLength={HANDLE_MAX}
            placeholder="yourstore"
            aria-invalid={error ? true : undefined}
            aria-describedby={describedBy("handle", !!error, true)}
          />
        </div>
      </Field>

      {!error && <Verdict availability={availability} handle={trimmed} />}
      {state.status === "done" && state.message && (
        <p role="status" className="text-sm text-success">
          {state.message}
        </p>
      )}

      <div>
        <SubmitButton label="Save handle" size="sm" variant="secondary" />
      </div>
    </form>
  );
}

function Verdict({
  availability,
  handle,
}: {
  availability: Availability;
  handle: string;
}) {
  if (availability === "idle" || availability === "bad" || availability === "yours") {
    return null;
  }
  if (availability === "checking") {
    return (
      <p className="flex items-center gap-1.5 text-sm text-text-muted">
        <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
        Checking…
      </p>
    );
  }
  const free = availability === "free";
  return (
    <p
      role="status"
      className={`flex items-center gap-1.5 text-sm ${free ? "text-success" : "text-danger"}`}
    >
      {free ? (
        <Check className="size-3.5" aria-hidden="true" />
      ) : (
        <X className="size-3.5" aria-hidden="true" />
      )}
      {free ? `@${handle} is free.` : `@${handle} is taken.`}
    </p>
  );
}
