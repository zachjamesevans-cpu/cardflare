"use client";

import { useState } from "react";
import { useFormStatus } from "react-dom";
import { Loader2 } from "lucide-react";

import { Badge } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { TextInput } from "@/components/ui/controls";
import { useMounted } from "@/components/ui/local-date";
import {
  fromLocalInput,
  RELEASE_LABEL,
  releaseStateOf,
  toLocalInput,
} from "@/lib/admin/release-state";

/**
 * Where a cosmetic or a set stands with the shop, and when it opens
 * (2026-12-16). Shared by the catalogue tiles and the Sets panel so the
 * two read the same.
 *
 * Times are the founder's own: stored as a UTC instant, drawn and typed
 * in the browser's time zone. Nothing time-shaped is rendered on the
 * server, which formats in UTC and would be a different answer.
 */

/** "Sat, Dec 20, 6:00 PM PST", in the browser's time. */
function formatLocalMoment(iso: string): string {
  return new Intl.DateTimeFormat("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  }).format(new Date(iso));
}

export function ReleaseBadge({
  status,
  inShop,
  releaseAt,
  now,
}: {
  status: "live" | "draft";
  /** A cosmetic's in_shop switch; a set has none. */
  inShop?: boolean;
  releaseAt: string | null;
  /** The moment the page was drawn, so every tile agrees. */
  now: number;
}) {
  const mounted = useMounted();
  const state = releaseStateOf({ status, inShop, releaseAt }, now);
  const when = mounted && releaseAt ? formatLocalMoment(releaseAt) : null;

  return (
    <span className="flex flex-col items-start gap-0.5">
      <Badge tone={state === "live" ? "accent" : "neutral"}>
        {state === "scheduled" && when ? `Scheduled for ${when}` : RELEASE_LABEL[state]}
      </Badge>
      {/* A release time on a draft or an off-shop one still matters: it
          is when it opens once it is set live or put back in the shop. */}
      {state !== "scheduled" && state !== "live" && when && (
        <span className="text-xs text-text-muted">Opens {when} once on sale</span>
      )}
    </span>
  );
}

export function ReleaseForm({
  slug,
  name,
  releaseAt,
  action,
}: {
  slug: string;
  name: string;
  releaseAt: string | null;
  action: (formData: FormData) => void;
}) {
  const mounted = useMounted();
  /* Null until the founder types, so the saved moment shows first. */
  const [typed, setTyped] = useState<string | null>(null);
  const local = typed ?? (mounted ? toLocalInput(releaseAt) : "");

  return (
    <div className="flex flex-wrap items-end gap-1.5">
      <form action={action} className="flex flex-wrap items-end gap-1.5">
        <input type="hidden" name="slug" value={slug} />
        {/* The browser's local time, turned into UTC here so the server
            never has to guess a time zone. */}
        <input type="hidden" name="releaseAt" value={fromLocalInput(local)} />
        <label className="flex flex-col gap-1 text-xs text-text-muted">
          Release
          <TextInput
            type="datetime-local"
            value={local}
            onChange={(event) => setTyped(event.target.value)}
            aria-label={`Release time for ${name}`}
            className="w-52"
          />
        </label>
        <ReleaseSubmit label="Schedule" disabled={!mounted || !local} />
      </form>
      {releaseAt && (
        <form action={action} onSubmit={() => setTyped(null)}>
          <input type="hidden" name="slug" value={slug} />
          <input type="hidden" name="releaseAt" value="" />
          <ReleaseSubmit label="Clear" variant="ghost" />
        </form>
      )}
    </div>
  );
}

function ReleaseSubmit({
  label,
  disabled = false,
  variant = "secondary",
}: {
  label: string;
  disabled?: boolean;
  variant?: "secondary" | "ghost";
}) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" variant={variant} size="sm" disabled={pending || disabled}>
      {pending && <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />}
      {pending ? "Saving…" : label}
    </Button>
  );
}
