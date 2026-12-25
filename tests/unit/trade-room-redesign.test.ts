import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import {
  activeFlaresLine,
  matchesTab,
  moreClocks,
  mutualHeadline,
  playerMatchLine,
  roomPresenceLine,
  sideLabel,
  theyHaveHeadline,
  theyWantHeadline,
  youHoldLine,
  yourStatusLine,
} from "@/lib/events/trade-room-copy";
import { matchInsight, presenceLine } from "@/lib/stores/store-page-copy";

const read = (path: string) => readFileSync(path, "utf8");

/* The app's demo module, loaded by a path TypeScript does not follow:
   pulling mobile/ into the website's program swaps in React Native's
   globals (FormData among them) and breaks the web's typecheck. */
const DEMO_EVENTS = "../../mobile/src/demo/demo-events";
type DemoEvents = {
  demoRoomMatches: () => {
    mutual: {
      player: { playerId: string; displayName: string };
      theyWant: { name: string }[];
      youWant: { name: string }[];
    }[];
    theyHave: { player: { playerId: string; displayName: string } }[];
    theyWant: { player: { playerId: string; displayName: string } }[];
  };
  demoRoom: (
    code: string,
  ) => { flares?: { id: string; playerSessionId: string; cardName: string }[] } | null;
  demoTakeDown: (code: string, flareId: string) => boolean;
};
const loadDemo = () => import(/* @vite-ignore */ DEMO_EVENTS) as Promise<DemoEvents>;

/*
 * The store and trade room redesign (2026-12-24): "Who should I trade
 * with while I'm here?" The room is drawn around the people and their
 * cards, with matches a tap away.
 */
describe("the trade room's words", () => {
  it("are one file on both platforms", () => {
    expect(read("mobile/src/trade-room-copy.ts")).toBe(
      read("src/lib/events/trade-room-copy.ts"),
    );
  });

  it("say who is here and how many Flares, leaving out a zero", () => {
    expect(roomPresenceLine(5, 14)).toBe("5 players here · 14 active Flares");
    expect(roomPresenceLine(1, 1)).toBe("1 player here · 1 active Flare");
    expect(roomPresenceLine(0, 3)).toBe("3 active Flares");
    expect(roomPresenceLine(0, 0)).toBeNull();
  });

  it("make your own status a fact about you, not a filter", () => {
    expect(yourStatusLine(true)).toBe("You're open to trades");
    expect(yourStatusLine(false)).toBe("You're just browsing");
    expect(activeFlaresLine(3)).toBe("3 active Flares");
    expect(activeFlaresLine(0)).toBe("No Flares up");
  });

  it("label each side in words, not just a colour", () => {
    expect(sideLabel("want", 3)).toBe("Looking for · 3");
    expect(sideLabel("showcase", 1)).toBe("Offering · 1");
    expect(youHoldLine(2)).toBe("You have 2 of these");
    expect(youHoldLine(0)).toBeNull();
    expect(playerMatchLine(1)).toBe("1 match with you");
  });

  it("never claim two cards are worth the same", () => {
    const lines = [
      mutualHeadline("Kaito"),
      theyWantHeadline("Kaito", "Shanks"),
      theyHaveHeadline("Maya", true),
      theyHaveHeadline("Maya", false),
    ];
    expect(lines).toEqual([
      "You and Kaito have a potential trade",
      "Kaito is looking for your Shanks",
      "Maya is offering a card you want",
      "Maya has a card you want",
    ]);
    for (const line of lines) expect(line).not.toMatch(/fair|equal|worth|value/i);
  });

  it("count the switch and the folded clocks", () => {
    expect(matchesTab(3)).toBe("Matches · 3");
    expect(matchesTab(0)).toBe("Matches");
    expect(moreClocks(1)).toBe("1 more clock");
    expect(moreClocks(2)).toBe("2 more clocks");
  });
});

describe("the store page's live preview", () => {
  it("leaves the headcount out when it is not known (from away)", () => {
    expect(presenceLine(null, 14)).toBe("14 active Flares");
    expect(presenceLine(5, 14)).toBe("5 players here · 14 active Flares");
  });

  it("says the single most useful thing about you", () => {
    expect(
      matchInsight({
        mutual: 2,
        theyWantYours: 3,
        theyHaveYourWants: 1,
        friendsHere: 4,
      }),
    ).toBe("You have 2 potential trades here");
    expect(
      matchInsight({
        mutual: 0,
        theyWantYours: 3,
        theyHaveYourWants: 1,
        friendsHere: 0,
      }),
    ).toBe("You have 3 cards players here want");
    expect(
      matchInsight({
        mutual: 0,
        theyWantYours: 0,
        theyHaveYourWants: 2,
        friendsHere: 0,
      }),
    ).toBe("2 cards you want are here");
    expect(
      matchInsight({
        mutual: 0,
        theyWantYours: 0,
        theyHaveYourWants: 0,
        friendsHere: 0,
      }),
    ).toBeNull();
  });

  it("asks for people only for someone checked in at the store", () => {
    const parts = read("mobile/src/store-parts.tsx");
    expect(parts).toContain("getStorePeek(store.storeId, code, true)");
    expect(parts).toMatch(/if \(here\) \{\s*const room = await getRoom\(code\)/);
    expect(parts).toContain("CHECK_IN_TO_SEE");
  });
});

describe("the app's room", () => {
  const room = read("mobile/src/screens/room.tsx");
  const parts = read("mobile/src/room-parts.tsx");

  it("draws the redesigned room while the night is on and you are in it", () => {
    expect(room).toContain("{inRoom && joined ? (");
    for (const piece of [
      "<RoomTopper",
      "<CompactTimers",
      "<PresenceBar",
      "<ModeBar",
      "<PlayerSection",
      "<MatchList",
      "<CardGrid",
    ]) {
      expect(room).toContain(piece);
    }
  });

  it("keeps the offer and manage flows inside the open card", () => {
    expect(room).toContain(
      "onOffer: (message, quantity) => act(() => offerOnFlare(code, f.id, message, quantity))",
    );
    expect(room).toContain("found: () => act(() => removeFlare(code, f.id))");
  });

  it("remembers players or cards on this phone", () => {
    expect(room).toContain('const ROOM_VIEW_KEY = "cf_room_view";');
  });

  it("opens a conversation without writing anything for you", () => {
    expect(room).toContain("openDirectThread(playerId)");
    expect(room).toContain(
      'navigation.navigate("LocalThread", { threadId: result.threadId })',
    );
  });

  it("keeps clocks amber, not red, and numbers tabular", () => {
    expect(parts).toContain("colors.warning");
    expect(parts).not.toContain("colors.danger");
    expect(parts).toContain('fontVariant: ["tabular-nums"]');
  });

  it("pages a big room's grid instead of drawing every card", () => {
    expect(parts).toContain("export const GRID_PAGE = 60;");
    expect(parts).toContain("shown.slice(0, limit)");
  });
});

describe("demo matches", () => {
  it("finds the two-way trade and drops it when its card comes down", async () => {
    const events = await loadDemo();
    const before = events.demoRoomMatches();
    expect(before.mutual.map((m) => m.player.displayName)).toEqual(["Kaito"]);
    expect(before.mutual[0].theyWant[0].name).toBe("Shanks");
    expect(before.mutual[0].youWant[0].name).toBe("Portgas.D.Ace");
    expect(before.theyHave.map((m) => m.player.displayName)).toContain("Maya Chen");

    const room = events.demoRoom("DEMOLAIR");
    const yourAce = room?.flares?.find(
      (f) => f.playerSessionId === "demo-session-you" && f.cardName === "Portgas.D.Ace",
    );
    expect(yourAce).toBeDefined();
    events.demoTakeDown("DEMOLAIR", yourAce!.id);
    const after = events.demoRoomMatches();
    expect(after.mutual).toEqual([]);
    expect(after.theyHave.map((m) => m.player.displayName)).not.toContain("Kaito");
  });

  it("never matches your own Flares", async () => {
    const events = await loadDemo();
    const matches = events.demoRoomMatches();
    const players = [...matches.mutual, ...matches.theyHave, ...matches.theyWant].map(
      (m) => m.player.playerId,
    );
    expect(players).not.toContain("demo-you");
  });
});

describe("offers on your own Flares", () => {
  const room = read("mobile/src/screens/room.tsx");
  const parts = read("mobile/src/room-parts.tsx");
  const web = read("src/components/events/flares-at-night.tsx");

  it("says it in the same words on both platforms", () => {
    for (const source of [parts, web]) {
      expect(source).toMatch(/offersHeadline\(offerCount\)/);
      expect(source).toMatch(/takersLine\(flareCount\)/);
      expect(source).toMatch(/SEE_WHO/);
    }
  });

  it("opens Manage on arrival in the app, as the website does", () => {
    expect(room).toMatch(/offeredOnArrival/);
    expect(room).toMatch(/setManageOpen\(true\)/);
    expect(room).toMatch(/<OffersNote/);
  });
});
