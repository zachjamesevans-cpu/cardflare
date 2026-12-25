import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import { FLARECAST_GAMES_LINE, plainList } from "@/components/marketing/ultra-games";
import { GAME_IDS, GAME_PROFILES } from "@/lib/event-hub/game-profiles";

/**
 * The two signed-out tier pitches, /ultra and /max.
 *
 * The /ultra games line was typed by hand and went stale when FlareCast
 * grew from six games to ten, so it is now read from `GAME_IDS`. These
 * tests keep it that way, and keep the /max illustration a picture
 * rather than a control, with no price on it.
 */
const read = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8");

describe("plainList", () => {
  it("joins in plain English with 'and'", () => {
    expect(plainList([])).toBe("");
    expect(plainList(["a"])).toBe("a");
    expect(plainList(["a", "b"])).toBe("a and b");
    expect(plainList(["a", "b", "c"])).toBe("a, b and c");
  });
});

describe("the /ultra games line", () => {
  const ultra = read("src/app/ultra/page.tsx");

  it("names every FlareCast game", () => {
    expect(GAME_IDS.length).toBeGreaterThanOrEqual(10);
    for (const id of GAME_IDS) {
      expect(FLARECAST_GAMES_LINE).toContain(GAME_PROFILES[id].shortName);
    }
  });

  it("is what the Auto Mode heading and the FAQ both say", () => {
    expect(ultra.match(/\$\{FLARECAST_GAMES_LINE\}/g)?.length).toBe(2);
    /* The old hand-typed list must not come back. */
    expect(ultra).not.toContain("Flesh and Blood and Magic");
    expect(ultra).not.toContain("Riftbound, Flesh");
  });

  it("promises publisher rules only where the publisher writes them", () => {
    /* Sorcery's publisher sets no round length and no end-of-round
       procedure, so the page cannot claim presets for all of them. */
    expect(ultra).not.toContain("each with its own timer presets and overtime rules");
    expect(ultra).toContain("where the publisher writes them");
  });
});

describe("the /ultra page is one pass, not two", () => {
  const ultra = read("src/app/ultra/page.tsx");

  it("folds the old TV section into the hero", () => {
    expect(ultra).not.toContain('id="flarecast-title"');
    expect(ultra).toContain("<PointRow items={FLARECAST}");
  });

  it("keeps the facts the page is pinned on", () => {
    expect(ultra).toContain("let FlareCast run the room");
    expect(ultra).toContain("<FlareCastPreview />");
    expect(ultra).toContain("<AutoModePreview />");
    expect(ultra).toContain("<InventoryPreview />");
    /* The door is the one shop owners share now (2026-12-25). */
    expect(ultra).toContain("<ButtonLink href={STORE_START_PATH}");
  });
});

describe("the /max illustration", () => {
  const art = read("src/components/marketing/max-show-search.tsx");
  const max = read("src/app/max/page.tsx");

  it("sits on the page, near the top", () => {
    expect(max).toContain("<MaxShowSearch");
    expect(max.indexOf("<MaxShowSearch")).toBeLessThan(
      max.indexOf("max-benefits-title"),
    );
  });

  it("is a picture with a one-line text alternative", () => {
    expect(art).toContain('aria-hidden="true"');
    expect(art).toContain('className="sr-only"');
    expect(art).toContain("Illustration:");
    /* Nothing in it can be pressed or typed into. */
    expect(art).not.toMatch(/<(button|input|a)\b/);
    expect(art).not.toContain("ButtonLink");
  });

  it("shows the card, the grade and the booth, and never a price", () => {
    expect(art).toContain('"PSA 10"');
    expect(art).toContain("PLACES.show");
    expect(art).not.toMatch(/\$\d/);
    expect(existsSync(resolve(process.cwd(), "public/flarecast/op14-009.webp"))).toBe(
      true,
    );
  });
});
