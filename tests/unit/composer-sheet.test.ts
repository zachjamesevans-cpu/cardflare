import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import { whoHasItLine } from "@/lib/flares/who-has-it-copy";

/**
 * The Post a Flare sheet (2026-12-01). The founder: "it's cut off at the
 * bottom, should just be a slide up from bottom", bigger cards and Add
 * cards, "'preview' needs to go", and "not a fan of how boring this screen
 * is", then yes to: who has it, Trade/Cash/Either chips, and a moment
 * when it goes up.
 */

const read = (path: string) =>
  readFileSync(resolve(import.meta.dirname, "../..", path), "utf8");

describe("who answers the Flare", () => {
  it("names the first person and counts the rest", () => {
    const base = {
      near: true,
      cardCount: 1,
      firstName: "Cheren",
      intent: "want" as const,
    };
    expect(whoHasItLine({ ...base, names: ["Maya Chen", "Kaito", "Hana"] })).toBe(
      "Maya Chen and 2 others near you have Cheren",
    );
    expect(whoHasItLine({ ...base, names: ["Kaito"] })).toBe(
      "Kaito near you has Cheren",
    );
    expect(whoHasItLine({ ...base, names: [] })).toBe(
      "We'll ping you when someone nearby has it.",
    );
    expect(whoHasItLine({ ...base, names: [], cardCount: 2 })).toBe(
      "We'll ping you when someone nearby has them.",
    );
    expect(
      whoHasItLine({
        ...base,
        names: ["Jordan", "Priya"],
        intent: "showcase",
        cardCount: 3,
        near: false,
      }),
    ).toBe("Jordan and 1 other are looking for cards in this Flare");
    expect(whoHasItLine({ ...base, names: [], intent: "showcase" })).toBeNull();
  });

  it("is word for word the same on both platforms", () => {
    expect(read("mobile/src/who-has-it-copy.ts")).toBe(
      read("src/lib/flares/who-has-it-copy.ts"),
    );
    expect(read("mobile/src/screens/flare-composer.tsx")).toContain("<WhoHasIt");
    expect(read("src/components/flares/flare-composer.tsx")).toContain("<WhoHasIt");
  });
});

describe("the sheet", () => {
  it("draws bigger cards and closes from its grabber or the dim above", () => {
    expect(read("mobile/src/card-tray.tsx")).toContain("const TILE_W = 128;");
    const app = read("mobile/src/screens/flare-composer.tsx");
    expect(app).toContain("{...grabber.panHandlers}");
    expect(app).toContain('accessibilityLabel="Close"');
  });
});

describe("the moment it goes up", () => {
  it("pops the check and throws sparks, on both", () => {
    expect(read("mobile/src/screens/home.tsx")).toContain("<PostedSpark />");
    expect(read("src/components/feed/posted-line.tsx")).toContain("cf-posted-spark");
    expect(read("src/app/globals.css")).toContain("@keyframes cf-posted-spark");
  });
});
