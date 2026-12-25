"use server";

import { revalidatePath } from "next/cache";

import { getViewer } from "@/lib/auth/session";
import { text } from "@/lib/form-value";
import { handleSchema } from "@/lib/players/handle-schema";
import { checkRateLimit } from "@/lib/rate-limit";
import type { StorePageState } from "@/lib/stores/page-schema";
import { isStoreHandleFree, setStoreHandle } from "@/lib/stores/store-lookup";

/**
 * A store's @handle, from the console's Settings (2026-12-25). One pool
 * with players: the same rules (`handleSchema`, moderation included),
 * and a handle any player or any other store holds is taken.
 */

const GENERIC_ERROR = "Something went wrong. Please try again in a moment.";
const TAKEN = "That handle is taken. Try another.";

/* The same allowance the player handle check has: generous enough for
   somebody trying variants of their shop's name. */
const CHECK_MAX = 120;
const CHECK_WINDOW_MS = 10 * 60 * 1000;

/**
 * The OWNER, or an admin: the handle is the store's address, the same
 * standing as its name. An organizer cannot reach Settings at all.
 * Returns the user id, for the rate-limit key.
 */
async function authorizedOwner(storeId: string): Promise<string | null> {
  if (!storeId) return null;
  const viewer = await getViewer();
  const allowed =
    viewer.kind === "admin" ||
    (viewer.kind === "store" && viewer.storeRoles[storeId] === "owner");
  if (!allowed) {
    console.error("Rejected a store handle change from an unauthorised viewer.");
    return null;
  }
  return viewer.user.id;
}

/**
 * "Is @dragonslair free?", while it is typed. A courtesy, never the gate:
 * the triggers and the unique index decide, and the save reports what
 * they decided. The store's own current handle is free to itself.
 */
export async function checkStoreHandleAction(
  storeId: string,
  handle: string,
): Promise<"free" | "taken" | "bad"> {
  if (typeof storeId !== "string" || typeof handle !== "string") return "bad";
  const userId = await authorizedOwner(storeId);
  if (!userId) return "bad";

  const parsed = handleSchema.safeParse({ handle });
  if (!parsed.success) return "bad";

  const rate = checkRateLimit(
    `store-handle-check:${userId}`,
    CHECK_MAX,
    CHECK_WINDOW_MS,
  );
  if (!rate.allowed) return "bad";

  return (await isStoreHandleFree(parsed.data.handle, storeId)) ? "free" : "taken";
}

/**
 * Saves the handle. Validated here whatever the field said, re-checked
 * against the whole pool, and a 23505 from the database (another store
 * by the index, a player by the shared-pool trigger, or either winning
 * a race since the check) is the same friendly "taken".
 */
export async function setStoreHandleAction(
  _previous: StorePageState,
  formData: FormData,
): Promise<StorePageState> {
  const storeId = text(formData, "storeId");
  if (!(await authorizedOwner(storeId))) {
    return { status: "error", message: GENERIC_ERROR };
  }

  const parsed = handleSchema.safeParse({ handle: text(formData, "handle") });
  if (!parsed.success) {
    return {
      status: "error",
      message: parsed.error.issues[0]?.message ?? GENERIC_ERROR,
    };
  }
  const handle = parsed.data.handle;

  if (!(await isStoreHandleFree(handle, storeId))) {
    return { status: "error", message: TAKEN };
  }

  const outcome = await setStoreHandle(storeId, handle);
  if (outcome === "taken") return { status: "error", message: TAKEN };
  if (outcome === "error") return { status: "error", message: GENERIC_ERROR };

  revalidatePath("/store/settings");
  revalidatePath(`/s/${storeId}`);
  revalidatePath(`/s/${handle}`);
  return { status: "done", message: `Saved. Your page is now at /s/${handle}.` };
}
