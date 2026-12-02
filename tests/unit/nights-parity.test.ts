import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

import * as webCopy from "@/lib/events/going-copy";

/**
 * Nights, on both platforms, in the same round.
 *
 * The founder (2026-10-03): "What if, you just say you're going to an
 * event. Or a tournament night. That room stays 'open' and anyone can
 * go into there and see who is looking for which cards before the
 * tournament or event starts." And on the dock: "Trying to keep our
 * tabs to our 'hero's'." Room's slot becomes Nights.
 *
 * His standing instruction is that every change ships to the website
 * and the app alike: same sections, same wording, same buttons, same
 * order. This reads both sources and holds the words and the dock to
 * one another, so a platform cannot drift quietly the way the Feed
 * once did. Whether either one looks right is the visual pass.
 */

const read = (path: string) =>
  readFileSync(resolve(import.meta.dirname, "../..", path), "utf8");

const appCopySource = read("mobile/src/going-copy.ts");
const webCopySource = read("src/lib/events/going-copy.ts");

const webDock = read("src/components/players/player-tabs.tsx");
const appRoot = read("mobile/App.tsx");

const webNights = read("src/components/nights/night-list.tsx");
const webNightCard = read("src/components/nights/night-card.tsx");
const webCodeSheet = read("src/components/nights/code-sheet.tsx");
const webNightsPage = read("src/app/nights/page.tsx");
const appNights = read("mobile/src/screens/nights.tsx");

const webButton = read("src/components/nights/going-button.tsx");
const appButton = read("mobile/src/going-button.tsx");

const webRoom = read("src/app/e/[code]/page.tsx");
const webPreStart = read("src/components/events/pre-start-room.tsx");
const webNightHeader = read("src/components/events/night-header.tsx");
const appRoom = read("mobile/src/screens/room.tsx");

const webFeedItems = read("src/components/feed/feed-items.tsx");
const appHome = read("mobile/src/screens/home.tsx");

const webStore = read("src/app/s/[storeId]/page.tsx");
const appStore = read("mobile/src/screens/store-profile.tsx");

const webEventList = read("src/components/events/event-list.tsx");
const webEarlyPicker = read("src/components/events/early-board-picker.tsx");

/** The exact strings the brief pins, by the constant that carries each. */
const PINNED = {
  GOING: "Going",
  YOURE_GOING: "You're going",
  PRE_START_PITCH:
    "See who's going and what they're hunting. Say you're going and your Flares and trade binders join the board.",
  YOURE_ON_THE_BOARD: "You're going. Your Flares are on the board.",
  NO_NIGHTS: "No nights near you yet. Follow a store to see its nights here.",
  SCAN_OR_CODE: "Scan or enter a code",
  /* Who's going (2026-12-01): tap "{n} going". */
  WHOS_GOING: "Who's going",
  NO_TRADE_BINDER: "No trade binder",
  SIGN_IN_TO_SEE_GOING: "Sign in to see who's going and what they're bringing.",
  NOBODY_GOING_YET: "Nobody's said they're going yet.",
  GOING_LOCKED:
    "Only people going can see who else is. Say you'll be there to see the list.",
} as const;

/** Every `export const NAME = "..."` in a copy file, strings only. */
function constants(source: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const match of source.matchAll(/export const (\w+) =\s*"((?:[^"\\]|\\.)*)";/g)) {
    out[match[1]!] = match[2]!;
  }
  return out;
}

/** The app's goingLine, run as written, so its three forms are tested and not just read. */
function appGoingLine(): (n: number) => string {
  const match = appCopySource.match(
    /export function goingLine\(n: number\): string \{([\s\S]*?)\n\}/,
  );
  if (!match) throw new Error("mobile/src/going-copy.ts has no goingLine");
  return new Function("n", match[1]!) as (n: number) => string;
}

describe("the words around Going", () => {
  it("are the pinned strings on the website", () => {
    expect(constants(webCopySource)).toEqual(PINNED);
    expect(webCopy.GOING).toBe(PINNED.GOING);
    expect(webCopy.YOURE_GOING).toBe(PINNED.YOURE_GOING);
    expect(webCopy.PRE_START_PITCH).toBe(PINNED.PRE_START_PITCH);
    expect(webCopy.YOURE_ON_THE_BOARD).toBe(PINNED.YOURE_ON_THE_BOARD);
    expect(webCopy.NO_NIGHTS).toBe(PINNED.NO_NIGHTS);
    expect(webCopy.SCAN_OR_CODE).toBe(PINNED.SCAN_OR_CODE);
  });

  it("are the pinned strings in the app, word for word", () => {
    expect(constants(appCopySource)).toEqual(PINNED);
  });

  it("count the roster the same way on both", () => {
    const app = appGoingLine();
    for (const [n, line] of [
      [0, "Nobody going yet"],
      [1, "1 going"],
      [2, "2 going"],
      [17, "17 going"],
    ] as const) {
      expect(webCopy.goingLine(n)).toBe(line);
      expect(app(n)).toBe(line);
    }
  });

  it("have no em dash anywhere in them", () => {
    const emDash = String.fromCharCode(0x2014);
    for (const value of Object.values(PINNED)) expect(value).not.toContain(emDash);
    expect(webCopySource).not.toContain(emDash);
    expect(appCopySource).not.toContain(emDash);
  });
});

describe("the dock", () => {
  it("gives Rooms' slot to Nearby on the website, as the app did", () => {
    /* 2026-10-11: Nearby took the second slot; the founder, "i really
       dont think the nights tab will be used as much". The Rooms page
       stays at /nights so links keep working, with no slot in the bar. */
    expect(webDock).toContain('{ href: "/nearby", label: "Nearby", icon: MapPin }');
    expect(webDock).not.toContain('label: "Rooms"');
    expect(webDock).not.toContain('label: "Room"');
    expect(webDock).not.toContain('label: "Nights"');
    expect(webDock).not.toContain('href: "/nights"');
    expect(appRoot).toContain('tabBarLabel: "Nearby"');
  });

  it("keeps Nearby lit in a room and at the code door, and nothing lit on /nights", () => {
    /* Nearby's top left is the door into a room on both platforms. The
       app's Rooms screen has no slot, so no tab is lit there either. */
    expect(webDock).toContain(
      'label === "Nearby" && (pathname.startsWith("/e/") || pathname === "/room")',
    );
    expect(webDock).not.toMatch(/pathname[^\n]*\/nights/);
  });

  it("gives Room's slot to Nights in the app, calendar idle and filled focused", () => {
    expect(appRoot).toContain('name="Nights"');
    expect(appRoot).toContain('tabBarLabel: "Events"');
    expect(appRoot).not.toMatch(/<Tab\.Screen\s+name="Room"/);
    expect(appRoot).toContain(
      'Nights: { idle: "storefront-outline", focused: "storefront" }',
    );
  });

  it("keeps the old Room reachable from Nights on both", () => {
    /* Website: the QR icon's sheet links to /room. App: the Room
       stack screen, pushed. Nights round 2 moved the big button into
       the small icon; the label is the same words. */
    expect(webNights).toContain("<CodeSheet />");
    expect(webCodeSheet).toContain('href="/room"');
    expect(webCodeSheet).toContain("SCAN_OR_CODE");
    expect(appNights).toContain("SCAN_OR_CODE");
    expect(appRoot).toMatch(/<Stack\.Screen\s+name="Room"/);
  });
});

describe("the Nights screen", () => {
  it("is headed Nights on both", () => {
    expect(webNights).toContain(">Events</h2>");
    expect(webNightsPage).toContain('title="Events"');
    expect(appRoot).toContain('title: "Events"');
  });

  it("draws the same three tabs in the same order on both", () => {
    /* Nights round 2: the three sections became Going | Nearby | Past.
       tests/unit/nights2-parity.test.ts pins the words and the order
       in the copy file; this holds both screens to drawing from it. */
    expect(webNights).toContain(
      'NIGHT_TAB_ORDER: NightTab[] = ["going", "nearby", "past"]',
    );
    expect(webNights).toContain("<NightsTabs");
    expect(appNights).toContain("NIGHT_TABS[tab]");
    for (const source of [webNights, appNights]) {
      expect(source).not.toContain('"Live now"');
      expect(source).not.toContain('"Coming up"');
    }
  });

  it("says the same thing when there is nothing to show", () => {
    expect(webNights).toContain("NO_NIGHTS");
    expect(appNights).toContain("NO_NIGHTS");
    /* With a way to Nearby. The link is the old filter's address, which
       the Feed page sends on to /nearby. */
    expect(webNights).toContain('href="/feed?tab=nearby"');
    expect(read("src/app/feed/page.tsx")).toContain(
      'if (tab === "nearby") redirect("/nearby");',
    );
  });

  it("counts the roster through playersLine on both", () => {
    /* Nights round 2: the card's one line says "{n} players" itself,
       and the Going chip beside it carries no count of its own. */
    expect(webNightCard).toContain("playersLine(");
    expect(webNightCard).toContain("<GoingButton");
    expect(webNightCard).toContain("compact");
    expect(appNights).toContain("playersLine(");
    expect(appNights).toContain("<GoingButton");
  });
});

describe("the Going button", () => {
  it("is one client component on the website, and one in the app", () => {
    expect(webButton).toMatch(/^"use client";/);
    expect(webButton).toContain("export function GoingButton(");
    expect(appButton).toContain("export function GoingButton(");
  });

  it("says Going off and You're going on, with the check, on both", () => {
    for (const source of [webButton, appButton]) {
      expect(source).toContain("GOING");
      expect(source).toContain("YOURE_GOING");
      expect(source).toContain("goingLine(");
      /* On: the secondary style with the check. Off: primary. */
      expect(source).toMatch(/Check|checkmark/);
    }
    expect(webButton).toContain('going ? "secondary" : "primary"');
  });

  it("sends a signed-out viewer to sign in and back, on the website", () => {
    expect(webButton).toContain("/login?next=");
  });

  it("is used everywhere a night is drawn", () => {
    expect(webNightCard).toContain("<GoingButton");
    /* On the night page it lives on the header line (Nights round 2). */
    expect(webNightHeader).toContain("<GoingButton");
    expect(webRoom).toContain("<NightHeader");
    expect(webFeedItems).toContain("<GoingButton");
    expect(webStore).toContain("<NightGoing");
    expect(appNights).toContain("<GoingButton");
    /* Nights round 2: the app's room draws its header from
       mobile/src/night-header.tsx, which holds the button. */
    expect(appRoom).toContain("<NightHeader");
    expect(read("mobile/src/night-header.tsx")).toContain("<GoingButton");
    expect(appHome).toContain("<GoingButton");
    expect(appStore).toContain("<NightGoing");
  });
});

describe("the room before its night", () => {
  it("no longer pitches in a card: the RSVP is the header line (Nights round 2)", () => {
    /* The founder: "REMOVE REPEATED INFORMATION." The pitch card and
       the roster card are gone from the website's night page; the
       Going chip sits on the header line and the roster is "Players
       going", lower down. tests/unit/nights2-parity.test.ts pins the
       app's header the same way. */
    expect(webPreStart).not.toContain("PRE_START_PITCH");
    expect(webPreStart).not.toContain("YOURE_ON_THE_BOARD");
    expect(webRoom).not.toContain("<PreStartCard");
    expect(webRoom).not.toContain("<NightRosterCard");
    expect(webRoom).not.toContain("<PreStartRoom");
  });

  it("draws the board read-only for a viewer without a seat, on the website", () => {
    expect(webRoom).toContain("<ReadOnlyBoard");
    expect(webPreStart).toContain("export function ReadOnlyBoard(");
    expect(webRoom).toContain("const readable = boardReadable(phase);");
    expect(webRoom).toContain("<PlayersGoing");
  });

  it("polls by phase: none upcoming, a minute early, twelve seconds live", () => {
    expect(webRoom).toContain(
      'phase === "live" ? 12_000 : phase === "early" ? 60_000 : null',
    );
    expect(webRoom).toContain("<RoomTicker intervalMs={tickerMs} />");
    expect(appRoom).toContain("60_000");
    expect(appRoom).toContain("12_000");
  });

  it("draws the one-line early banner for the early phase", () => {
    expect(webRoom).toContain('{phase === "early" && <EarlyBanner />}');
    expect(webRoom).not.toContain("This board is open early");
  });
});

describe("the console", () => {
  it("counts a night that has not started as going", () => {
    expect(webEventList).toContain('event.status === "draft"');
    expect(webEventList).toContain("goingLine(attendance.total)");
  });

  it("tells the store what the early window does and does not gate", () => {
    expect(webEarlyPicker).toContain(
      "Players can say they're going from the moment a night is posted; this is when locals who follow you get the reminder.",
    );
  });
});
