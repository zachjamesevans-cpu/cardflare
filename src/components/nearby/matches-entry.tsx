import Link from "next/link";
import { ChevronRight } from "lucide-react";

import { PlayerAvatar } from "@/components/players/player-avatar";
import { cn } from "@/lib/cn";
import type { NearbyMatchesPage } from "@/lib/nearby/matches-rank";
import { MATCHES, WANTED_PATH, matchesEntryLine } from "@/lib/nearby/shared";

/**
 * The "Matches · 3 new" row at the top of Nearby (2026-12-26): up to
 * three faces, the words, and a chevron, into Nearby matches. The only
 * lime on the way in is the "N new" count. Not drawn when nobody near
 * matches you. The app's twin is the row on its Nearby tab.
 */
export function MatchesEntryRow({ summary }: { summary: NearbyMatchesPage | null }) {
  if (!summary || summary.total === 0) return null;
  const { newCount, total, faces } = summary;
  const line = matchesEntryLine(newCount, total);
  /* "Matches" in white, the rest (" · 3 new" in lime, or " · 12"). */
  const rest = line.slice(MATCHES.length);
  return (
    <Link
      href={WANTED_PATH}
      data-tour="nearby:wanted"
      aria-label={line}
      className="flex items-center gap-3 py-1 text-text-primary hover:opacity-80"
    >
      <span className="flex shrink-0 items-center" aria-hidden="true">
        {faces.map((face, index) => (
          <span
            key={face.playerId}
            className={cn("rounded-full ring-2 ring-surface", index > 0 && "-ml-2.5")}
          >
            <PlayerAvatar
              displayName={face.displayName}
              seed={face.playerId}
              avatarUrl={face.avatarUrl}
              frame={face.frame}
              size="sm"
            />
          </span>
        ))}
      </span>
      <span className="min-w-0 flex-1 truncate text-[15px]">
        <span className="font-semibold">{MATCHES}</span>
        <span
          className={newCount > 0 ? "font-semibold text-accent" : "text-text-secondary"}
        >
          {rest}
        </span>
      </span>
      <ChevronRight className="size-4 text-text-muted" aria-hidden="true" />
    </Link>
  );
}
