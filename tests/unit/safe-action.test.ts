import { notFound, redirect } from "next/navigation";
import { describe, expect, it } from "vitest";

import { DROPPED_LINE, safeAction } from "@/lib/safe-action";

describe("safeAction", () => {
  it("passes an answer straight through, false included", async () => {
    expect(await safeAction(async () => ({ ok: true }), null)).toEqual({ ok: true });
    expect(await safeAction(async () => false, true)).toBe(false);
  });

  it("hands back the fallback when the request is dropped", async () => {
    const dropped = async (): Promise<boolean> => {
      throw new TypeError("Failed to fetch");
    };
    expect(await safeAction(dropped, false)).toBe(false);
    expect(
      await safeAction(dropped, { ok: false as const, message: DROPPED_LINE }),
    ).toEqual({ ok: false, message: DROPPED_LINE });
  });

  it("never swallows a redirect or a not-found", async () => {
    await expect(safeAction(async () => redirect("/room"), null)).rejects.toThrow(
      "NEXT_REDIRECT",
    );
    await expect(safeAction(async () => notFound(), null)).rejects.toThrow();
  });
});
