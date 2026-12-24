"use client";

import { Home } from "lucide-react";
import { useState, useTransition } from "react";

import { cn } from "@/lib/cn";
import { homeStoreAction } from "@/lib/players/home-store-actions";
import { HOME_STORE, MAKE_HOME_STORE } from "@/lib/stores/store-page-copy";

/**
 * "Your home store" or "Make this my home store" (2026-12-24): one shop
 * you call home, apart from following; only you see it. The app's
 * HomeStoreToggle in mobile/src/store-parts.tsx says the same.
 */
export function HomeStoreToggle({
  storeId,
  initial,
}: {
  storeId: string;
  initial: boolean;
}) {
  const [home, setHome] = useState(initial);
  const [pending, startTransition] = useTransition();
  return (
    <button
      type="button"
      role="switch"
      aria-checked={home}
      disabled={pending}
      onClick={() => {
        const next = !home;
        setHome(next);
        startTransition(async () => {
          try {
            const answer = await homeStoreAction(storeId, next);
            setHome(answer.home);
          } catch {
            setHome(!next);
          }
        });
      }}
      className={cn(
        "flex min-h-8 cursor-pointer items-center gap-2 self-start rounded-[var(--radius-control)] text-sm font-semibold focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none",
        home ? "text-accent" : "text-text-secondary hover:text-text-primary",
      )}
    >
      <Home className={cn("size-4", home && "fill-current")} aria-hidden="true" />
      {home ? HOME_STORE : MAKE_HOME_STORE}
    </button>
  );
}
