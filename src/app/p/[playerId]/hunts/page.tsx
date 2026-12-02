import { redirect } from "next/navigation";

import { HUNTS_ENABLED } from "@/lib/players/hunts-enabled";

export const dynamic = "force-dynamic";

/**
 * Somebody's hunts at their old address. The hunts are a tab on their
 * profile now, sliding in place under the strip, so a link from before
 * lands on the profile with that tab open.
 */
export default async function OldPlayerHuntsPage({
  params,
}: {
  params: Promise<{ playerId: string }>;
}) {
  const { playerId } = await params;
  /* With Hunts hidden (hunts-enabled.ts) there is no tab to open. */
  redirect(HUNTS_ENABLED ? `/p/${playerId}?tab=hunts` : `/p/${playerId}`);
}
