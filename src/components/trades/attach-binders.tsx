"use client";

import { Check } from "lucide-react";
import { useEffect, useState } from "react";

import { cn } from "@/lib/cn";
import { myBindersForOfferAction } from "@/lib/trades/trade-offer-actions";
import { ATTACH_HINT, ATTACH_TITLE } from "@/lib/trades/trade-offer-copy";

type Mine = { id: string; name: string; forTrade: boolean; count: number };

/**
 * Which of your binders go with an offer (2026-12-02): any of them, a PC
 * binder included; your binders up for trade ticked to start. The app's
 * SendOfferSheet asks the same.
 */
export function AttachBinders({
  value,
  onChange,
}: {
  value: string[] | null;
  onChange: (ids: string[]) => void;
}) {
  const [mine, setMine] = useState<Mine[] | null>(null);
  useEffect(() => {
    let live = true;
    myBindersForOfferAction()
      .then((binders) => {
        if (!live) return;
        setMine(binders);
        if (value === null)
          onChange(
            binders.filter((binder) => binder.forTrade).map((binder) => binder.id),
          );
      })
      .catch(() => {
        if (live) setMine([]);
      });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  if (!mine || mine.length === 0) return null;
  const on = new Set(value ?? []);
  return (
    <div className="flex w-full flex-col gap-2 text-left">
      <p className="text-sm font-semibold text-text-primary">{ATTACH_TITLE}</p>
      <p className="text-xs text-text-muted">{ATTACH_HINT}</p>
      <div className="flex flex-wrap gap-2">
        {mine.map((binder) => {
          const checked = on.has(binder.id);
          return (
            <button
              key={binder.id}
              type="button"
              role="checkbox"
              aria-checked={checked}
              onClick={() =>
                onChange(
                  checked
                    ? [...on].filter((id) => id !== binder.id)
                    : [...on, binder.id],
                )
              }
              className={cn(
                "inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-semibold transition-colors",
                checked
                  ? "border-accent bg-accent/15 text-text-primary"
                  : "border-border text-text-secondary hover:text-text-primary",
              )}
            >
              {checked && <Check className="size-3.5 text-accent" aria-hidden="true" />}
              {binder.name}
              <span className="text-xs font-normal text-text-muted">
                {binder.forTrade ? binder.count : `${binder.count} · private`}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
