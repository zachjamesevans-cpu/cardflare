import * as Sentry from "@sentry/nextjs";

/**
 * Crash and error reports, in the browser (2026-11-29). Off until
 * NEXT_PUBLIC_SENTRY_DSN is set. See instrumentation.ts.
 */
const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN;

if (dsn) {
  Sentry.init({
    dsn,
    environment: process.env.NEXT_PUBLIC_VERCEL_ENV ?? process.env.NODE_ENV,
    tracesSampleRate: 0,
  });
}

export const onRouterTransitionStart = dsn
  ? Sentry.captureRouterTransitionStart
  : () => {};
