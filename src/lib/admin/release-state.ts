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

/* In the store's own words (2026-12-16): owners keep a hidden one. */
export const RELEASE_LABEL: Record<ReleaseState, string> = {
  draft: "Hidden",
  "off-shop": "Hidden from store",
  scheduled: "Scheduled",
  live: "On sale",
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

/** The three places a cosmetic or set can be in the store. */
export type StoreMode = "hidden" | "now" | "scheduled";

/**
 * What a Store choice writes for one cosmetic (2026-12-16). The founder:
 * "see all cosmetics, and then schedule when they go live in the app...
 * they cant see them until i make them live. ofc, if someone has the
 * cosmetic unlocked for whatever reason, it will still be visible on
 * profiles and stuff. i meant more so the store."
 *
 * So the store is in_shop and release_at, and status is never used to
 * hide a priced cosmetic: a draft is hidden from its OWNERS too
 * (ownsCosmetic), while live and out of the shop keeps it on every
 * profile that has it and sells it to nobody. Only a cosmetic with no
 * price stays a draft when hidden, because a live one at 0 Embers is
 * everybody's. Selling needs a price above 0 (cosmeticStoreSchema).
 */
export function storeWriteFor(choice: {
  mode: StoreMode;
  priceEmbers: number;
  releaseAt: string;
}): {
  status: "live" | "draft";
  in_shop: boolean;
  release_at: string | null;
  cost_embers: number;
} {
  const release_at =
    choice.mode === "scheduled" && choice.releaseAt
      ? new Date(choice.releaseAt).toISOString()
      : null;
  if (choice.mode === "hidden") {
    return {
      status: choice.priceEmbers > 0 ? "live" : "draft",
      in_shop: false,
      release_at: null,
      cost_embers: choice.priceEmbers,
    };
  }
  return {
    status: "live",
    in_shop: true,
    release_at,
    cost_embers: choice.priceEmbers,
  };
}

/** The Store choice a cosmetic or set is in now, for the form to start on. */
export function storeModeOf(
  entry: { status: "live" | "draft"; inShop?: boolean; releaseAt: string | null },
  now: number,
): StoreMode {
  const state = releaseStateOf(entry, now);
  if (state === "scheduled") return "scheduled";
  if (state === "live") return "now";
  return "hidden";
}
