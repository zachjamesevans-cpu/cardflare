"use client";

import { useEffect } from "react";
import * as Sentry from "@sentry/nextjs";
import Link from "next/link";

import { Logo } from "@/components/brand/logo";
import { Button, ButtonLink } from "@/components/ui/button";
import { SITE } from "@/lib/site";

/**
 * What a page that broke shows instead.
 *
 * There was no such file, so one failed read swapped the whole page for
 * the browser's own bare message with nothing to press. "Try again" asks
 * the server for the page again rather than redrawing what already failed.
 *
 * Reported the way the rest of the site is (instrumentation-client.ts):
 * with no DSN set, Sentry was never started and this call does nothing.
 */
export default function ErrorPage({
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
    <main
      id="main"
      className="flex min-h-dvh flex-col items-center justify-center gap-8 px-5 py-16 text-center"
    >
      <Link href="/" aria-label={`${SITE.name} home`}>
        <Logo size={40} priority />
      </Link>

      <div role="alert" className="flex max-w-md flex-col gap-3">
        <h1 className="text-2xl font-bold text-text-primary">That didn&rsquo;t load</h1>
        <p className="text-text-secondary">
          Something went wrong, or the connection dropped. Nothing you saved is lost.
        </p>
      </div>

      <div className="flex flex-wrap items-center justify-center gap-3">
        <Button type="button" onClick={() => retry()}>
          Try again
        </Button>
        <ButtonLink href="/" variant="secondary">
          Home
        </ButtonLink>
      </div>
    </main>
  );
}
