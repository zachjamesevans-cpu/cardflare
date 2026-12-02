import { redirect } from "next/navigation";

import { HUNTS_ENABLED } from "@/lib/players/hunts-enabled";

export const dynamic = "force-dynamic";

/**
 * The hunts' old address, from the round when they had a page of
 * their own behind a door in the profile's icon row. The hunts are a
 * tab on the profile now, sliding in place under the strip, so a link
 * from before lands on the profile with that tab open.
 */
export default function OldOwnHuntsPage() {
  /* With Hunts hidden (hunts-enabled.ts) there is no tab to open. */
  redirect(HUNTS_ENABLED ? "/profile?tab=hunts" : "/profile");
}
