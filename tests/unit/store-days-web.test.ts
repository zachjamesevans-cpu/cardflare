import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";

import { describe, expect, it } from "vitest";

/**
 * Store days, on the website: the Rooms tab, the plan-a-visit sheet,
 * the store page's button, Find the store I'm in, the console's pin and
 * its day rooms, and no "here now" left on a player's screen. The
 * founder (2026-10-09): "I miss the simplicity of just getting into a
 * room." The store is the room and the day is the time. The app's half
 * is store-days-app.test.ts; the server's is store-days.test.ts.
 */

const root = resolve(import.meta.dirname, "../..");
const read = (path: string) => readFileSync(join(root, path), "utf8");

/** Comments out, so a pin on code cannot be satisfied by a remark. */
const spoken = (source: string) =>
  source
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, "")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*\/\/.*$/gm, "");

const web = {
  tabs: spoken(read("src/components/players/player-tabs.tsx")),
  list: spoken(read("src/components/nights/night-list.tsx")),
  page: spoken(read("src/app/nights/page.tsx")),
  find: spoken(read("src/components/nights/find-my-store.tsx")),
  store: spoken(read("src/app/s/[storeId]/page.tsx")),
  feed: spoken(read("src/components/feed/feed-items.tsx")),
  location: spoken(read("src/components/stores/store-location-button.tsx")),
  settings: spoken(read("src/app/store/settings/page.tsx")),
  eventList: spoken(read("src/components/events/event-list.tsx")),
  eventsPage: spoken(read("src/app/store/events/page.tsx")),
  eventPage: spoken(read("src/app/store/events/[id]/page.tsx")),
};

function expectInOrder(source: string, markers: string[], label: string) {
  const positions = markers.map((marker) => source.indexOf(marker));
  markers.forEach((marker, index) => {
    expect(positions[index], `${label} is missing ${marker}`).toBeGreaterThan(-1);
  });
  expect(
    [...positions].sort((a, b) => a - b),
    `${label} draws out of order`,
  ).toEqual(positions);
}

describe("the Rooms tab", () => {
  it("has no slot in the bar since Nearby took it, and still answers at /nights", () => {
    /* The app's Nights route is the same: kept, labelled Rooms, with no
       slot (tests/unit/store-days-app.test.ts). */
    expect(web.tabs).toContain('{ href: "/nearby", label: "Nearby", icon: MapPin }');
    expect(web.tabs).not.toContain('label: "Rooms"');
    expect(web.tabs).not.toContain('label: "Nights"');
    expect(web.tabs).not.toContain("CalendarDays");
    expect(web.page).toContain("export default async function NightsPage");
  });

  it("is headed Events, with Find the store I'm in above the strip", () => {
    expect(web.page).toContain('title: "Events"');
    expect(web.page).toContain('<TabPageShell title="Events">');
    expect(web.list).toContain(">Events</h2>");
    expectInOrder(
      web.list,
      [">Events</h2>", "<CodeSheet />", "<FindMyStore />", "<NightsTabs"],
      "the Events page",
    );
  });
});

describe("the store page", () => {
  it("has Follow and its events, and no Plan a visit", () => {
    expect(web.store).toContain("<FollowStoreButton");
    expect(web.store).not.toContain("PlanVisitButton");
  });
});

describe("the Feed's store starter", () => {
  it("is Find your store, opening Events", () => {
    expect(web.feed).toContain('label: "Find your store"');
    expect(web.feed).not.toContain("Enter a store code");
    expect(web.feed).toContain('href: "/nights?tab=nearby"');
    expect(web.feed).not.toContain("PlanVisitButton");
    expect(web.feed).toContain(
      "Follow the store you play at and its events show up here, with who is going and who has the cards you want.",
    );
  });
});

describe("Find the store I'm in, on the website", () => {
  it("asks the browser only on the tap", () => {
    expect(web.find).toContain("{FIND_MY_STORE}");
    expect(web.find).toContain("onClick={find}");
    const calls =
      web.find.split("navigator.geolocation.getCurrentPosition(").length - 1;
    expect(calls).toBe(1);
    const handler = web.find.slice(
      web.find.indexOf("const find = () => {"),
      web.find.indexOf("if (found) return null;"),
    );
    expect(handler).toContain("navigator.geolocation.getCurrentPosition(");
    expect(web.find).not.toContain("useEffect");
    /* The banner looks by itself only with permission already given,
       so opening Rooms never raises the browser's prompt. */
    const banner = read("src/components/stores/store-banner.tsx");
    const look = banner.slice(banner.indexOf('.query({ name: "geolocation" })'));
    expect(look.indexOf('status.state !== "granted"')).toBeGreaterThan(0);
    expect(look.indexOf('status.state !== "granted"')).toBeLessThan(
      look.indexOf("navigator.geolocation.getCurrentPosition("),
    );
  });

  it("hands a found store to the banner, which never joins on its own", () => {
    expect(web.find).toContain(
      "storeHereAction(position.coords.latitude, position.coords.longitude)",
    );
    expect(web.find).toContain("setFound({");
    const banner = read("src/components/stores/store-banner.tsx");
    expect(banner).toContain("{store.storeName}");
    expect(banner).not.toContain("youreAtLine");
    expect(banner).toContain("href={`/e/${store.code}?here=1`}");
    /* No X (2026-12-26): one quiet row, no close button on any screen. */
    expect(banner).not.toContain("aria-label={NOT_NOW}");
    for (const source of [web.find, banner]) {
      expect(source).not.toContain("router");
      expect(source).not.toContain("location.assign");
    }
  });

  it("says why when nothing is found or location is off", () => {
    expect(web.find).toContain("setLine(NO_STORE_HERE)");
    expect(web.find).toContain("setLine(LOCATION_DENIED)");
  });
});

describe("the store console", () => {
  it("sets the store's pin from the browser, on a tap, with high accuracy", () => {
    expect(web.location).toContain('"use client"');
    expect(web.location).toContain("saveStoreLocationAction(");
    expect(web.location).toContain("enableHighAccuracy: true");
    /* The console's words by default; the setup wizard passes its own
       title, line and button words for the same button (2026-12-25). */
    expect(web.location).toContain("label = SET_STORE_LOCATION");
    expect(web.location).toContain("hint = STORE_LOCATION_HINT");
    expect(web.location).toContain("STORE_LOCATION_SAVED");
    expect(web.location).toContain('title = "Location"');
    expect(web.settings).toContain("<StoreLocationButton storeId={store.id} />");
  });

  it("labels a day room as opened by players", () => {
    expect(web.eventList).toContain(
      'export const DAY_EVENT_LABEL = "Open trading, opened by players";',
    );
    expect(web.eventList).toContain('event.kind === "day" && (');
    expect(web.eventPage).toContain("{DAY_EVENT_LABEL}");
  });

  it("gives a day room no status, edit or cancel controls", () => {
    const status = web.eventPage.slice(
      web.eventPage.indexOf('event.kind === "day" ? ('),
      web.eventPage.indexOf("<EventStatusControls"),
    );
    expect(status).toContain("{DAY_EVENT_LABEL}");
    expect(status).not.toContain("<WalkInSession");
    expect(web.eventPage).toContain('const scheduled = event.kind === "scheduled";');
    expect(web.eventPage).toContain(
      "const editable = scheduled && !event.cancelled_at;",
    );
    /* A closed day room folds into history, as a walk-in session does. */
    expect(web.eventsPage).toContain(
      '(event.kind === "walk_in" || event.kind === "day") && event.status === "closed"',
    );
  });
});

describe("no here now on a player's screen", () => {
  /* The console (src/components/events/room-roster.tsx, event-list.tsx,
     walk-in-session.tsx) and the admin page keep the count: a store
     wants to know who is in the building. */
  const consoleOnly = new Set([
    "src/components/events/room-roster.tsx",
    "src/components/events/event-list.tsx",
    "src/components/events/walk-in-session.tsx",
  ]);

  function walk(dir: string): string[] {
    return readdirSync(join(root, dir)).flatMap((name) => {
      const path = `${dir}/${name}`;
      if (statSync(join(root, path)).isDirectory()) return walk(path);
      return path.endsWith(".tsx") ? [path] : [];
    });
  }

  it("draws no hereNow and no 'here now' count in player components", () => {
    const files = [
      ...walk("src/components").filter((path) => !consoleOnly.has(path)),
      "src/app/e/[code]/page.tsx",
      "src/app/nights/page.tsx",
      "src/app/s/[storeId]/page.tsx",
    ];
    for (const file of files) {
      const source = spoken(read(file));
      expect(source, file).not.toContain("hereNow");
      expect(source, file).not.toMatch(/\}\s*here now/);
    }
  });

  it("still says how many are going on the Night card and header", () => {
    expect(read("src/components/nights/night-card.tsx")).toContain(
      "playersLine(night.goingCount)",
    );
    expect(read("src/components/events/night-header.tsx")).toContain(
      "playersLine(line.goingCount)",
    );
  });
});
