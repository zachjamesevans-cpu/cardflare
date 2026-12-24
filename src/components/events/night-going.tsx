"use client";

import Link from "next/link";
import { Check, ChevronRight, Users } from "lucide-react";
import { useState, useTransition } from "react";

import { buttonStyles } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { goingAction } from "@/lib/events/going-actions";

/**
 * Going to a night, the one control everywhere on the website
 * (2026-12-01): a store's post and its page's Events alike. The founder:
 * "clicking it again should uncheck it and remove u from the trade
 * binder list", and Going "should just add u to the list of ppl" - no
 * room, no Flares; those wait for the walk-in. The count beside it opens
 * Who's going. The app's store-post-card.tsx does the same.
 */
export function NightGoing({
  eventId,
  code,
  youGoing,
  goingCount,
  compact = false,
  signInHref = null,
}: {
  eventId: string;
  code: string;
  youGoing: boolean;
  goingCount: number;
  /** A store's event list (the minimal pass, 2026-12-24): "12 going ›"
      first, a smaller button at the row's end. Same words, same taps.
      The app's NightGoing compact. */
  compact?: boolean;
  /** Signed out: the button is the door to signing in, coming back here. */
  signInHref?: string | null;
}) {
  const [going, setGoing] = useState(youGoing);
  const [count, setCount] = useState(goingCount);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const toggle = () => {
    if (pending) return;
    const next = !going;
    const before = { going, count };
    setGoing(next);
    setCount(Math.max(0, count + (next ? 1 : -1)));
    setError(null);
    startTransition(async () => {
      try {
        const result = await goingAction(eventId, next);
        if (result.ok) {
          setGoing(result.youGoing);
          setCount(result.goingCount);
        } else {
          setGoing(before.going);
          setCount(before.count);
          setError(result.message);
        }
      } catch {
        setGoing(before.going);
        setCount(before.count);
        setError("Could not reach cardflare. Try again in a moment.");
      }
    });
  };

  if (compact) {
    const small = cn(
      "flex min-h-8 cursor-pointer items-center gap-1.5 rounded-[var(--radius-control)] border px-3 text-sm font-semibold transition-colors focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none disabled:opacity-70",
      going
        ? "border-border bg-surface text-text-primary hover:bg-elevated"
        : "border-accent bg-accent text-accent-contrast hover:bg-accent-hover",
    );
    return (
      <>
        {/* Tap for Who's going: everyone, and the binder they're bringing. */}
        {code ? (
          <Link
            href={`/e/${code}/going`}
            className="flex items-center gap-1 rounded-[var(--radius-control)] text-[13px] text-text-secondary tabular-nums hover:text-text-primary focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
          >
            {`${count} going`}
            <ChevronRight className="size-3 text-text-muted" aria-hidden="true" />
          </Link>
        ) : (
          <span className="text-[13px] text-text-secondary tabular-nums">{`${count} going`}</span>
        )}
        <span className="flex-1" />
        {signInHref ? (
          <Link href={signInHref} className={small}>
            I&rsquo;ll be there
          </Link>
        ) : (
          <button
            type="button"
            onClick={toggle}
            disabled={pending}
            aria-pressed={going}
            className={small}
          >
            {going ? <Check className="size-[15px]" aria-hidden="true" /> : null}
            {going ? "Going" : "I'll be there"}
          </button>
        )}
        {error ? <p className="w-full text-xs text-danger">{error}</p> : null}
      </>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={toggle}
        disabled={pending}
        aria-pressed={going}
        className={cn(
          buttonStyles(going ? "secondary" : "primary", "sm"),
          "cursor-pointer gap-1.5",
        )}
      >
        {going ? <Check className="size-4" aria-hidden="true" /> : null}
        {going ? "Going" : "I'll be there"}
      </button>
      {/* Tap for Who's going: everyone, and the binder they're bringing. */}
      <Link
        href={`/e/${code}/going`}
        className="flex items-center gap-1.5 rounded-[var(--radius-control)] text-sm text-text-secondary tabular-nums underline-offset-4 hover:text-text-primary hover:underline focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
      >
        <Users className="size-4 text-text-muted" aria-hidden="true" />
        {`${count} going`}
      </Link>
      {error ? <p className="w-full text-xs text-danger">{error}</p> : null}
    </>
  );
}
