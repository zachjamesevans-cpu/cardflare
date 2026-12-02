/**
 * Whether Hunts are shown (2026-12-02): off.
 *
 * The founder: "remove hunts for now. we can bring it back in the
 * future". So Hunts are hidden, not deleted: every player-facing hunts
 * surface asks this first (the profile tab, the buttons that start or
 * open a hunt, the hunt pages, "started a hunt" in the Feed, the
 * nudges), while the tables, the server code and the matching that
 * reads hunt data keep running. Turning this back on brings it all back.
 *
 * Twinned at mobile/src/hunts-enabled.ts; tests hold the two equal.
 */
export const HUNTS_ENABLED = false;
