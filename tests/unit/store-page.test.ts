import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import {
  directionsUrl,
  firstStoreTab,
  groupNights,
  milesAway,
  openStatus,
  regularsLine,
  STAT_FLOOR,
  statItems,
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
    /* Posts first (2026-12-01), Events when a store has never posted.
       The case became its own tab (2026-12-24), then left the strip in
       the minimal pass while SHOWCASE_TAB_ENABLED is false. */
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

  it("draws the header's numbers as figure and label, hiding the small ones", () => {
    expect(statItems({ followers: 1240, trades: 312, locals: 84 })).toEqual([
      { value: "1.2k", label: "Followers" },
      { value: "312", label: "Trades" },
      { value: "84", label: "Locals" },
    ]);
    expect(statItems({ followers: 12, trades: 3, locals: 0 })).toEqual([
      { value: "12", label: "Followers" },
    ]);
    expect(statItems({ followers: STAT_FLOOR - 1, trades: 0 })).toEqual([]);
  });

  it("is what both platforms draw, with locals as the regulars' total", () => {
    for (const source of [
      read("src/app/s/[storeId]/page.tsx"),
      read("mobile/src/screens/store-profile.tsx"),
    ]) {
      expect(source).toContain("statItems({");
      expect(source).toMatch(/locals: (extras|page)\.regulars\.total/);
      expect(source).not.toContain("statsLine(");
    }
  });
});

describe("distance", () => {
  it("says miles only from a real position", () => {
    expect(milesAway(2.4)).toBe("2.4 mi away");
    expect(milesAway(3)).toBe("3 mi away");
    expect(milesAway(12.6)).toBe("13 mi away");
    expect(milesAway(0.3)).toBe("Under 1 mi away");
    expect(milesAway(null)).toBeNull();
    expect(milesAway(undefined)).toBeNull();
    expect(milesAway(Number.NaN)).toBeNull();
  });
});

describe("regulars", () => {
  it("names at most two people you follow, then counts the rest", () => {
    expect(regularsLine(["Kaito", "Maya", "Hana"], 84)).toBe(
      "Kaito, Maya and 82 others call this their local",
    );
    expect(regularsLine(["Kaito", "Maya Chen"], 2)).toBe(
      "Kaito and Maya Chen call this their local",
    );
    expect(regularsLine(["Kaito"], 2)).toBe("Kaito and 1 other call this their local");
    expect(regularsLine(["Kaito"], 1)).toBe("Kaito calls this their local");
    expect(regularsLine([], 1)).toBe("1 player calls this their local");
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
  it("draw the live preview, the tabs, and the posts as Feed cards", () => {
    const parts = [
      read("src/components/stores/store-parts.tsx"),
      read("mobile/src/store-parts.tsx"),
    ];
    /* The minimal pass (2026-12-24): "Live trade room", the wanted
       cards in a row, and the way in; no store name repeated. */
    for (const source of parts) {
      expect(source).toContain("{LIVE_TRADE_ROOM}");
      expect(source).not.toContain("LIVE_AT(");
      expect(source).toContain("PLAYERS_LOOKING_FOR}");
      expect(source).toContain("{CHECK_IN_TO_SEE}");
    }
    for (const source of [
      read("src/app/s/[storeId]/page.tsx"),
      read("mobile/src/screens/store-profile.tsx"),
    ]) {
      expect(source).toContain("<LivePreview");
      expect(source).toContain("board?.liveNow");
      expect(source).not.toContain("TRADE_ROOM_OPEN");
      expect(source).toMatch(/<StorePageTabs|<ProfileTabs<StoreTab>/);
      expect(source).toContain("<StorePostCard");
      expect(source).toContain("groupNights(");
      expect(source).toContain("regularsParts(");
      expect(source).not.toContain("regularsLine(");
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
    expect(read("mobile/src/store-parts.tsx")).toContain(
      "getStorePeek(store.storeId, code, true)",
    );
    const web = read("src/app/s/[storeId]/page.tsx");
    expect(web).toContain("storePeek(store.storeId, board.joinCode, [], true)");
    expect(web).toContain('.filter((card) => card.intent === "want")');
    expect(read("src/app/s/[storeId]/page.tsx")).not.toContain("<RoomTimers");
    expect(read("mobile/src/screens/store-profile.tsx")).not.toContain(
      "<RoomTimersCard",
    );
  });

  it("opens the room from a store's page only for someone checked in there", () => {
    const app = read("mobile/src/screens/store-profile.tsx");
    expect(app).toContain("const hereNow = hereStore?.storeId === storeId;");
    /* The minimal pass (2026-12-24) dropped the per-night Enter: the
       live room's own Enter is the one way in, and only from here. */
    expect(app).not.toContain("night.live && night.joinCode && hereNow ? (");
    /* The preview's people and its Enter button are for here only. */
    expect(app).toContain("here={hereNow}");
    const parts = read("mobile/src/store-parts.tsx");
    expect(parts).toContain("if (here) {");
    /* 2026-12-25: the heading is the door, a chevron on it, and there
       is no Enter button under the cards. */
    expect(parts).toMatch(/\{here \? \(\s*<Tap\s+onPress=\{onEnter\}/);
    expect(parts).not.toContain("ENTER_TRADE_ROOM");
    expect(parts).toMatch(/\{here \? <Ionicons name="chevron-forward"/);
  });

  it("never draws who is in the room on the website, which cannot know you are there", () => {
    const parts = read("src/components/stores/store-parts.tsx");
    const preview = parts.slice(parts.indexOf("export function LivePreview"));
    /* Counted as Flares, never people (2026-12-24). */
    expect(preview).toContain("{flaresCount(flareCount)}");
    expect(preview).not.toContain("playersCount");
    expect(preview).not.toContain("<FaceStack");
    expect(preview).not.toContain("ENTER_TRADE_ROOM");
    expect(read("src/app/s/[storeId]/page.tsx")).not.toContain("participants");
  });

  it("shows Who's going only to people going", () => {
    expect(read("src/lib/events/going-list.ts")).toContain(
      "if (!ids.includes(viewerId)) {",
    );
  });
});

describe("open or closed (2026-12-24)", () => {
  const week = [
    null,
    { open: "12:00", close: "21:00" },
    { open: "12:00", close: "21:00" },
    { open: "12:00", close: "21:00" },
    { open: "12:00", close: "21:00" },
    { open: "18:00", close: "02:00" },
    { open: "10:00", close: "23:00" },
  ];
  /* Thursday 3 Dec 2026, Friday 4 Dec, in UTC. */
  const at = (iso: string) => openStatus(week, "UTC", new Date(iso));

  it("says until when while open", () => {
    expect(at("2026-12-03T15:00:00Z")).toEqual({ open: true, line: "Open until 9 pm" });
  });

  it("says the next opening, today, tomorrow, or by weekday", () => {
    expect(at("2026-12-03T09:00:00Z")).toEqual({
      open: false,
      line: "Closed · opens 12 pm",
    });
    expect(at("2026-12-03T22:00:00Z")).toEqual({
      open: false,
      line: "Closed · opens tomorrow 6 pm",
    });
    /* Sunday is closed: after Saturday night the next is Monday. */
    expect(at("2026-12-05T23:30:00Z")).toEqual({
      open: false,
      line: "Closed · opens Mon 12 pm",
    });
  });

  it("runs overnight hours past midnight", () => {
    /* Friday 18:00 to 02:00 is open at 01:00 Saturday. */
    expect(at("2026-12-05T01:00:00Z")).toEqual({ open: true, line: "Open until 2 am" });
    expect(at("2026-12-04T23:00:00Z")).toEqual({ open: true, line: "Open until 2 am" });
    /* And closed again at 03:00, until Saturday's 10 am. */
    expect(at("2026-12-05T03:00:00Z")).toEqual({
      open: false,
      line: "Closed · opens 10 am",
    });
  });

  it("knows a store open all day, one with no hours, and the store's own zone", () => {
    const allDay = Array.from({ length: 7 }, () => ({ open: "00:00", close: "00:00" }));
    expect(openStatus(allDay, "UTC")?.line).toBe("Open 24 hours");
    expect(openStatus(null, "UTC")).toBeNull();
    /* 15:00 UTC is 7 am in Los Angeles. */
    expect(at("2026-12-03T15:00:00Z")?.open).toBe(true);
    expect(
      openStatus(week, "America/Los_Angeles", new Date("2026-12-03T15:00:00Z")),
    ).toEqual({ open: false, line: "Closed · opens 12 pm" });
  });

  it("is the one answer for the header and About on both platforms", () => {
    for (const source of [
      read("src/app/s/[storeId]/page.tsx"),
      read("mobile/src/screens/store-profile.tsx"),
    ]) {
      expect(source).toContain("openStatus(store.hours");
      expect(source.match(/openStatus\(/g)).toHaveLength(1);
      expect(source).toContain("{status.line}");
      expect(source).not.toContain("openNow(");
    }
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

  /* 2026-12-25: no plan label beside the name, on either platform;
     the Verified mark is the one badge. The words stay for when the
     founder wants them back somewhere quieter. */
  it("draws no ULTRA label beside the name on either platform", () => {
    const header = read("src/components/stores/store-page-header.tsx");
    expect(header).not.toContain("UltraInfo");
    expect(header).not.toContain("ultra");
    expect(read("mobile/src/store-parts.tsx")).not.toMatch(/ULTRA\s*<\/Text>/);
    expect(read("mobile/src/store-parts.tsx")).not.toContain("ULTRA_HELP_LABEL");
    expect(read("mobile/src/screens/store-profile.tsx")).not.toContain("ULTRA_HELP");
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
