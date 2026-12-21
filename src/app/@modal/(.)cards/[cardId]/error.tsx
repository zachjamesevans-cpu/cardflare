"use client";

import { useEffect } from "react";
import * as Sentry from "@sentry/nextjs";

import { Button } from "@/components/ui/button";

/**
 * A card that did not load, said where the card would have been. The page
 * underneath is fine, so it is left alone rather than swapped for the
 * site's whole error page (src/app/error.tsx).
 */
export default function CardError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  useEffect(() => {
    Sentry.captureException(error);
  }, [error]);

  return (
    <div role="alert" className="flex flex-col items-center gap-4 pt-24 text-center">
      <p className="text-text-secondary">Couldn&rsquo;t load that card. Try again.</p>
      <Button type="button" onClick={() => retry()}>
        Try again
      </Button>
    </div>
  );
}
