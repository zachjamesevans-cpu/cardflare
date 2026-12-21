import Link from "next/link";
import { ChevronRight } from "lucide-react";

import type { BinderSummary } from "@/lib/binder/binder";
import { tradeBarCounts } from "@/lib/players/trade-bar-copy";
import { firstNameOf } from "@/lib/trades/trade-compare-copy";
import { tradeMatchCounts } from "@/lib/trades/trade-match";

/**
 * THE TRADE BAR (2026-12-18), pinned at the foot of somebody's profile:
 * "Trade with Maya" and, when there is something, "3 you want · wants 2
 * of yours". The app's TradeBar (mobile/src/trade-bar.tsx), in the
 * same words.
 *
 * With a match it opens both sides (/p/<id>/trade), where the offer is
 * made; with none it opens their first binder up for trade, where cards
 * are picked into one. With neither there is nothing to start, and no
 * bar. The counts are the compare screen's own (tradeMatchCounts), each
 * card once, so the bar and the screen behind it always agree, and so do
 * the website and the app.
 *
 * The caller decides who sees it: somebody signed in, on somebody
 * else's profile, with no block either way.
 */
export function tradeBinderOf(binders: readonly BinderSummary[]): string | null {
  return binders.find((binder) => binder.forTrade)?.id ?? null;
}

/** The bar with its counts read. Streamed in, so the profile never waits. */
export async function TradeBarFor({
  viewerId,
  playerId,
  name,
  binderId,
}: {
  viewerId: string;
  playerId: string;
  name: string;
  binderId: string | null;
}) {
  const counts = await tradeMatchCounts(viewerId, playerId);
  return (
    <TradeBar
      playerId={playerId}
      name={name}
      binderId={binderId}
      have={counts?.have ?? 0}
      want={counts?.want ?? 0}
    />
  );
}

export function TradeBar({
  playerId,
  name,
  binderId,
  have,
  want,
}: {
  playerId: string;
  name: string;
  /** Their first binder up for trade; null draws no bar when nothing matches. */
  binderId: string | null;
  have: number;
  want: number;
}) {
  const matched = have + want > 0;
  if (!matched && !binderId) return null;
  const first = firstNameOf(name);
  const line = tradeBarCounts(have, want);
  const player = encodeURIComponent(playerId);

  return (
    <>
      <TradeBarSpacer />
      <Link
        href={
          matched || !binderId
            ? `/p/${player}/trade`
            : `/p/${player}/binders/${encodeURIComponent(binderId)}`
        }
        data-trade-bar=""
        aria-label={`Trade with ${first}${line ? `. ${line}` : ""}`}
        className="fixed inset-x-3 bottom-[5.25rem] z-40 mx-auto flex min-h-14 max-w-2xl items-center gap-2 rounded-[var(--radius-panel)] bg-accent px-4 text-accent-contrast shadow-[var(--shadow-panel)] transition-colors hover:bg-accent-hover focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-canvas focus-visible:outline-none"
      >
        <span className="shrink-0 text-base font-extrabold">{`Trade with ${first}`}</span>
        <span className="flex-1" />
        {line && (
          <span className="min-w-0 truncate text-[13px] font-semibold opacity-80">
            {line}
          </span>
        )}
        <ChevronRight className="size-4 shrink-0" aria-hidden="true" />
      </Link>
    </>
  );
}

/** The room the bar takes, so it never covers the page's last row. */
function TradeBarSpacer() {
  return <div aria-hidden="true" className="h-[4.25rem]" />;
}
