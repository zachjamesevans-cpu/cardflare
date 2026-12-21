"use client";

import { useEffect } from "react";
import * as Sentry from "@sentry/nextjs";

import { SITE } from "@/lib/site";
import "./globals.css";

/**
 * The last resort: the root layout itself failed, so there is no layout,
 * no font and no logo image to lean on. It brings its own document and the
 * site's stylesheet, and the name in plain type rather than the drawn
 * wordmark, because the less this page needs the likelier it is to appear.
 *
 * A plain reload and not `retry`: what broke is the thing every page sits
 * in, and a fresh document is the only honest second attempt.
 */
export default function GlobalError({ error }: { error: Error & { digest?: string } }) {
  useEffect(() => {
    Sentry.captureException(error);
  }, [error]);

  return (
    <html lang="en" className="h-full antialiased">
      <body className="flex min-h-full flex-col bg-canvas text-text-primary">
        <title>{`Something went wrong | ${SITE.name}`}</title>
        <main
          id="main"
          className="flex min-h-dvh flex-col items-center justify-center gap-8 px-5 py-16 text-center"
        >
          <p className="text-2xl font-bold text-accent">{SITE.name}</p>

          <div role="alert" className="flex max-w-md flex-col gap-3">
            <h1 className="text-2xl font-bold">That didn&rsquo;t load</h1>
            <p className="text-text-secondary">
              Something went wrong, or the connection dropped. Nothing you saved is
              lost.
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex h-11 cursor-pointer items-center rounded-[var(--radius-control)] bg-accent px-5 text-sm font-semibold text-accent-contrast hover:bg-accent-hover"
            >
              Try again
            </button>
            {/* A whole page load, not a client navigation: there is no app
                left on this page to navigate with. */}
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
            <a
              href="/"
              className="inline-flex h-11 items-center rounded-[var(--radius-control)] border border-border bg-elevated px-5 text-sm font-semibold"
            >
              Home
            </a>
          </div>
        </main>
      </body>
    </html>
  );
}
