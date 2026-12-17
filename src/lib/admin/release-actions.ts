"use server";

import { revalidatePath } from "next/cache";

import { requireAdmin } from "@/lib/auth/session";
import { text } from "@/lib/form-value";
import { setCosmeticStore } from "./catalog";
import {
  cosmeticStoreSchema,
  shopSetStoreSchema,
  type CatalogState,
} from "./catalog-schema";
import { storeWriteFor } from "./release-state";
import { setShopSetStore } from "./shop-sets";

/**
 * Scheduling releases from the console (2026-12-16). The founder: "see
 * cosmetics in admin panel and schedule them to be released".
 *
 * A Server Action is a public POST endpoint, so every one of these asks
 * `requireAdmin()` first, before it reads a single field, and validates
 * what arrives with zod on the server whatever the form promised.
 */

const GENERIC_ERROR = "Something went wrong. Please try again in a moment.";
const REFUSED: CatalogState = { status: "error", message: GENERIC_ERROR };

function refresh() {
  revalidatePath("/admin/packs");
  revalidatePath("/shop");
  revalidatePath("/profile");
}

/** The first thing zod said was wrong, in the founder's words. */
function firstIssue(error: { issues: { message: string }[] }): CatalogState {
  const message = error.issues.find(
    (issue) => !issue.message.startsWith("Invalid"),
  )?.message;
  return { status: "error", message: message ?? GENERIC_ERROR };
}

/**
 * One cosmetic's Store choice (2026-12-16): hidden, on sale now, or on
 * sale from a moment, at an Embers price, in one write. Hidden keeps it
 * on every profile that owns it (storeWriteFor).
 */
export async function setCosmeticStoreAction(
  _previous: CatalogState,
  formData: FormData,
): Promise<CatalogState> {
  await requireAdmin();
  const parsed = cosmeticStoreSchema.safeParse({
    slug: text(formData, "slug"),
    mode: text(formData, "mode"),
    priceEmbers: text(formData, "priceEmbers"),
    releaseAt: text(formData, "releaseAt"),
  });
  if (!parsed.success) return firstIssue(parsed.error);
  if (!(await setCosmeticStore(parsed.data.slug, storeWriteFor(parsed.data)))) {
    return REFUSED;
  }
  refresh();
  return {
    status: "done",
    message:
      parsed.data.mode === "hidden"
        ? "Hidden from the store. Anyone who owns it still has it."
        : parsed.data.mode === "now"
          ? "On sale now, in the app and on the website."
          : "Scheduled. It appears in the store at that time.",
  };
}

/** One set's Store choice: hidden, on sale now, or from a moment. */
export async function setShopSetStoreAction(
  _previous: CatalogState,
  formData: FormData,
): Promise<CatalogState> {
  await requireAdmin();
  const parsed = shopSetStoreSchema.safeParse({
    slug: text(formData, "slug"),
    mode: text(formData, "mode"),
    releaseAt: text(formData, "releaseAt"),
  });
  if (!parsed.success) return firstIssue(parsed.error);
  const saved = await setShopSetStore(parsed.data.slug, parsed.data);
  if (!saved.ok) {
    return saved.unpriced
      ? {
          status: "error",
          message: `Give ${saved.unpriced.join(", ")} an Embers price first. At 0 Embers everybody would own it.`,
        }
      : REFUSED;
  }
  refresh();
  return {
    status: "done",
    message:
      parsed.data.mode === "hidden"
        ? "Set hidden from the store. Owners keep their pieces."
        : parsed.data.mode === "now"
          ? "Set on sale now, with any hidden pieces."
          : "Set scheduled. It and any hidden pieces appear at that time.",
  };
}
