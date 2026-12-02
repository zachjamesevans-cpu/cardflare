import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import {
  directionsUrl,
  groupNights,
  regularsLine,
  STAT_FLOOR,
  statsLine,
  STORE_TABS,
} from "@/lib/stores/store-page-copy";

/**
 * A store's page (2026-12-01). The founder: "click on dragon's lair in
 * demo mode and see a fully fleshed out page. maybe tabs for events and
 * the feed?", then "yep build your suggestions": Events · Posts · About,
 * a stats line that hides small numbers, regulars as people you follow
 * plus a count, weekly nights drawn once, Directions and Share.
 */

const read = (path: string) =>
  readFileSync(resolve(import.meta.dirname, "../..", path), "utf8");

describe("the tabs", () => {
  it("are Events, Posts, About, Events first", () => {
    expect(STORE_TABS.map((tab) => tab.label)).toEqual(["Events", "Posts", "About"]);
  });

  it("are word for word the same on both platforms", () => {
    expect(read("mobile/src/store-page-copy.ts")).toBe(
      read("src/lib/stores/store-page-copy.ts"),
    );
  });
});

describe("the stats line", () => {
  it("never says a small number", () => {
    expect(statsLine({ followers: 1240, trades: 312, nights: 48 })).toBe(
      "1.2k followers · 312 trades here · 48 nights",
    );
    expect(statsLine({ followers: 12, trades: 3, nights: 0 })).toBe("12 followers");
    expect(statsLine({ followers: STAT_FLOOR - 1, trades: 0, nights: 0 })).toBeNull();
  });
});

describe("regulars", () => {
  it("names at most two people you follow, then counts the rest", () => {
    expect(regularsLine(["Kaito", "Maya", "Hana"], 84)).toBe(
      "Kaito, Maya + 82 others call this their local",
    );
    expect(regularsLine(["Kaito"], 1)).toBe("Kaito calls this their local");
    expect(regularsLine([], 40)).toBe("40 players call this their local");
    expect(regularsLine([], 0)).toBeNull();
  });

  it("gives a face only to people the viewer follows", () => {
    const server = read("src/lib/stores/store-page-extras.ts");
    expect(server).toContain(
      '.from("player_follows").select("followed_id").eq("follower_id", viewerId)',
    );
    expect(server).toContain('.in("player_id", followed)');
  });
});

describe("weekly nights", () => {
  it("draws a night that repeats on one weekday once, as Every that day", () => {
    const friday = (day: number) => `2026-12-${String(day).padStart(2, "0")}T00:00:00Z`;
    const grouped = groupNights(
      [
        { name: "Friday Locals", startsAt: friday(4) },
        { name: "OP-12 Prerelease", startsAt: "2026-12-06T01:00:00Z" },
        { name: "Friday Locals", startsAt: friday(11) },
      ],
      "UTC",
    );
    expect(grouped.map((entry) => [entry.night.name, entry.every])).toEqual([
      ["Friday Locals", "Every Friday"],
      ["OP-12 Prerelease", null],
    ]);
  });
});

describe("directions", () => {
  it("go by the address alone: a store's coordinates never leave the server", () => {
    expect(directionsUrl("1 Main St, Austin", true)).toBe(
      "https://maps.apple.com/?q=1%20Main%20St%2C%20Austin",
    );
    expect(directionsUrl("1 Main St", false)).toContain(
      "google.com/maps/search/?api=1&query=",
    );
  });
});

describe("both platforms", () => {
  it("draw the live strip, the tabs, and the posts as Feed cards", () => {
    for (const source of [
      read("src/app/s/[storeId]/page.tsx"),
      read("mobile/src/screens/store-profile.tsx"),
    ]) {
      expect(source).toContain("TRADE_ROOM_OPEN");
      expect(source).toContain("STORE_TABS.map(");
      expect(source).toContain("<StorePostCard");
      expect(source).toContain("groupNights(");
      expect(source).toContain("regularsLine(");
    }
  });
});
