"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { ArrowRight, BadgeCheck, Loader2, Plus, Search } from "lucide-react";

import { CONTROL_CLASS } from "@/components/ui/field";
import { cn } from "@/lib/cn";
import { storeHandleLabel, storePath } from "@/lib/stores/store-handle";
import { searchShopsAction } from "@/lib/stores/store-start-actions";
import {
  ALREADY_CLAIMED,
  CLAIM_THIS_SHOP,
  FIND_YOUR_SHOP,
  NOT_LISTED,
  SEARCH_PLACEHOLDER,
  STORE_START_PATH,
} from "@/lib/stores/store-start-copy";
import type { ShopResult } from "@/lib/stores/store-start-schema";

/**
 * Step 1 of /stores/start: one box, the shop's name or town. Results
 * as you type (a pause, then one search), each a row: name, @handle,
 * city. An unclaimed shop is "This is my shop"; a claimed one says it
 * is already on cardflare and links to its page. "Not listed?" is
 * always under the list, so nobody is stuck if search misses them.
 */
export function ShopSearch() {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<ShopResult[] | null>(null);
  const [pending, startTransition] = useTransition();
  const latest = useRef("");

  const trimmed = query.trim();
  const searchable = trimmed.replace(/^@+/, "").length >= 2;

  useEffect(() => {
    latest.current = trimmed;
    if (!searchable) return;
    const timer = window.setTimeout(() => {
      startTransition(async () => {
        const found = await searchShopsAction(trimmed);
        /* A slower answer to an older query must not replace a newer one. */
        if (latest.current === trimmed) setResults(found);
      });
    }, 250);
    return () => window.clearTimeout(timer);
  }, [trimmed, searchable]);

  /* Too short to search: no list, whatever the last search said. */
  const shown = searchable ? results : null;

  return (
    <section aria-labelledby="find-shop" className="flex flex-col gap-4">
      <h2 id="find-shop" className="text-sm font-semibold text-text-secondary">
        {FIND_YOUR_SHOP}
      </h2>

      <div className="relative">
        <Search
          className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-text-muted"
          aria-hidden="true"
        />
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={SEARCH_PLACEHOLDER}
          aria-label={FIND_YOUR_SHOP}
          autoComplete="off"
          autoFocus
          maxLength={80}
          className={cn(CONTROL_CLASS, "h-14 rounded-full pr-12 pl-12 text-lg")}
        />
        {pending && (
          <Loader2
            className="absolute top-1/2 right-4 size-5 -translate-y-1/2 animate-spin text-text-muted"
            aria-hidden="true"
          />
        )}
      </div>

      <div aria-live="polite" className="flex flex-col">
        {shown && shown.length === 0 && !pending && (
          <p className="px-1 py-2 text-sm text-text-muted">
            No shop by that name yet. Add it below; it takes a minute.
          </p>
        )}
        {shown && shown.length > 0 && (
          <ul className="flex flex-col divide-y divide-border overflow-hidden rounded-[var(--radius-card)] border border-border bg-surface">
            {shown.map((shop) => (
              <ShopRow key={shop.storeId} shop={shop} />
            ))}
          </ul>
        )}
      </div>

      <Link
        href={`${STORE_START_PATH}?add=1`}
        className="flex items-center gap-3 rounded-[var(--radius-card)] border border-dashed border-border-strong px-4 py-4 text-sm font-semibold text-text-primary transition-colors hover:border-accent hover:text-accent"
      >
        <Plus className="size-5 shrink-0 text-accent" aria-hidden="true" />
        {NOT_LISTED}
      </Link>
    </section>
  );
}

function ShopRow({ shop }: { shop: ShopResult }) {
  const handle = storeHandleLabel(shop.handle);
  const place = [shop.city, shop.region].filter(Boolean).join(", ");

  return (
    <li className="flex items-center gap-3 px-4 py-3.5">
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <p className="truncate font-semibold text-text-primary">{shop.name}</p>
        <p className="truncate text-xs text-text-muted">
          {[handle, place].filter(Boolean).join(" · ")}
        </p>
      </div>
      {shop.claimed ? (
        <Link
          href={storePath(shop)}
          className="flex shrink-0 items-center gap-1 text-xs font-medium text-text-muted hover:text-text-secondary"
        >
          <BadgeCheck className="size-3.5" aria-hidden="true" />
          {ALREADY_CLAIMED}
        </Link>
      ) : (
        <Link
          href={`${STORE_START_PATH}?claim=${shop.storeId}`}
          className="flex shrink-0 items-center gap-1 rounded-full bg-accent px-3.5 py-2 text-xs font-semibold text-accent-contrast transition-colors hover:bg-accent-hover"
        >
          {CLAIM_THIS_SHOP}
          <ArrowRight className="size-3.5" aria-hidden="true" />
        </Link>
      )}
    </li>
  );
}
