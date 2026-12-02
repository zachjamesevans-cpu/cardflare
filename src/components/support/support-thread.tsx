"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, RotateCcw } from "lucide-react";

import { buttonStyles } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import type { SupportLine } from "@/lib/support/support";
import {
  playerReplyAction,
  resolveAction,
  staffReplyAction,
} from "@/lib/support/support-actions";
import {
  reasonLabel,
  REOPEN,
  RESOLVE,
  RESOLVED,
  SUPPORT_MESSAGE_MAX,
  type SupportQueue,
} from "@/lib/support/support-copy";

/**
 * One conversation with cardflare: the lines, and the box to answer.
 * A player answers in their own queue; staff answer as cardflare and can
 * resolve it (2026-11-29). The app draws the same screen.
 */
export function SupportThread({
  lines,
  mode,
}: {
  lines: SupportLine[];
  mode:
    | { kind: "player"; queue: SupportQueue }
    | { kind: "staff"; threadId: string; resolved: boolean };
}) {
  const router = useRouter();
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const send = () => {
    const body = draft.trim();
    if (!body || pending) return;
    setError(null);
    start(async () => {
      const result =
        mode.kind === "player"
          ? await playerReplyAction(mode.queue, body)
          : await staffReplyAction(mode.threadId, body);
      if (!result.ok) {
        setError("Could not send that. Try again in a moment.");
        return;
      }
      setDraft("");
      router.refresh();
    });
  };

  const resolve = (next: boolean) => {
    if (mode.kind !== "staff" || pending) return;
    start(async () => {
      await resolveAction(mode.threadId, next);
      router.refresh();
    });
  };

  return (
    <div className="flex flex-col gap-4">
      {mode.kind === "staff" && (
        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => resolve(!mode.resolved)}
            disabled={pending}
            className={buttonStyles(mode.resolved ? "secondary" : "primary", "sm")}
          >
            {mode.resolved ? (
              <RotateCcw className="size-4" aria-hidden="true" />
            ) : (
              <Check className="size-4" aria-hidden="true" />
            )}
            {mode.resolved ? REOPEN : RESOLVE}
          </button>
        </div>
      )}

      <ol className="flex flex-col gap-3">
        {lines.map((line) => {
          const mine = mode.kind === "player" ? !line.fromStaff : line.fromStaff;
          const why =
            reasonLabel(line.reason) ?? (line.reason === "report" ? "Report" : null);
          return (
            <li
              key={line.id}
              className={cn("flex flex-col gap-1", mine ? "items-end" : "items-start")}
            >
              {/* Who and why, for staff only. A player's chat is bubbles
                  alone, the way Instagram's is (2026-12-01): "the 'you'
                  can go, these are ppl who have used phones before". */}
              {mode.kind === "staff" && (
                <span className="text-xs text-text-muted">
                  {line.author}
                  {why ? ` · ${why}` : ""}
                </span>
              )}
              <p
                className={cn(
                  "max-w-[85%] rounded-[var(--radius-card)] px-3 py-2 text-sm whitespace-pre-wrap",
                  mine
                    ? "bg-accent text-accent-contrast"
                    : "bg-elevated text-text-primary",
                )}
              >
                {line.body}
              </p>
              {line.context && (
                <span className="max-w-[85%] text-xs text-text-muted">
                  {Object.entries(line.context)
                    .map(([key, value]) => `${key}: ${String(value)}`)
                    .join(" · ")}
                </span>
              )}
            </li>
          );
        })}
      </ol>

      {mode.kind === "staff" && mode.resolved && (
        <p className="text-center text-sm text-text-muted">{RESOLVED}</p>
      )}

      <form
        onSubmit={(event) => {
          event.preventDefault();
          send();
        }}
        className="flex flex-col gap-2"
      >
        <textarea
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          maxLength={SUPPORT_MESSAGE_MAX}
          rows={3}
          placeholder={mode.kind === "staff" ? "Reply as cardflare" : "Write a message"}
          className="w-full rounded-[var(--radius-control)] border border-border bg-surface p-3 text-sm text-text-primary"
        />
        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
        <button
          type="submit"
          disabled={pending || !draft.trim()}
          className={cn(buttonStyles("primary", "sm"), "self-end")}
        >
          Send
        </button>
      </form>
    </div>
  );
}
