import Link from "next/link";
import { BadgeCheck, Heart } from "lucide-react";

import { Card } from "@/components/ui/card";
import { PlayerAvatar } from "@/components/players/player-avatar";
import type { QueueRow, SupportConversation } from "@/lib/support/support";
import { RESOLVED } from "@/lib/support/support-copy";

/**
 * A player's own conversations with cardflare, at the top of their
 * Messages: "CardFlare Support", "CardFlare Team", with the verified mark.
 */
export function MySupportRows({ rows }: { rows: SupportConversation[] }) {
  if (rows.length === 0) return null;
  return (
    <Card className="flex flex-col divide-y divide-border p-0">
      {rows.map((row) => (
        <Link
          key={row.threadId}
          href={`/support/${row.queue}`}
          className="flex items-center gap-3 p-3 hover:bg-elevated"
        >
          <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-accent/15 text-accent">
            {/* cardflare's face: a green heart (2026-12-01). */}
            <Heart className="size-5 fill-current" aria-hidden="true" />
          </span>
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="flex items-center gap-1 font-semibold text-text-primary">
              {row.name}
              <BadgeCheck className="size-4 text-accent" aria-label="Verified" />
            </span>
            <span className="truncate text-sm text-text-secondary">
              {row.lastBody ?? ""}
            </span>
          </span>
          {row.unread > 0 && (
            <span className="rounded-full bg-accent px-2 text-xs font-bold text-accent-contrast tabular-nums">
              {row.unread}
            </span>
          )}
        </Link>
      ))}
    </Card>
  );
}

/** A staff queue: who wrote in, the last line, unread, newest first. */
export function QueueRows({ rows, empty }: { rows: QueueRow[]; empty: string }) {
  if (rows.length === 0) {
    return <p className="py-6 text-center text-sm text-text-secondary">{empty}</p>;
  }
  return (
    <Card className="flex flex-col divide-y divide-border p-0">
      {rows.map((row) => (
        <Link
          key={row.threadId}
          href={`/support/t/${row.threadId}`}
          className="flex items-center gap-3 p-3 hover:bg-elevated"
        >
          <PlayerAvatar
            displayName={row.player.displayName}
            seed={row.player.playerId}
            avatarUrl={row.player.avatarUrl}
            size="sm"
          />
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="flex items-center gap-2 font-semibold text-text-primary">
              <span className="truncate">{row.player.displayName}</span>
              {row.status === "resolved" && (
                <span className="text-xs font-medium text-text-muted">{RESOLVED}</span>
              )}
            </span>
            <span className="truncate text-sm text-text-secondary">
              {row.lastBody ?? ""}
            </span>
          </span>
          {row.unread > 0 && (
            <span className="rounded-full bg-accent px-2 text-xs font-bold text-accent-contrast tabular-nums">
              {row.unread}
            </span>
          )}
        </Link>
      ))}
    </Card>
  );
}
