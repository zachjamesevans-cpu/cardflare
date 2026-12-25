import { z } from "zod";

import { emailSchema, PASSWORD_MAX } from "@/lib/auth/schema";
import { PASSWORD_MIN } from "@/lib/auth/signup-rules";
import { STORE_START_PATH } from "./store-start-copy";

/**
 * The forms of /stores/start and what each one answers with. Separate
 * from `store-start-actions.ts` because a `"use server"` module may
 * export nothing but async functions.
 */

/** The shop a found result or a duplicate check names. */
export interface ShopResult {
  storeId: string;
  handle: string;
  name: string;
  city: string | null;
  region: string | null;
  claimed: boolean;
}

/** The account step: email and password, new or existing. */
export const storeAccountSchema = z.object({
  email: emailSchema,
  password: z
    .string()
    .min(PASSWORD_MIN, `At least ${PASSWORD_MIN} characters.`)
    .max(PASSWORD_MAX, "That password is too long."),
});

export type StoreAccountState =
  | { status: "idle" }
  | { status: "error"; message: string; email: string; forgot?: boolean };

export const STORE_ACCOUNT_IDLE: StoreAccountState = { status: "idle" };

/** Adding a shop the directory does not have. */
export const addShopSchema = z.object({
  storeName: z
    .string()
    .trim()
    .min(2, "What is the shop called?")
    .max(120, "That name is longer than a shop name needs to be."),
  city: z
    .string()
    .trim()
    .min(1, "Which city is it in?")
    .max(80, "That city name is too long."),
  region: z.string().trim().max(80, "That state or region is too long.").optional(),
  address: z.string().trim().max(160, "That address is too long.").optional(),
});

export type AddShopInput = z.infer<typeof addShopSchema>;

export type AddShopState =
  | { status: "idle" }
  | { status: "error"; message: string; values: Partial<AddShopInput> }
  /** Close matches already listed: "Is this yours?" before a duplicate. */
  | { status: "duplicates"; matches: ShopResult[]; values: Partial<AddShopInput> };

export const ADD_SHOP_IDLE: AddShopState = { status: "idle" };

export type ClaimShopState =
  | { status: "idle" }
  | {
      status: "error";
      message: string;
      errors: Partial<Record<"claimantName" | "businessEmail" | "notes", string>>;
    };

export const CLAIM_SHOP_IDLE: ClaimShopState = { status: "idle" };

export type ClaimCodeState = { status: "idle" } | { status: "error"; message: string };

export const CLAIM_CODE_IDLE: ClaimCodeState = { status: "idle" };

/**
 * Where the flow goes back to after signing in, for the shop or the
 * choice they had made. Only these two shapes, so `next` cannot be
 * steered anywhere else through this page.
 */
export function startPathFor(choice: { claim?: string | null; add?: boolean }): string {
  if (choice.claim && /^[A-Za-z0-9_-]{1,64}$/.test(choice.claim)) {
    return `${STORE_START_PATH}?claim=${choice.claim}`;
  }
  if (choice.add) return `${STORE_START_PATH}?add=1`;
  return STORE_START_PATH;
}

/** A `next` sent back by the account form, held to the flow's own paths. */
export function flowNext(next: string | null | undefined): string {
  if (!next) return STORE_START_PATH;
  const url = (() => {
    try {
      return new URL(next, "https://x.invalid");
    } catch {
      return null;
    }
  })();
  if (!url || url.origin !== "https://x.invalid" || url.pathname !== STORE_START_PATH) {
    return STORE_START_PATH;
  }
  return startPathFor({
    claim: url.searchParams.get("claim"),
    add: url.searchParams.get("add") === "1",
  });
}
