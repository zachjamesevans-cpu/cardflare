/**
 * Which cardflare.gg links an iPhone opens in the app instead of Safari.
 *
 * Apple reads this file (through its own CDN) when the app is installed
 * and the app's `associatedDomains` names applinks:cardflare.gg. Only the
 * share link for a binder, /b/<id>, a trade's handshake code,
 * /t/<token>, and an invite link, /i/<handle>, are claimed: everything else stays a
 * web page, so nothing that works in a browser today changes underfoot.
 * Both shapes are written, the current `components` and the older
 * `paths`, because iOS before 13 reads only the second.
 *
 * The team and bundle ids are public facts about the app (they are in
 * every build), not secrets.
 */
const APP_ID = "J2N92N3SMA.gg.cardflare.app";

export const dynamic = "force-static";

export function GET(): Response {
  return Response.json({
    applinks: {
      apps: [],
      details: [
        {
          appID: APP_ID,
          appIDs: [APP_ID],
          paths: ["/b/*", "/t/*", "NOT /i/*/join", "/i/*"],
          components: [
            { "/": "/b/*", comment: "A shared binder" },
            /* An invite link, cardflare.gg/i/<handle>: the app shows who
               invited you (src/app/i/[handle]/page.tsx where it is not
               installed). Its web sign-up door, /i/<handle>/join, stays
               on the website, so it is excluded first. */
            { "/": "/i/*/join", exclude: true, comment: "Web sign-up from an invite" },
            { "/": "/i/*", comment: "An invite link" },
            /* A trade's handshake code read by a phone's own camera: the
               app confirms it where it is installed, the website where
               it is not (src/app/t/[token]/page.tsx). */
            { "/": "/t/*", comment: "A trade handshake code" },
          ],
        },
      ],
    },
  });
}
