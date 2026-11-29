"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { Card } from "@/components/ui/card";
import { Spinner } from "@/components/ui/spinner";
import { redeemHandshakeAction } from "@/lib/trades/handshake-actions";
import type { TradeConfirmed } from "@/lib/trades/thread-trades";

import { EmberBurst, tradeBurst } from "./ember-burst";

/**
 * Confirms the trade a scanned handshake code names, once, as the page
 * opens; then the burst, then a plain card saying it is done.
 */
export function RedeemHandshake({ token }: { token: string | null }) {
  const [state, setState] = useState<
    | { kind: "working" }
    | { kind: "done"; trade: TradeConfirmed; celebrating: boolean }
    | { kind: "failed"; message: string }
  >(
    token
      ? { kind: "working" }
      : { kind: "failed", message: "That isn't a cardflare trade code." },
  );
  const sent = useRef(false);

  useEffect(() => {
    if (!token || sent.current) return;
    sent.current = true;
    redeemHandshakeAction(token)
      .then((result) =>
        setState(
          result.ok
            ? { kind: "done", trade: result.trade, celebrating: true }
            : { kind: "failed", message: result.message },
        ),
      )
      .catch(() =>
        setState({
          kind: "failed",
          message: "Could not reach cardflare. Scan it again.",
        }),
      );
  }, [token]);

  if (state.kind === "working") {
    return (
      <Card className="flex items-center gap-3">
        <Spinner />
        <p className="text-sm text-text-secondary">Confirming your trade…</p>
      </Card>
    );
  }

  if (state.kind === "failed") {
    return (
      <Card className="flex flex-col gap-3">
        <p className="font-semibold text-text-primary">{state.message}</p>
        <Link
          href="/inbox"
          className="text-sm font-semibold text-accent hover:underline"
        >
          Go to your messages
        </Link>
      </Card>
    );
  }

  return (
    <>
      {state.celebrating && (
        <EmberBurst
          burst={tradeBurst(state.trade)}
          onDone={() => setState({ ...state, celebrating: false })}
        />
      )}
      <Card className="flex flex-col gap-2">
        <p className="font-semibold text-text-primary">
          Trade confirmed{state.trade.inPerson ? ", in person" : ""}.
        </p>
        <p className="text-sm text-text-secondary">
          {tradeBurst(state.trade).detail}
          {state.trade.earned > 0
            ? ` · +${state.trade.earned} ${state.trade.earned === 1 ? "Ember" : "Embers"}`
            : ""}
        </p>
        <Link
          href="/inbox"
          className="text-sm font-semibold text-accent hover:underline"
        >
          Go to your messages
        </Link>
      </Card>
    </>
  );
}
