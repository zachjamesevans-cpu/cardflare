"use client";

import { useState, useTransition } from "react";

import { BinderLines } from "@/components/local/thread-trade-block";
import { DROPPED_LINE, safeAction } from "@/lib/safe-action";
import { answerRoomTradeBindersAction } from "@/lib/trades/actions";
import type { TradeBinderAction, TradeBinderState } from "@/lib/trades/trade-binders";

/**
 * What a room's trade did to your binders, under its row in Traded
 * tonight: the chat's own lines, Undo and "Add to" both. The action
 * renders the room again, which is what takes an answered line away.
 */
export function RoomTradeBinders({
  code,
  tradeId,
  state,
}: {
  code: string;
  tradeId: string;
  state: TradeBinderState;
}) {
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const answer = (choice: TradeBinderAction) =>
    start(async () => {
      setError(null);
      const result = await safeAction(
        () => answerRoomTradeBindersAction(code, tradeId, choice),
        { ok: false },
      );
      if (!result.ok) setError(DROPPED_LINE);
    });

  return (
    <div className="mt-1 flex flex-col gap-2">
      <BinderLines state={state} pending={pending} onAnswer={answer} />
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
