import { Store as StoreIcon } from "lucide-react";

import { cn } from "@/lib/cn";

/**
 * A store's logo in a small round frame, for a conversation and its
 * row in Messages; a shop glyph when the store has not uploaded one.
 */
export function StoreLogo({
  logoUrl,
  className,
}: {
  logoUrl: string | null;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-full border border-border bg-elevated",
        className,
      )}
    >
      {logoUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={logoUrl}
          alt=""
          loading="lazy"
          decoding="async"
          className="size-full object-cover"
        />
      ) : (
        <StoreIcon className="size-1/2 text-text-muted" aria-hidden="true" />
      )}
    </span>
  );
}
