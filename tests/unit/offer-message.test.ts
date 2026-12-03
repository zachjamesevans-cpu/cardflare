import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import * as web from "@/lib/local/offer-message";
import * as app from "../../mobile/src/offer-message";
import { binderOfferBody } from "@/lib/binder/offer-copy";
import { offerLine } from "@/lib/trades/trade-offer-copy";
import { tradeDoneLine } from "@/lib/trades/thread-trade-copy";

/**
 * An offer in the chat is one card, not loose card bubbles stacked
 * (founder, build 122). Both platforms read its words from twin files.
 */

for (const [name, lib] of [
  ["website", web],
  ["app", app],
] as const) {
  describe(`offer messages on the ${name}`, () => {
    it("reads an offer on a binder or a Flare, with its note apart", () => {
      const body = binderOfferBody(
        "Trade",
        [
          { name: "Luffy", quantity: 1 },
          { name: "Ace", quantity: 2 },
        ],
        "At the shop Friday",
      );
      const view = lib.offerMessageView(body, 2);
      expect(view?.title).toBe("Offer");
      expect(view?.summary?.startsWith("Offer on your Trade: ")).toBe(true);
      expect(view?.note).toBe("At the shop Friday");
    });

    it("titles every step of a trade offer", () => {
      expect(lib.offerMessageView(offerLine("sent", "Maya", ["Ace"], "hi"), 1)).toEqual(
        {
          kind: "trade-offer",
          title: "Trade offer",
          summary: "Maya sent a trade offer for Ace.",
          note: "hi",
        },
      );
      expect(
        lib.offerMessageView(offerLine("agreed", "Maya", [], null), 1)?.title,
      ).toBe("Trade accepted");
      expect(
        lib.offerMessageView(offerLine("declined", "Maya", [], null), 1)?.title,
      ).toBe("Trade declined");
      expect(
        lib.offerMessageView(offerLine("changed", "Maya", ["Ace"], null), 1)?.title,
      ).toBe("Offer changed");
      expect(lib.offerMessageView(tradeDoneLine("Ace", 1), 1)?.title).toBe("Traded");
    });

    it("leaves a single card asked about in plain words alone", () => {
      expect(lib.offerMessageView("I have this one", 1)).toBeNull();
      expect(lib.offerMessageView("anything", 0)).toBeNull();
      expect(lib.offerMessageView("these two?", 2)?.title).toBe("Cards");
    });

    it("never puts an em dash in front of anybody", () => {
      for (const word of [
        lib.OFFER_EMPTY_LINE,
        lib.REMOVE_FROM_OFFER,
        lib.offerCardCount(1),
        lib.offerSender(false, "Maya"),
      ]) {
        expect(word).not.toContain("—");
      }
    });
  });
}

describe("the twin files", () => {
  it("say the same thing, comment aside", () => {
    const strip = (path: string) =>
      readFileSync(path, "utf8")
        .split("\n")
        .filter((line) => !line.includes("is this file word for word"))
        .join("\n");
    expect(strip("mobile/src/offer-message.ts")).toBe(
      strip("src/lib/local/offer-message.ts"),
    );
  });
});
