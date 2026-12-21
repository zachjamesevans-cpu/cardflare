import * as Sentry from "@sentry/react-native";
import Constants from "expo-constants";

import { scrubCrumb, scrubReport } from "./crash-scrub";

/**
 * Crash and error reports from the app (2026-11-29): the founder, on
 * launching with no way to hear about a crash except a message. Sentry's
 * free Developer plan. Nothing is sent until the key is set, so a build
 * without it stays silent. A DSN is a public key: it can only send
 * reports in, never read them.
 *
 * It is set without touching code: EXPO_PUBLIC_SENTRY_DSN on the Expo
 * dashboard (mobile/BUILDING.md, "Crash reports"). app.config.js copies
 * it into the build's `extra.sentryDsn`, which is what is read here.
 *
 * What a report may carry is crash-scrub.ts: no addresses' questions
 * (where the phone is, what was searched), no console, no names.
 *
 * The website's half is src/instrumentation.ts.
 */
const dsn =
  (Constants.expoConfig?.extra as { sentryDsn?: string } | undefined)?.sentryDsn ||
  process.env.EXPO_PUBLIC_SENTRY_DSN;

/* A development build reports nothing: a red box on a desk is not a crash. */
const DEV = typeof __DEV__ !== "undefined" && __DEV__;

export const crashReportsOn = Boolean(dsn) && !DEV;

export function startCrashReports(): void {
  if (!crashReportsOn) return;
  const options: Sentry.ReactNativeOptions & { enableNetworkBreadcrumbs: boolean } = {
    dsn,
    /* Errors only: no performance tracing on the free plan's quota. */
    tracesSampleRate: 0,
    /* Never people's details. */
    sendDefaultPii: false,
    beforeBreadcrumb: (crumb) => scrubCrumb(crumb),
    beforeSend: (event) => scrubReport(event),
    /* A crash in native code is written up by the iOS half, which never
       runs the two above. This switch is its own (the options go across
       as they are): no trail of requests kept there at all. */
    enableNetworkBreadcrumbs: false,
  };
  Sentry.init(options);
}

/** The root, wrapped so a render crash is reported, when reports are on. */
export function withCrashReports(component: React.ComponentType): React.ComponentType {
  return crashReportsOn
    ? (Sentry.wrap(component as React.ComponentType<Record<string, unknown>>) as React.ComponentType)
    : component;
}
