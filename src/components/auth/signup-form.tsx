"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import Link from "next/link";
import { Loader2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { TextInput } from "@/components/ui/controls";
import { describedBy, Field, fieldIds } from "@/components/ui/field";
import { checkSignupHandleAction, signUpWithPassword } from "@/lib/auth/actions";
import { withNext } from "@/lib/auth/redirect";
import { PASSWORD_SIGN_IN_IDLE, type PasswordSignInState } from "@/lib/auth/state";
import {
  SIGNUP_INVITE_HINT,
  SIGNUP_INVITE_LABEL,
  SIGNUP_INVITE_PLACEHOLDER,
} from "@/lib/players/referral-rules";
import {
  emailTypoPrompt,
  emailTypoSuggestion,
  PASSWORD_MIN,
} from "@/lib/auth/signup-rules";
import {
  formatHandle,
  HANDLE_MAX,
  HANDLE_MIN,
  handleWhileTyping,
  type HandleAvailability,
} from "@/lib/players/handle";
import { DROPPED_LINE, safeAction } from "@/lib/safe-action";

function SubmitButton() {
  const { pending } = useFormStatus();

  return (
    <Button type="submit" size="lg" disabled={pending} className="w-full">
      {pending && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
      {pending ? "Creating your account…" : "Create account"}
    </Button>
  );
}

/** What the availability line under the handle field can be showing. */
type HandleStatus = "idle" | "checking" | HandleAvailability;

/**
 * Watches a handle being typed and asks the server whether it is free.
 *
 * The last answer is held WITH the handle that produced it, and "still
 * checking" is derived by comparing that to what is currently typed —
 * the same shape `ChooseUsernameForm` uses, for the same two reasons:
 * nothing is set synchronously in the effect (a cascading render, and
 * the lint rule says so), and a stale answer landing late cannot be
 * pinned under a fresher handle than the one it was asked about.
 */
function useHandleAvailability(handle: string): HandleStatus {
  const tooShort = handle.length < HANDLE_MIN;

  const [settled, setSettled] = useState<{
    handle: string;
    verdict: HandleAvailability;
  } | null>(null);

  useEffect(() => {
    if (tooShort) return;

    let current = true;
    const timer = setTimeout(() => {
      void safeAction(() => checkSignupHandleAction(handle), "unknown" as const).then(
        (verdict) => {
          if (current) setSettled({ handle, verdict });
        },
      );
    }, 400);

    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [handle, tooShort]);

  return tooShort ? "idle" : settled?.handle === handle ? settled.verdict : "checking";
}

/**
 * Everything an account is, asked once.
 *
 * It used to be an address and a password, with the name and handle on a
 * screen after — reached by a LINK from a success message. The founder
 * walked his own sign-up and named it: "it had me put in my name, set a
 * password, then there was a separate link to choose my username. this
 * should all be on one page."
 *
 * The handle used to write itself from the name. The founder ended
 * that too: "if someone puts in their name, eventually every single
 * username of someone's first name will be taken" — so the field starts
 * empty, is shaped as it is typed, and reports live whether the name is
 * free instead of waiting for the submit button to break the news.
 */
export function SignupForm({
  next,
  inviter: invitedBy = "",
}: {
  next?: string;
  /** The inviter's handle, filled in from an invite link (referral-rules.ts). */
  inviter?: string;
}) {
  const [state, formAction] = useActionState<PasswordSignInState, FormData>(
    (previous, form) =>
      /* A redirect is how signing up succeeds, and safeAction lets it by. */
      safeAction(() => signUpWithPassword(previous, form), {
        status: "error" as const,
        message: DROPPED_LINE,
        fieldErrors: {},
        email: String(form.get("email") ?? ""),
      }),
    PASSWORD_SIGN_IN_IDLE,
  );
  /* The error is said at the top of a form taller than a phone, and the
     button is at the bottom: bring it to the person who just pressed it. */
  const said = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (state.status === "error") said.current?.scrollIntoView({ block: "center" });
  }, [state]);
  /* Held here so a refused submit keeps what was typed. React empties a
     form after its action whatever the action said, so every field is
     held, the password too: in this page only, never sent back to it. */
  const [inviter, setInviter] = useState(invitedBy);
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");

  const [handle, setHandle] = useState("");
  const availability = useHandleAvailability(handle);
  /* The address once. It used to be asked twice; now a mistyped
     well-known domain gets one line under the field offering the fix
     (see emailTypoSuggestion). An offer only: it never holds the button. */
  const [email, setEmail] = useState("");
  const emailSuggestion = emailTypoSuggestion(email);

  const availabilityLine =
    availability === "checking"
      ? { tone: "text-text-muted", text: "Checking…" }
      : availability === "available"
        ? { tone: "text-success", text: `${formatHandle(handle)} is available.` }
        : availability === "taken"
          ? { tone: "text-danger", text: "That handle is taken. Try another one." }
          : null;

  return (
    <form
      action={formAction}
      noValidate
      className="flex flex-col gap-5 rounded-[var(--radius-panel)] border border-border bg-surface p-6 sm:p-8"
    >
      {next && <input type="hidden" name="next" value={next} />}
      <p
        ref={said}
        role="alert"
        className={
          state.status === "error"
            ? "rounded-[var(--radius-control)] border border-danger/40 bg-danger/10 px-4 py-3 text-sm text-danger"
            : "sr-only"
        }
      >
        {state.status === "error" ? state.message : ""}
      </p>

      <Field name="email" label="Email address">
        <TextInput
          {...fieldIds("email")}
          name="email"
          type="email"
          inputMode="email"
          autoComplete="username"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          aria-describedby={describedBy("email", false, false)}
          autoFocus
          required
        />
        {/* Polite, so the offer is heard without cutting off the typing.
            The whole line is the button: one tap puts the fix in the field. */}
        <p aria-live="polite" className={emailSuggestion ? "text-sm" : "sr-only"}>
          {emailSuggestion && (
            <button
              type="button"
              onClick={() => setEmail(emailSuggestion)}
              className="cursor-pointer text-left break-all text-accent hover:underline"
            >
              {emailTypoPrompt(emailSuggestion)}
            </button>
          )}
        </p>
      </Field>

      <Field
        name="password"
        label="Password"
        hint={`At least ${PASSWORD_MIN} characters. A password manager's suggestion is perfect.`}
      >
        <TextInput
          {...fieldIds("password")}
          name="password"
          type="password"
          autoComplete="new-password"
          minLength={PASSWORD_MIN}
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          aria-describedby={describedBy("password", false, true)}
          required
        />
      </Field>

      <Field
        name="displayName"
        label="Your name"
        hint="What people see next to everything you post. Spaces and capitals are fine."
      >
        <TextInput
          {...fieldIds("displayName")}
          name="displayName"
          autoComplete="nickname"
          maxLength={40}
          value={displayName}
          onChange={(event) => setDisplayName(event.target.value)}
          placeholder="Your name"
          aria-describedby={describedBy("displayName", false, true)}
          required
        />
      </Field>

      <Field
        name="handle"
        label="Your handle"
        hint="How people look you up. Letters, numbers and underscores only."
      >
        {/* The at-sign sits inside the field so this input keeps the same
            left edge as the three above it. */}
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
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            maxLength={HANDLE_MAX}
            placeholder="your_handle"
            value={handle}
            onChange={(event) => setHandle(handleWhileTyping(event.target.value))}
            aria-describedby={describedBy("handle", false, true)}
            required
          />
        </div>
        {/* Polite so a screen reader hears the verdict without being
            interrupted mid-word on every keystroke. */}
        <p
          aria-live="polite"
          className={`text-sm ${availabilityLine?.tone ?? "sr-only"}`}
        >
          {availabilityLine?.text ?? ""}
        </p>
      </Field>

      {/* Optional, and checked on the server: a handle nobody has is
          refused before the account is made (referral-rules.ts). The
          app's form asks the same, in the same words. */}
      <Field name="inviter" label={SIGNUP_INVITE_LABEL} hint={SIGNUP_INVITE_HINT}>
        <div className="relative">
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-text-muted"
          >
            @
          </span>
          <TextInput
            {...fieldIds("inviter")}
            name="inviter"
            className="w-full pl-7"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            maxLength={HANDLE_MAX + 1}
            placeholder={SIGNUP_INVITE_PLACEHOLDER}
            value={inviter}
            onChange={(event) => setInviter(handleWhileTyping(event.target.value))}
            aria-describedby={describedBy("inviter", false, true)}
          />
        </div>
      </Field>

      {/* Agreement is said where the account is made, with both
          documents a tap away: App Review wants the terms, and their
          zero tolerance for abuse, accepted at sign-up. The app's form
          carries the same sentence. */}
      <p className="text-center text-sm text-text-muted">
        By creating an account you agree to the{" "}
        <Link href="/terms" className="text-accent hover:underline">
          Terms of use
        </Link>{" "}
        and{" "}
        <Link href="/privacy" className="text-accent hover:underline">
          Privacy policy
        </Link>
        , including zero tolerance for abusive content.
      </p>

      <SubmitButton />

      <p className="text-center text-sm text-text-muted">
        Already have an account?{" "}
        <Link href={withNext("/login", next)} className="text-accent hover:underline">
          Sign in
        </Link>
      </p>
    </form>
  );
}
