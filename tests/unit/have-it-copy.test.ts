import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import * as web from "@/lib/local/offer-message";
import * as app from "../../mobile/src/offer-message";

/**
 * "I have it", not an "offer" (2026-12-03). The founder: responding to a
 * Flare or a hunt is "I have it"; a real swap stays an Offer or a Trade
 * offer. One set of words, twinned byte for byte.
 */

const read = (path: string) =>
  readFileSync(resolve(import.meta.dirname, "../..", path), "utf8");

describe("the words", () => {
  it("are byte for byte the same on both platforms, with no em dash", () => {
    const source = read("src/lib/local/offer-message.ts");
    expect(read("mobile/src/offer-message.ts")).toBe(source);
    expect(source).not.toContain("—");
  });

  for (const [name, lib] of [
    ["website", web],
    ["app", app],
  ] as const) {
    it(`say a Flare is answered with I have it, on the ${name}`, () => {
      expect(lib.HAVE_IT_COPY.button).toBe("I have it");
      expect(lib.haveItTitle("Maya")).toBe("Let Maya know");
      expect(lib.haveItSend("Maya")).toBe("Send to Maya");
      expect(lib.haveItSent("Maya")).toBe("Sent to Maya");
      expect(lib.HAVE_IT_COPY.viewChat).toBe("View chat");
      expect(lib.HAVE_IT_COPY.alsoHave).toBe("Also have");
      expect(lib.shortList(["Luffy"])).toBe("Luffy");
      expect(lib.shortList(["Luffy", "Ace"])).toBe("Luffy and Ace");
      expect(lib.shortList(["Luffy", "Ace", "Sabo", "Zoro"])).toBe("Luffy + 3 more");
    });

    it(`draw the chat card as I have it, with the extras, on the ${name}`, () => {
      const body = lib.haveItBody(["Law"], ["Neheb", "Liliana", "Ace"], "Friday?");
      expect(body).toBe("I have it: Law. Also: Neheb + 2 more.\n\nFriday?");
      const view = lib.offerMessageView(body, 4, 1);
      expect(view).toMatchObject({ kind: "have", title: "I have it", haveCount: 1 });
      expect(view?.note).toBe("Friday?");
      expect(lib.haveItSubtitle(false, "Maya", ["Law"])).toBe("Maya has your Law");
      expect(lib.haveItSubtitle(true, "Maya", ["Law"])).toBe(
        "You told Maya you have Law",
      );
      expect(lib.haveItAlso(false, ["Neheb", "Ace"])).toBe("Also has: Neheb and Ace");
      expect(lib.haveItAlso(true, ["Neheb"])).toBe("Also: Neheb");
      expect(lib.haveItAlso(true, [])).toBeNull();
      /* Without a give_count every card answers it. */
      expect(lib.offerMessageView("I have it: Law and Ace.", 2)?.haveCount).toBe(2);
      /* A binder's offer is still an Offer. */
      expect(lib.offerMessageView("Offer on your Trade: Law.", 1)?.title).toBe("Offer");
    });

    it(`say the agreed strip from your side, on the ${name}`, () => {
      expect(lib.agreedLine([], ["Law"])).toBe("Agreed · You give Law");
      expect(lib.agreedLine(["Ace"], [])).toBe("Agreed · You get Ace");
      expect(lib.agreedLine(["Ace", "Sabo", "Zoro"], ["Law"])).toBe(
        "Agreed · You get Ace + 2 more ⇄ You give Law",
      );
    });
  }
});

describe("everywhere a Flare or a hunt is answered", () => {
  it("writes the I have it message, on the server and in demo mode", () => {
    expect(read("src/lib/feed/posts.ts")).toContain("haveItBody(");
    expect(read("src/lib/trades/trade-offers.ts")).toContain(
      "haveItBody(answered.map(label), extra.map(label), note)",
    );
    expect(read("mobile/src/demo/demo-offers.ts")).toContain("haveItBody(");
  });

  it("speaks I have it on the buttons, the sheet and once sent", () => {
    for (const path of [
      "mobile/src/ui.tsx",
      "src/components/cards/card-image-zoom.tsx",
      "src/components/feed/flare-cards-sheet.tsx",
      "mobile/src/flare-cards-sheet.tsx",
    ]) {
      expect(read(path), path).toContain("HAVE_IT_COPY.button");
    }
    expect(read("mobile/src/offer-review-sheet.tsx")).toContain(
      "haveItTitle(posterName)",
    );
    expect(read("src/components/flares/offer-review.tsx")).toContain(
      "haveItTitle(toName)",
    );
    expect(read("mobile/src/hunts-panel.tsx")).toContain("haveItTitle(ownerName)");
    expect(read("mobile/src/ui.tsx")).toContain("HAVE_IT_COPY.viewChat");
    expect(read("src/components/cards/card-image-zoom.tsx")).toContain(
      "HAVE_IT_COPY.viewChat",
    );
  });

  it("draws the agreed strip from your side on both platforms", () => {
    for (const path of [
      "mobile/src/trade-offer-card.tsx",
      "src/components/trades/trade-offer-card.tsx",
    ]) {
      expect(read(path), path).toContain("agreedLine(");
      expect(read(path), path).not.toContain('"nothing"');
    }
  });
});
