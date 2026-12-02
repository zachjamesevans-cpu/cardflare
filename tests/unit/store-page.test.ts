import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import {
  directionsUrl,
  firstStoreTab,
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
  it("are Posts, Events, About", () => {
    /* Posts first (2026-12-01), Events when a store has never posted. */
    expect(STORE_TABS.map((tab) => tab.label)).toEqual(["Posts", "Events", "About"]);
    expect(firstStoreTab(3)).toBe("posts");
    expect(firstStoreTab(0)).toBe("events");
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
      expect(source).toMatch(/<StorePageTabs|<ProfileTabs<StoreTab>/);
      expect(source).toContain("<StorePostCard");
      expect(source).toContain("groupNights(");
      expect(source).toContain("regularsLine(");
    }
  });
});

describe("safety from away (2026-12-01)", () => {
  it("shows a room from outside as wants only, naming nobody", async () => {
    const { remoteFlares } = await import("@/lib/events/remote-view");
    const shown = remoteFlares([
      { intent: "want", displayName: "Maya", playerSessionId: "s1", cardId: "a" },
      { intent: "showcase", displayName: "Maya", playerSessionId: "s1", cardId: "b" },
      { intent: "want", displayName: "Leo", playerSessionId: "s2", cardId: "c" },
      { intent: "want", displayName: "Maya", playerSessionId: "s1", cardId: "d" },
    ]);
    expect(shown.map((entry) => entry.cardId)).toEqual(["a", "c", "d"]);
    expect(shown.every((entry) => entry.displayName === null)).toBe(true);
    expect(shown.map((entry) => entry.playerSessionId)).toEqual([
      "someone-1",
      "someone-2",
      "someone-1",
    ]);
  });

  it("drops the roster, the headcount and the offers from the outside answer", () => {
    const route = read("src/app/api/v1/rooms/[code]/route.ts");
    expect(route).toContain("roster: [],");
    expect(route).toContain("room: { ...notJoined.room, hereNow: 0 },");
    expect(route).toContain("offers: [],");
    expect(read("src/app/e/[code]/page.tsx")).toMatch(
      /flares=\{remoteFlares\(entries\)\}\s*roster=\{\[\]\}/,
    );
  });

  it("gives a store's page wants only and no clocks", () => {
    expect(read("src/lib/stores/store-peek.ts")).toContain(
      'wantsOnly ? all.filter((entry) => entry.intent === "want") : all',
    );
    expect(read("src/app/api/v1/stores/peek/route.ts")).toContain(
      "wantsOnly ? { ...peek, timers: [] } : peek",
    );
    expect(read("mobile/src/screens/store-profile.tsx")).toContain(
      "getStorePeek(storeId, code, true)",
    );
    expect(read("src/app/s/[storeId]/page.tsx")).not.toContain("<RoomTimers");
    expect(read("mobile/src/screens/store-profile.tsx")).not.toContain(
      "<RoomTimersCard",
    );
  });

  it("opens the room from a store's page only for someone checked in there", () => {
    const app = read("mobile/src/screens/store-profile.tsx");
    expect(app).toContain("const hereNow = hereStore?.storeId === storeId;");
    expect(app).toContain("night.live && night.joinCode && hereNow ? (");
  });

  it("shows Who's going only to people going", () => {
    expect(read("src/lib/events/going-list.ts")).toContain(
      "if (!ids.includes(viewerId)) {",
    );
  });
});

describe("the header", () => {
  it("says whether it is open, without opening About", async () => {
    const { openLine } = await import("@/lib/stores/store-page-copy");
    const week = [
      null,
      { open: "12:00", close: "21:00" },
      { open: "12:00", close: "21:00" },
      { open: "12:00", close: "21:00" },
      { open: "12:00", close: "21:00" },
      { open: "12:00", close: "23:00" },
      { open: "10:00", close: "23:00" },
    ];
    /* Friday 4 Dec 2026, in UTC. */
    expect(openLine(week, "UTC", new Date("2026-12-04T15:00:00Z"))).toBe(
      "Open now · closes 11 pm",
    );
    expect(openLine(week, "UTC", new Date("2026-12-04T09:00:00Z"))).toBe(
      "Closed · opens 12 pm",
    );
    expect(openLine(week, "UTC", new Date("2026-12-04T23:30:00Z"))).toBe("Closed now");
    expect(openLine(week, "UTC", new Date("2026-12-06T15:00:00Z"))).toBe(
      "Closed today",
    );
  });
});

describe("cardflare Ultra, explained (2026-12-01)", () => {
  it("says the real Embers and FlareCast, and no price", async () => {
    const copy = await import("@/lib/stores/store-page-copy");
    const rules = await import("@/lib/players/ember-rules");
    const text = copy.ULTRA_HELP_LINES.join(" ");
    expect(text).toContain(
      `${rules.EMBERS_CHECK_IN_ULTRA} Embers for checking in here, instead of 1.`,
    );
    expect(text).toContain("FlareCast");
    expect(text).not.toMatch(/\$|trial/i);
  });

  it("sits beside the Ultra line on both platforms", () => {
    expect(read("src/components/stores/store-page-header.tsx")).toContain(
      "<UltraInfo />",
    );
    const app = read("mobile/src/screens/store-profile.tsx");
    expect(app).toContain("accessibilityLabel={ULTRA_HELP_LABEL}");
    expect(app).toContain("lines={ULTRA_HELP_LINES}");
  });
});

describe("removed (2026-12-01)", () => {
  it("has no past events on a store's page", () => {
    for (const path of [
      "mobile/src/screens/store-profile.tsx",
      "src/app/s/[storeId]/page.tsx",
    ]) {
      expect(read(path)).not.toContain("PAST_EVENTS");
    }
  });

  it("draws the unread count with no ring around it", () => {
    expect(read("src/components/players/player-tabs.tsx")).not.toContain(
      "ring-2 ring-surface",
    );
    const app = read("mobile/src/unread-dot.tsx");
    const count = app.slice(app.indexOf("export function UnreadCount"));
    expect(count).not.toContain("borderColor: ring");
  });
});
