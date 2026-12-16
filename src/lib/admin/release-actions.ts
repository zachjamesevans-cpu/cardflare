"use server";

import { revalidatePath } from "next/cache";

import { requireAdmin } from "@/lib/auth/session";
import { text } from "@/lib/form-value";
import { setCosmeticRelease } from "./catalog";
import {
  releaseSchema,
  shopSetStatusSchema,
  type CatalogState,
} from "./catalog-schema";
import { setShopSetRelease, setShopSetStatus } from "./shop-sets";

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

/** Sets or clears when one cosmetic opens in the shop. */
export async function setCosmeticReleaseAction(
  _previous: CatalogState,
  formData: FormData,
): Promise<CatalogState> {
  await requireAdmin();
  const parsed = releaseSchema.safeParse({
    slug: text(formData, "slug"),
    releaseAt: text(formData, "releaseAt"),
  });
  if (!parsed.success) return REFUSED;
  if (!(await setCosmeticRelease(parsed.data.slug, parsed.data.releaseAt))) {
    return REFUSED;
  }
  refresh();
  return {
    status: "done",
    message: parsed.data.releaseAt
      ? "Scheduled. It opens in the shop at that time, once it is live."
      : "Schedule cleared. It sells as soon as it is live.",
  };
}

/** Sets or clears when one shop set opens. */
export async function setShopSetReleaseAction(
  _previous: CatalogState,
  formData: FormData,
): Promise<CatalogState> {
  await requireAdmin();
  const parsed = releaseSchema.safeParse({
    slug: text(formData, "slug"),
    releaseAt: text(formData, "releaseAt"),
  });
  if (!parsed.success) return REFUSED;
  if (!(await setShopSetRelease(parsed.data.slug, parsed.data.releaseAt))) {
    return REFUSED;
  }
  refresh();
  return {
    status: "done",
    message: parsed.data.releaseAt
      ? "Set scheduled. It opens at that time, once it is live."
      : "Schedule cleared. The set sells as soon as it is live.",
  };
}

/** Puts a shop set live or back to draft. */
export async function setShopSetStatusAction(
  _previous: CatalogState,
  formData: FormData,
): Promise<CatalogState> {
  await requireAdmin();
  const parsed = shopSetStatusSchema.safeParse({
    slug: text(formData, "slug"),
    status: text(formData, "status"),
  });
  if (!parsed.success) return REFUSED;
  if (!(await setShopSetStatus(parsed.data.slug, parsed.data.status))) {
    return REFUSED;
  }
  refresh();
  return {
    status: "done",
    message:
      parsed.data.status === "live"
        ? "Set live. It sells from its release time, while every piece is on sale."
        : "Set back to draft. Owners keep their pieces.",
  };
}
