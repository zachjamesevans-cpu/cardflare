import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { binderQuantitySchema } from "@/lib/binder/add-copy";

const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");

/*
 * The founder (2026-12-04): binders hold a quantity, a trade takes only
 * the copies traded, the binder says the count, and the owner can lower
 * it inside the binder.
 */
describe("a pocket's copies", () => {
  it("takes 1 to 99, never 0 (taking a card out is Remove)", () => {
    const entryId = "00000000-0000-4000-8000-000000000001";
    expect(binderQuantitySchema.safeParse({ entryId, quantity: 3 }).success).toBe(true);
    expect(binderQuantitySchema.safeParse({ entryId, quantity: 0 }).success).toBe(
      false,
    );
    expect(binderQuantitySchema.safeParse({ entryId, quantity: 100 }).success).toBe(
      false,
    );
  });

  it("is set by the binder's PATCH and the website's action", () => {
    const route = read("src/app/api/v1/binders/[binderId]/cards/route.ts");
    expect(route).toContain("binderQuantitySchema.safeParse(body)");
    expect(route).toContain("setBinderCardQuantity(");
    expect(read("src/lib/binder/actions.ts")).toContain(
      "export async function setBinderCardQuantityAction(",
    );
    /* A trade-binder count also moves the trade list behind it. */
    const lib = read("src/lib/binder/binder.ts");
    const set = lib.slice(lib.indexOf("export async function setBinderCardQuantity("));
    expect(set.slice(0, 1400)).toContain("syncTradeCards(");
  });

  it("is edited from your own card's large view on both platforms", () => {
    expect(read("mobile/src/ui.tsx")).toContain("<ZoomCopiesEditor");
    expect(read("mobile/src/screens/binder.tsx")).toContain(
      "setBinderCardQuantity(writeId",
    );
    expect(read("src/components/cards/card-image-zoom.tsx")).toContain(
      "<ZoomCopiesEditor",
    );
    expect(read("src/components/binder/binder-page.tsx")).toContain(
      "copies: binder.yours",
    );
  });

  it("comes down by only the copies a trade moved", () => {
    expect(read("src/lib/trades/trade-binders.ts")).toContain("delta: -line.quantity");
  });
});
