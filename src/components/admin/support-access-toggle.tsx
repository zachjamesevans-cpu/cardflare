"use client";

import { useOptimistic, useState, useTransition } from "react";
import { LifeBuoy } from "lucide-react";

import { supportAccessAction } from "@/lib/support/support-actions";
import { SUPPORT_ACCESS, SUPPORT_ACCESS_HINT } from "@/lib/support/support-copy";

/**
 * "Support access" on a player's admin page (2026-11-29): the founder,
 * "i should be able to give access to support in the admin panel on the
 * website, it'll be a checkbox on their profile once I search it up."
 */
export function SupportAccessToggle({
  playerId,
  current,
}: {
  playerId: string;
  current: boolean;
}) {
  const [pending, start] = useTransition();
  const [on, setOn] = useOptimistic(current);
  const [error, setError] = useState<string | null>(null);

  return (
    <div className="flex flex-col gap-2">
      <label className="flex cursor-pointer items-start gap-3 rounded-[var(--radius-control)] border border-border bg-elevated p-3">
        <LifeBuoy className="mt-0.5 size-5 shrink-0 text-accent" aria-hidden="true" />
        <span className="flex flex-1 flex-col gap-0.5">
          <span className="text-sm font-semibold text-text-primary">
            {SUPPORT_ACCESS}
          </span>
          <span className="text-xs text-text-secondary">{SUPPORT_ACCESS_HINT}</span>
        </span>
        <input
          type="checkbox"
          checked={on}
          disabled={pending}
          onChange={(event) => {
            const next = event.target.checked;
            setError(null);
            start(async () => {
              setOn(next);
              const result = await supportAccessAction(playerId, next);
              if (!result.ok) setError("Could not save that.");
            });
          }}
          className="mt-0.5 size-5 shrink-0 cursor-pointer accent-accent"
        />
      </label>
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
