import Link from "next/link";
import { Bell, ScanLine, Store } from "lucide-react";

import { PlayerAvatar } from "@/components/players/player-avatar";
import { cn } from "@/lib/cn";
import { WANTED_PATH } from "@/lib/nearby/shared";
import type { InboxItem } from "@/lib/notifications/inbox";
import {
  ago,
  collapseRuns,
  digestTitle,
  kindIcon,
  splitTitle,
} from "@/lib/notifications/inbox-row";

/**
 * The inbox's rows, the way Instagram lays its notifications out.
 *
 * The founder, with the two side by side: "make it closer to Instagram
 * where the profile avatar is shown." So each row leads with the
 * person who did it — their picture, worn ring and all, opening their
 * profile — then the sentence with their name in bold and the time
 * inline after it, then the detail line. A row with nobody behind it
 * (a board opening) leads with the kind's icon in the same slot, so
 * the column of faces stays a column: the store for a board, the
 * scanner for scanned pages ready to check ("pages-ready"), the bell
 * for anything else.
 *
 * Two links side by side rather than one nested in another: the face
 * opens the person, the words open where it happened. The app draws
 * the same row in `mobile/src/screens/inbox.tsx`.
 *
 * The daily nearby digest is the one row drawn differently
 * (2026-12-26): up to three faces overlapped the way the Nearby
 * "Matches · 3 new" row draws them, "3 new matches nearby", and the
 * lead's short line under it. The whole row is one link, to Nearby
 * matches; the push keeps its own sentence.
 */
export function InboxList({ items }: { items: InboxItem[] }) {
  return (
    <ul className="flex flex-col">
      {collapseRuns(items).map(({ item, count, anyUnread }) => {
        const unread = anyUnread;
        if (item.kind === "nearby-digest" && item.digest) {
          return (
            <DigestRow key={item.id} item={item} digest={item.digest} unread={unread} />
          );
        }
        const { lead, rest } = splitTitle(item.title, item.actor?.displayName);

        const words = (
          <>
            <p className="text-sm leading-snug">
              {lead && <span className="font-semibold text-text-primary">{lead}</span>}
              <span
                className={cn(
                  lead ? "font-normal" : "font-semibold",
                  unread ? "text-text-primary" : "text-text-secondary",
                )}
              >
                {rest}
              </span>
              {count > 1 && (
                <span className="font-semibold text-text-primary"> ×{count}</span>
              )}
              <span className="text-text-muted"> {ago(item.createdAt)}</span>
            </p>
            {item.body && (
              <p className="line-clamp-2 text-sm text-text-secondary">{item.body}</p>
            )}
          </>
        );

        return (
          <li
            key={item.id}
            /* Unread is the accent dot at the right, no tinted block. */
            className="flex items-center gap-3 py-2.5"
          >
            {item.actor ? (
              <Link
                href={`/p/${item.actor.playerId}`}
                aria-label={`Open ${item.actor.displayName}'s profile`}
                className="shrink-0"
              >
                <PlayerAvatar
                  displayName={item.actor.displayName}
                  seed={item.actor.playerId}
                  avatarUrl={item.actor.avatarUrl}
                  frame={item.actor.frame}
                  ring={item.actor.ring}
                  aura={item.actor.aura}
                  ringArt={item.actor.ringArt}
                  auraArt={item.actor.auraArt}
                  size="md"
                />
              </Link>
            ) : (
              <span
                aria-hidden="true"
                className="flex size-10 shrink-0 items-center justify-center rounded-full border border-border bg-elevated text-text-muted"
              >
                {item.kind === "pages-ready" ? (
                  <ScanLine className="size-4" />
                ) : kindIcon(item.kind) === "store" ? (
                  <Store className="size-4" />
                ) : (
                  <Bell className="size-4" />
                )}
              </span>
            )}

            {/* Most of these happened somewhere; the words are the way
                back to it. */}
            {item.url ? (
              <Link
                href={item.url}
                className="flex min-w-0 flex-1 flex-col gap-0.5 transition-colors hover:text-text-primary"
              >
                {words}
              </Link>
            ) : (
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">{words}</div>
            )}

            {unread && (
              <span
                aria-label="Unread"
                className="size-2 shrink-0 rounded-full bg-accent"
              />
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** The daily nearby digest's row: faces, the count, the lead's line. */
function DigestRow({
  item,
  digest,
  unread,
}: {
  item: InboxItem;
  digest: NonNullable<InboxItem["digest"]>;
  unread: boolean;
}) {
  const title = digestTitle(digest.count);
  return (
    <li className="py-2.5">
      <Link
        href={item.url ?? WANTED_PATH}
        className="flex items-center gap-3 transition-colors hover:text-text-primary"
      >
        <span className="flex min-w-10 shrink-0 items-center" aria-hidden="true">
          {digest.faces.length > 0 ? (
            digest.faces.map((face, index) => (
              <span
                key={face.playerId}
                className={cn(
                  "rounded-full ring-2 ring-surface",
                  index > 0 && "-ml-2.5",
                )}
              >
                <PlayerAvatar
                  displayName={face.displayName}
                  seed={face.playerId}
                  avatarUrl={face.avatarUrl}
                  frame={face.frame}
                  size="sm"
                />
              </span>
            ))
          ) : (
            <span className="flex size-10 items-center justify-center rounded-full border border-border bg-elevated text-text-muted">
              <Bell className="size-4" />
            </span>
          )}
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span
            className={cn(
              "text-sm leading-snug font-semibold",
              unread ? "text-text-primary" : "text-text-secondary",
            )}
          >
            {title}
            <span className="font-normal text-text-muted"> {ago(item.createdAt)}</span>
          </span>
          <span className="line-clamp-2 text-sm text-text-muted">{digest.line}</span>
        </span>
        {unread && (
          <span
            aria-label="Unread"
            className="size-2 shrink-0 rounded-full bg-accent"
          />
        )}
      </Link>
    </li>
  );
}
