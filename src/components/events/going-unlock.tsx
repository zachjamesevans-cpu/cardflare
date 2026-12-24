"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { buttonStyles } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { goingAction } from "@/lib/events/going-actions";

/**
 * "I'll be there" on a locked Who's going (2026-12-24): say it here and
 * the list opens on the spot, the app's whos-going.tsx too. The page is
 * read again, so the server decides what is now visible; nothing about
 * who is going is known to this button.
 */
export function GoingUnlock({ eventId }: { eventId: string }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  return (
    <div className="flex flex-col gap-2">
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            setError(null);
            try {
              const result = await goingAction(eventId, true);
              if (result.ok) router.refresh();
              else setError(result.message);
            } catch {
              setError("Could not save that. Try again.");
            }
          })
        }
        className={cn(buttonStyles("primary", "md"), "cursor-pointer self-start")}
      >
        {pending ? "Saving…" : "I'll be there"}
      </button>
      {error ? <p className="text-xs text-danger">{error}</p> : null}
    </div>
  );
}
