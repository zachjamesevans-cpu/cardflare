/**
 * The profile's tabs, as data: which ones a profile has and which one a
 * `?tab=` value names.
 *
 * Kept apart from the strip (src/components/players/profile-tabs.tsx)
 * because the strip is a client component and the two profile pages
 * are Server Components that read the address before they render; a
 * server file may not call into a client module. No server-only
 * import here either, so the app could mirror it word for word.
 */

import { HUNTS_ENABLED } from "./hunts-enabled";

export type ProfileTab =
  "flares" | "hunts" | "binders" | "showcase" | "trades" | "embers";

/*
 * Showcase, Flares, Trades - the app's three (mobile/src/profile-tabs.tsx).
 * The founder (2026-12-02): "making 'showcase' the first tab, and flares
 * the second tab ... people being able to post the cards they're most
 * proud of will create a lot of flare to their profiles." Showcase is
 * where every profile opens now, yours and theirs. Trades is yours alone.
 *
 * Hunts are off for now ("remove hunts for now. we can bring it back in
 * the future"): the tab comes back after Flares when HUNTS_ENABLED does.
 * Binders are the row of covers above the strip, and the Embers shop is
 * behind its own icon; both keys stay so an old link lands somewhere.
 */
const OWN: ProfileTab[] = HUNTS_ENABLED
  ? ["showcase", "flares", "hunts", "trades"]
  : ["showcase", "flares", "trades"];
const THEIRS: ProfileTab[] = HUNTS_ENABLED
  ? ["showcase", "flares", "hunts"]
  : ["showcase", "flares"];

export const DEFAULT_PROFILE_TAB: ProfileTab = "showcase";

/** The tabs a profile draws: three for its owner, two for anyone else. */
export function profileTabsFor(yours: boolean): ProfileTab[] {
  return yours ? OWN : THEIRS;
}

/**
 * The tab a `?tab=` value names, when it names one this profile has.
 * Anything else is the default: a stale link is not an error.
 */
export function profileTabFrom(
  value: string | string[] | undefined,
  yours: boolean,
): ProfileTab {
  const key = Array.isArray(value) ? value[0] : value;
  const tabs = profileTabsFor(yours);
  return tabs.includes(key as ProfileTab) ? (key as ProfileTab) : DEFAULT_PROFILE_TAB;
}
