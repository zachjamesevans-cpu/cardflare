import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import { SEARCH_TABS, topOrder } from "@/lib/search/rank";

/**
 * Search finds people and stores (2026-12-01). The founder: "our search
 * only looks for cards and people cant look up players or stores", then
 * All · People · Stores as separate chips, a strong name match above the
 * cards, and "Search cards, players, stores" in the box.
 */

const read = (path: string) =>
  readFileSync(resolve(import.meta.dirname, "../..", path), "utf8");

describe("the chips", () => {
  it("are All, People, Stores before the cards, on both", () => {
    expect(SEARCH_TABS.map((tab) => tab.label)).toEqual([
      "All",
      "People",
      "Stores",
      "Cards",
    ]);
    const app = read("mobile/src/screens/search-lab.tsx");
    expect(app).toContain('{ key: "people", label: "People"');
    expect(app).toContain('{ key: "stores", label: "Stores"');
    expect(app).toContain(
      'placeholder={picking ? "Find a card to add" : "Search cards, players, stores"}',
    );
    expect(read("src/components/feed/everything-search.tsx")).toContain(
      '"Search cards, players, stores"',
    );
  });
});

describe("All", () => {
  it("puts a strong name match above the cards and a loose one under them", () => {
    expect(topOrder(4, 0)).toEqual(["players", "cards", "stores"]);
    expect(topOrder(0, 3)).toEqual(["stores", "cards", "players"]);
    expect(topOrder(1, 1)).toEqual(["cards", "players", "stores"]);
  });

  it("orders the app's sections that way, and a game chip is cards alone", () => {
    const app = read("mobile/src/screens/search-lab.tsx");
    expect(app).toContain("topOrder(");
    expect(app).toMatch(/game\s*\?\s*\["cards"\]/);
  });
});
