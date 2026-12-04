import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import * as web from "@/lib/local/offer-message";
import * as app from "../../mobile/src/offer-message";

const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");

/*
 * The founder (2026-12-03): "when posting a flare, u have trade cash or
 * either. but that isn't visible anywhere on the flare." Trade only is
 * the default and goes unsaid; cash is named.
 */
describe("trade or cash, on a Flare", () => {
  for (const [name, lib] of [
    ["website", web],
    ["app", app],
  ] as const) {
    it(`says cash and nothing for trade only, on the ${name}`, () => {
      expect(lib.flareTerms(true, false)).toBeNull();
      expect(lib.flareTerms(false, true)).toBe("Cash only");
      expect(lib.flareTerms(true, true)).toBe("Trade or cash");
      expect(lib.flareTermsNote("Maya", true, false)).toBeNull();
      expect(lib.flareTermsNote("Maya", false, true)).toBe(
        "Maya wants cash for these.",
      );
      expect(lib.flareTermsNote("Maya", true, true)).toBe(
        "Maya is open to trade or cash.",
      );
    });
  }

  it("shows the pill on every Flare card, and the line where you send", () => {
    for (const path of [
      "mobile/src/flare-feed-card.tsx",
      "src/components/feed/flare-feed-card.tsx",
      "mobile/src/flare-feed-card-compact.tsx",
      "src/components/feed/flare-feed-card-compact.tsx",
    ]) {
      expect(read(path), path).toContain("flareTerms(");
    }
    for (const path of [
      "mobile/src/offer-review-sheet.tsx",
      "src/components/flares/offer-review.tsx",
    ]) {
      expect(read(path), path).toContain("termsNote");
    }
  });
});
