"use client";

import { useEffect, useRef, useState, useTransition } from "react";

import { Spinner } from "@/components/ui/spinner";
import { joinEventAction } from "@/lib/events/join-event-actions";
import { JOIN_PLAYER_IDLE, type JoinPlayerState } from "@/lib/players/name-rules";
import { DROPPED_LINE, safeAction } from "@/lib/safe-action";

/**
 * No join step for a signed-in player. The founder (2026-11-29): "if
 * you're at the store, you're already in the trade room automatically
 * - it's redundant to have a join thing." Opening a store's room that
 * is running now, or nothing yet (which this opens), sends the join the
 * old form did, once, and the action's redirect lands on the room. The
 * app does the same (autoJoin in mobile/src/screens/room.tsx).
 */
export function AutoJoin({ code }: { code: string }) {
  const [state, setState] = useState<JoinPlayerState>(JOIN_PLAYER_IDLE);
  const [pending, startTransition] = useTransition();
  const sent = useRef(false);

  const join = () => {
    const form = new FormData();
    form.set("code", code);
    startTransition(async () => {
      /* A redirect is how this succeeds, and safeAction lets it through. */
      setState(
        await safeAction(() => joinEventAction(JOIN_PLAYER_IDLE, form), {
          status: "error" as const,
          message: DROPPED_LINE,
          displayName: "",
        }),
      );
    });
  };

  useEffect(() => {
    if (sent.current) return;
    sent.current = true;
    const id = setTimeout(join, 0);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (state.status === "error" && !pending) {
    return (
      <div role="alert" className="flex flex-col items-start gap-3">
        <p className="text-sm text-danger">{state.message}</p>
        <button
          type="button"
          onClick={join}
          className="inline-flex min-h-10 cursor-pointer items-center rounded-full bg-accent px-4 text-sm font-bold text-accent-contrast"
        >
          Try again
        </button>
      </div>
    );
  }

  return (
    <p
      role="status"
      className="flex items-center gap-2 py-6 text-sm text-text-secondary"
    >
      <Spinner />
      Opening the room
    </p>
  );
}
