import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { WE_TRADED } from "@/lib/trades/thread-trade-copy";
import { WE_TRADED as APP_WE_TRADED } from "../../mobile/src/thread-trade-copy";

const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");

/**
 * "We traded" is the action a conversation exists to end in, and for a
 * while the only way to it was the chat header's "⋯". The audit that
 * put it in conversations had already said what that costs: "zero
 * confirmed trades in 30 days suggests confirming is too hard". It is
 * a button by the composer now, on both platforms, and these fail if
 * it goes back into the menu alone.
 */
describe("We traded is in plain sight in a conversation", () => {
  it("has one name on both platforms", () => {
    expect(WE_TRADED).toBe("We traded");
    expect(APP_WE_TRADED).toBe(WE_TRADED);
  });

  /* Not in plain sight any more (2026-12-02): "simple and contextual".
     The box only shows when there is something to answer; "We traded"
     itself is the "⋯" row on both. */
  it("is no longer a pill under the box, on either platform", () => {
    const block = read("src/components/local/thread-trade-block.tsx");
    expect(block).not.toMatch(/<TradeTrigger onClick=\{\(\) => setOpen\(true\)\}/);
    const thread = read("mobile/src/screens/thread.tsx");
    expect(thread).toContain(
      "const canSayTraded = !blocked && !closed && !tradePending && !tradeOpen;",
    );
    expect(thread).not.toMatch(
      /\{canSayTraded \? \(\s*<Tap\s+onPress=\{openTradeForm\}/,
    );
    expect(thread).toMatch(
      /\.\.\.\(canSayTraded\s*\?\s*\[\s*\{\s*key: "traded",\s*label: WE_TRADED,/,
    );
  });

  it("keeps the row in the menu on both, for the thumb that learned it there", () => {
    expect(read("src/components/local/local-screen.tsx")).toContain(
      'label: "We traded",',
    );
    expect(read("mobile/src/screens/thread.tsx")).toContain('key: "traded",');
  });
});
