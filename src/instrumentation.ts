import * as Sentry from "@sentry/nextjs";

import { CRASH_PRIVACY } from "@/lib/crash-privacy";

/**
 * Crash and error reports, server side (2026-11-29). Sentry's free
 * Developer plan; nothing is sent until SENTRY_DSN (or the public one)
 * is set, so a machine without it, the tests and previews stay silent.
 * The client half is instrumentation-client.ts; the app's is App.tsx.
 */
const dsn = process.env.SENTRY_DSN ?? process.env.NEXT_PUBLIC_SENTRY_DSN;

export function register() {
  if (!dsn) return;
  Sentry.init({
    dsn,
    dataCollection: CRASH_PRIVACY,
    environment: process.env.VERCEL_ENV ?? process.env.NODE_ENV,
    /* Errors only: no performance tracing on the free plan's quota. */
    tracesSampleRate: 0,
  });
}

/* Errors thrown while rendering a page or running a route. */
export const onRequestError = dsn ? Sentry.captureRequestError : () => {};
