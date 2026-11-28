import "server-only";

import { SCRYDEX_BASE_URL } from "@/lib/cards/providers/scrydex/adapter";

import { shapeUsage, type ScrydexUsage } from "./scrydex-usage-shape";

/**
 * This period's Scrydex credits, for /admin. Scrydex refreshes the
 * figure every twenty to thirty minutes, so it is kept ten. Null when
 * the keys are missing or Scrydex did not answer: the console says so.
 */
export async function scrydexUsage(): Promise<ScrydexUsage | null> {
  const key = process.env.SCRYDEX_API_KEY?.trim();
  const team = process.env.SCRYDEX_TEAM_ID?.trim();
  if (!key || !team) return null;
  try {
    const response = await fetch(`${SCRYDEX_BASE_URL}/account/v1/usage`, {
      headers: { "x-api-key": key, "x-team-id": team, accept: "application/json" },
      next: { revalidate: 600 },
      signal: AbortSignal.timeout(8_000),
    });
    if (!response.ok) return null;
    return shapeUsage(await response.json());
  } catch {
    return null;
  }
}
