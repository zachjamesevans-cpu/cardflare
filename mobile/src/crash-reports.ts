import * as Sentry from "@sentry/react-native";
import Constants from "expo-constants";

/**
 * Crash and error reports from the app (2026-11-29): the founder, on
 * launching with no way to hear about a crash except a message. Sentry's
 * free Developer plan. Nothing is sent until `extra.sentryDsn` is set in
 * app.json, so a build without it stays silent. A DSN is a public key:
 * it can only send reports in, never read them.
 *
 * The website's half is src/instrumentation.ts.
 */
const dsn = (Constants.expoConfig?.extra as { sentryDsn?: string } | undefined)?.sentryDsn;

/* A development build reports nothing: a red box on a desk is not a crash. */
const DEV = typeof __DEV__ !== "undefined" && __DEV__;

export const crashReportsOn = Boolean(dsn) && !DEV;

export function startCrashReports(): void {
  if (!crashReportsOn) return;
  Sentry.init({
    dsn,
    /* Errors only: no performance tracing on the free plan's quota. */
    tracesSampleRate: 0,
    /* Never people's details. */
    sendDefaultPii: false,
  });
}

/** The root, wrapped so a render crash is reported, when reports are on. */
export function withCrashReports(component: React.ComponentType): React.ComponentType {
  return crashReportsOn
    ? (Sentry.wrap(component as React.ComponentType<Record<string, unknown>>) as React.ComponentType)
    : component;
}
