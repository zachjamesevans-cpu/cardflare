/**
 * app.json, unchanged, except in the demo and for the crash-report key.
 *
 * EXPO_PUBLIC_SENTRY_DSN is where crash reports go (src/crash-reports.ts).
 * It is set on the Expo dashboard, not here (BUILDING.md, "Crash
 * reports"), and is copied into `extra.sentryDsn` when a build or an
 * update is made. Without it the app reports nothing, as before.
 *
 * `npm run demo` (mobile/package.json) starts the app with the root's
 * .env.demo loaded, which sets CARDFLARE_DEMO=1. Only then is the app
 * pointed at the demo world instead of cardflare.gg: the website running
 * on this Mac, and the demo Supabase project. See supabase/demo/README.md.
 * Every other build (Expo Go, `expo run:ios`, EAS, TestFlight) reads
 * app.json exactly as it is, plus that key.
 */
module.exports = ({ config }) => {
  if (process.env.CARDFLARE_DEMO !== "1") {
    const sentryDsn = process.env.EXPO_PUBLIC_SENTRY_DSN;
    return sentryDsn ? { ...config, extra: { ...config.extra, sentryDsn } } : config;
  }
  const apiBase = process.env.DEMO_API_BASE || "http://localhost:3000";
  return {
    ...config,
    extra: {
      ...config.extra,
      apiBase,
      supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL,
      supabaseAnonKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    },
    ios: {
      ...config.ios,
      infoPlist: {
        ...config.ios?.infoPlist,
        /* The demo's website is plain http on this Mac. */
        NSAppTransportSecurity: {
          NSAllowsLocalNetworking: true,
          NSExceptionDomains: {
            localhost: { NSExceptionAllowsInsecureHTTPLoads: true },
          },
        },
      },
    },
  };
};
