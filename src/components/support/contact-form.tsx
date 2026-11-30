"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";

import { buttonStyles } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { contactAction } from "@/lib/support/support-actions";
import {
  CONTACT_PLACEHOLDER,
  CONTACT_PROMPT,
  SUPPORT_MESSAGE_MAX,
  SUPPORT_REASONS,
  type SupportReason,
} from "@/lib/support/support-copy";

/**
 * Contact us, on the website (2026-11-29): pick why, say what happened,
 * and the conversation opens with CardFlare Support (or CardFlare Team,
 * for a suggestion). A bug report carries the browser and the page.
 */
export function ContactForm() {
  const router = useRouter();
  const [reason, setReason] = useState<SupportReason | null>(null);
  const [body, setBody] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const send = () => {
    if (!reason || !body.trim() || pending) return;
    setError(null);
    const context =
      reason === "bug"
        ? {
            platform: "web",
            browser:
              typeof navigator !== "undefined"
                ? navigator.userAgent.slice(0, 160)
                : "unknown",
            from:
              typeof document !== "undefined"
                ? document.referrer || "direct"
                : "unknown",
          }
        : null;
    start(async () => {
      const result = await contactAction(reason, body, context);
      if (!result.ok) {
        setError(result.message);
        return;
      }
      router.push(`/support/${result.queue}`);
    });
  };

  return (
    <div className="flex flex-col gap-4">
      <p className="font-semibold text-text-primary">{CONTACT_PROMPT}</p>
      <div className="grid gap-2 sm:grid-cols-2">
        {SUPPORT_REASONS.map((entry) => (
          <button
            key={entry.id}
            type="button"
            onClick={() => setReason(entry.id)}
            aria-pressed={reason === entry.id}
            className={cn(
              "flex flex-col items-start gap-0.5 rounded-[var(--radius-control)] border p-3 text-left",
              reason === entry.id
                ? "border-accent bg-accent/10"
                : "border-border bg-elevated hover:border-border-strong",
            )}
          >
            <span className="text-sm font-semibold text-text-primary">
              {entry.label}
            </span>
            <span className="text-xs text-text-secondary">{entry.hint}</span>
          </button>
        ))}
      </div>
      {reason && (
        <>
          <textarea
            value={body}
            onChange={(event) => setBody(event.target.value)}
            maxLength={SUPPORT_MESSAGE_MAX}
            rows={5}
            placeholder={CONTACT_PLACEHOLDER}
            className="w-full rounded-[var(--radius-control)] border border-border bg-surface p-3 text-sm text-text-primary"
          />
          {error && (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          )}
          <button
            type="button"
            onClick={send}
            disabled={pending || !body.trim()}
            className={cn(buttonStyles("primary", "sm"), "self-end")}
          >
            Send
          </button>
        </>
      )}
    </div>
  );
}
