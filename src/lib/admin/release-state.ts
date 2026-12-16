import { releasedBy } from "@/lib/shop/shop-rules";

/**
 * What the console says about where a cosmetic or a set stands with the
 * shop (2026-12-16). Pure, so the words are tested without a browser.
 *
 * In order: a draft is Draft whatever else is set; a live one switched
 * out of the shop is Off shop (it will not sell even once released);
 * a live one whose release moment is still ahead is Scheduled; and
 * everything else is Live.
 */
export type ReleaseState = "draft" | "off-shop" | "scheduled" | "live";

export function releaseStateOf(
  entry: { status: "live" | "draft"; inShop?: boolean; releaseAt: string | null },
  now: number,
): ReleaseState {
  if (entry.status === "draft") return "draft";
  if (entry.inShop === false) return "off-shop";
  if (!releasedBy(entry.releaseAt, now)) return "scheduled";
  return "live";
}

export const RELEASE_LABEL: Record<ReleaseState, string> = {
  draft: "Draft",
  "off-shop": "Off shop",
  scheduled: "Scheduled",
  live: "Live",
};

/**
 * A UTC instant as the value a datetime-local input wants, in the
 * browser's own time: "2026-12-20T18:00". Only ever called in the
 * browser, where the local timezone is the founder's.
 */
export function toLocalInput(iso: string | null): string {
  if (!iso) return "";
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}T${pad(
    at.getHours(),
  )}:${pad(at.getMinutes())}`;
}

/** A datetime-local value, read in the browser's time, as a UTC instant. */
export function fromLocalInput(local: string): string {
  if (!local) return "";
  const at = new Date(local);
  return Number.isNaN(at.getTime()) ? "" : at.toISOString();
}
