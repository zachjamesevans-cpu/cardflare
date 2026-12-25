import Link from "next/link";

import { StoreLogo } from "@/components/stores/store-logo";
import { VerifiedMark } from "@/components/stores/verified-mark";
import { Card } from "@/components/ui/card";
import type { StoreConversation } from "@/lib/stores/inbox";

/**
 * A player's conversations with stores, in their Messages under the
 * ones with cardflare (the store inbox, 2026-12-25): the store's logo
 * and name, the last line, and how many of the store's lines are
 * unread. Each opens the conversation on the store's page.
 */
export function MyStoreRows({ rows }: { rows: StoreConversation[] }) {
  if (rows.length === 0) return null;
  return (
    <Card className="flex flex-col divide-y divide-border p-0">
      {rows.map((row) => (
        <Link
          key={row.storeId}
          href={`/s/${row.storeId}/message`}
          className="flex items-center gap-3 p-3 hover:bg-elevated"
        >
          <StoreLogo logoUrl={row.logoUrl} />
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="flex items-center gap-1 font-semibold text-text-primary">
              <span className="truncate">{row.storeName}</span>
              {row.verified && <VerifiedMark className="size-4" />}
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
