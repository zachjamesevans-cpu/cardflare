import Link from "next/link";
import { ChevronRight } from "lucide-react";

import type { BinderSummary } from "@/lib/binder/binder";
import type { ProfileFlare } from "@/lib/players/profile";
import { tradeBarCounts } from "@/lib/players/trade-bar-copy";

/**
 * THE TRADE BAR (2026-12-18), pinned at the foot of somebody's profile:
 * "Trade with Maya" and, when there is something, "3 you want · wants 2
 * of yours". The app's TradeBar (mobile/src/trade-bar.tsx), in the
 * same words.
 *
 * The counts come from what the profile already read: `have` is the
 * cards in their binders up for trade that are on the viewer's hunts
 * (each summary's onYourHunts, summed), `want` is their open want
 * Flares the viewer holds (a want with `match` set, heldByViewer). The
 * website has no compare screen, so the bar opens their first binder up
 * for trade, where cards are picked into an offer. With no binder up
 * for trade there is nothing to start, and no bar.
 *
 * The caller decides who sees it: somebody signed in, on somebody
 * else's profile, with no block either way.
 */
export function tradeBarFacts(
  binders: readonly BinderSummary[],
  flares: readonly ProfileFlare[],
): { have: number; want: number; binderId: string | null } {
  const trade = binders.filter((binder) => binder.forTrade);
  return {
    have: trade.reduce((sum, binder) => sum + Math.max(0, binder.onYourHunts), 0),
    want: flares.filter((flare) => flare.direction === "want" && flare.match !== null)
      .length,
    binderId: trade[0]?.id ?? null,
  };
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
  /** Their first binder up for trade; null draws no bar. */
  binderId: string | null;
  have: number;
  want: number;
}) {
  if (!binderId) return null;
  const first = name.trim().split(/\s+/)[0] || name;
  const line = tradeBarCounts(have, want);

  return (
    <Link
      href={`/p/${encodeURIComponent(playerId)}/binders/${encodeURIComponent(binderId)}`}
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
  );
}

/** The room the bar takes, so it never covers the page's last row. */
export function TradeBarSpacer() {
  return <div aria-hidden="true" className="h-[4.25rem]" />;
}
