"use client";

import { useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";

import { buttonStyles } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import type { StoreLine } from "@/lib/stores/inbox";
import { SEND, STORE_MESSAGE_MAX } from "@/lib/stores/store-inbox-copy";

/**
 * One conversation between a player and a store (the store inbox,
 * 2026-12-25): the lines, and the box to answer. The same bubbles as
 * the Support thread. The player sees the store's lines on the left
 * beside its logo and their own on the right; the store's staff see it
 * the other way round, answering as the store. The app draws the same
 * screen.
 */
export function StoreChat({
  lines,
  side,
  send,
  placeholder,
  otherFace,
  empty,
  footnote,
}: {
  lines: StoreLine[];
  /** Whose screen this is: the player's, or the store's console. */
  side: "player" | "store";
  /** The bound Server Action that sends one line. */
  send: (body: string) => Promise<{ ok: true } | { ok: false; message: string }>;
  placeholder: string;
  /** The other side's face, beside the first of each run of their lines. */
  otherFace: ReactNode;
  /** What an empty conversation says. */
  empty?: ReactNode;
  /** The small line under the box: "Replying as Dragon's Lair". */
  footnote?: string;
}) {
  const router = useRouter();
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const submit = () => {
    const body = draft.trim();
    if (!body || pending) return;
    setError(null);
    start(async () => {
      const result = await send(body);
      if (!result.ok) {
        setError(result.message);
        return;
      }
      setDraft("");
      router.refresh();
    });
  };

  return (
    <div className="flex flex-col gap-4">
      {lines.length === 0 && empty}

      {lines.length > 0 && (
        <ol className="flex flex-col gap-2">
          {lines.map((line, index) => {
            const mine = side === "player" ? !line.fromStore : line.fromStore;
            const firstOfRun =
              index === 0 || lines[index - 1].fromStore !== line.fromStore;
            return (
              <li
                key={line.id}
                className={cn(
                  "flex items-end gap-2",
                  mine ? "justify-end" : "justify-start",
                  firstOfRun && index > 0 && "mt-2",
                )}
              >
                {!mine && (
                  <span className="flex size-8 shrink-0 items-center justify-center">
                    {firstOfRun ? otherFace : null}
                  </span>
                )}
                <p
                  className={cn(
                    "max-w-[80%] rounded-[var(--radius-card)] px-3 py-2 text-sm whitespace-pre-wrap",
                    mine
                      ? "bg-accent text-accent-contrast"
                      : "bg-elevated text-text-primary",
                  )}
                >
                  {line.body}
                </p>
              </li>
            );
          })}
        </ol>
      )}

      <form
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
        className="flex flex-col gap-2"
      >
        <textarea
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          maxLength={STORE_MESSAGE_MAX}
          rows={3}
          placeholder={placeholder}
          aria-label={placeholder}
          className="w-full rounded-[var(--radius-control)] border border-border bg-surface p-3 text-sm text-text-primary"
        />
        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
        <div className="flex items-center justify-between gap-3">
          <span className="text-xs text-text-muted">{footnote ?? ""}</span>
          <button
            type="submit"
            disabled={pending || !draft.trim()}
            className={buttonStyles("primary", "sm")}
          >
            {SEND}
          </button>
        </div>
      </form>
    </div>
  );
}
