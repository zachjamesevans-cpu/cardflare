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
  storeModeOf,
  toLocalInput,
  type StoreMode,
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

const STORE_CHOICES: { mode: StoreMode; label: string }[] = [
  { mode: "hidden", label: "Hidden" },
  { mode: "now", label: "On sale now" },
  { mode: "scheduled", label: "On sale from" },
];

/**
 * Where a cosmetic or a set is in the store, set in one go (2026-12-16):
 * Hidden, On sale now, or On sale from a moment, plus a cosmetic's
 * Embers price. The founder: "see all cosmetics, and then schedule when
 * they go live in the app". Hidden never takes it off a profile that
 * owns it; the server decides how (storeWriteFor).
 */
export function StoreForm({
  slug,
  name,
  status,
  inShop,
  releaseAt,
  priceEmbers,
  now,
  action,
  note,
}: {
  slug: string;
  name: string;
  status: "live" | "draft";
  inShop?: boolean;
  releaseAt: string | null;
  /** A cosmetic's Embers price; a set's is not edited here. */
  priceEmbers?: number;
  now: number;
  action: (formData: FormData) => void;
  /** A line under the choices, e.g. what else opens with a set. */
  note?: string;
}) {
  const mounted = useMounted();
  const [mode, setMode] = useState<StoreMode>(() =>
    storeModeOf({ status, inShop, releaseAt }, now),
  );
  const [typed, setTyped] = useState<string | null>(null);
  const local = typed ?? (mounted ? toLocalInput(releaseAt) : "");
  const [price, setPrice] = useState(String(priceEmbers ?? 0));
  const unpriced = priceEmbers !== undefined && !(Number(price) > 0);
  const blocked =
    !mounted || (mode !== "hidden" && unpriced) || (mode === "scheduled" && !local);

  return (
    <form action={action} className="flex flex-col gap-2">
      <input type="hidden" name="slug" value={slug} />
      <input type="hidden" name="mode" value={mode} />
      <input
        type="hidden"
        name="releaseAt"
        value={mode === "scheduled" ? fromLocalInput(local) : ""}
      />
      <fieldset className="flex flex-wrap gap-1" aria-label={`Store for ${name}`}>
        {STORE_CHOICES.map((choice) => (
          <button
            key={choice.mode}
            type="button"
            aria-pressed={mode === choice.mode}
            onClick={() => setMode(choice.mode)}
            className={
              mode === choice.mode
                ? "cursor-pointer rounded-full border border-accent bg-accent/15 px-2.5 py-1 text-xs font-semibold text-text-primary"
                : "cursor-pointer rounded-full border border-border px-2.5 py-1 text-xs text-text-secondary hover:bg-surface"
            }
          >
            {choice.label}
          </button>
        ))}
      </fieldset>
      <div className="flex flex-wrap items-end gap-1.5">
        {priceEmbers !== undefined && (
          <label className="flex flex-col gap-1 text-xs text-text-muted">
            Embers
            <TextInput
              type="number"
              name="priceEmbers"
              min={0}
              max={100000}
              step={10}
              value={price}
              onChange={(event) => setPrice(event.target.value)}
              aria-label={`Embers price for ${name}`}
              className="w-24"
            />
          </label>
        )}
        {mode === "scheduled" && (
          <label className="flex flex-col gap-1 text-xs text-text-muted">
            From
            <TextInput
              type="datetime-local"
              value={local}
              onChange={(event) => setTyped(event.target.value)}
              aria-label={`When ${name} goes on sale`}
              className="w-52"
            />
          </label>
        )}
        <ReleaseSubmit label="Save" disabled={blocked} />
      </div>
      {mode !== "hidden" && unpriced ? (
        <span className="text-xs text-danger">
          Give it an Embers price first. At 0 Embers everybody would own it.
        </span>
      ) : mode === "hidden" ? (
        <span className="text-xs text-text-muted">
          Not in the store. Anyone who owns it still has it.
        </span>
      ) : note ? (
        <span className="text-xs text-text-muted">{note}</span>
      ) : null}
    </form>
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
