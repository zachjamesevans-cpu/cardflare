import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import { matchedFirst } from "@/lib/events/matched-first";

/**
 * The room's top, simplified (2026-12-24). The founder: "so much info
 * up top! how can we simplify?" Two header lines (the store, then the
 * night's name, the players and one clock), game chips without counts,
 * no match banner, matched players first, and Open to trades on your
 * own row. Both platforms, same words, same order.
 */
const ROOT = resolve(import.meta.dirname, "../..");
const read = (path: string) => readFileSync(resolve(ROOT, path), "utf8");

const webHeader = read("src/components/events/night-header.tsx");
const webDoor = read("src/components/events/room-door.tsx");
const webClock = read("src/components/events/room-clock.tsx");
const webTimers = read("src/components/event-hub/room-timers.tsx");
const webChips = read("src/components/events/board-game-chips.tsx");
const appHeader = read("mobile/src/night-header.tsx");
const appTimers = read("mobile/src/room-timers.tsx");
const appChips = read("mobile/src/board-game-chips.tsx");
const appScreen = read("mobile/src/screens/room.tsx");
const webBoard = read("src/components/lists/list-entries.tsx");
const webFold = read("src/components/lists/your-flares-fold.tsx");

describe("the room header", () => {
  it("is the store as the title, with the round controls, and no Follow chip", () => {
    const room = webHeader.slice(webHeader.indexOf("export function RoomHeader"));
    expect(room).toContain("href={`/s/${storeId}`}");
    expect(room).toContain("text-xl font-bold");
    expect(room).toContain('<VerifiedMark className="size-4 shrink-0" />');
    expect(room).toContain('label="Timer remote"');
    expect(room).toContain("<RoomHelpButton />");
    expect(room.slice(0, room.indexOf("function RoundLink"))).not.toContain(
      "FollowStoreButton",
    );
    /* The app's store name is the navigation title (2026-12-25), so
       its in-room header draws no name of its own. */
    const appRoom = appHeader.slice(
      appHeader.indexOf("if (inRoom) {"),
      appHeader.indexOf("return (\n    <View style={{ gap: spacing(1.5) }}>"),
    );
    expect(appRoom).not.toContain("{storeName}");
    expect(appScreen).toContain("navigation.setOptions({ title: titleStore });");
    expect(appScreen).toContain("const titleStore = state?.room?.storeName ?? null;");
  });

  it("says one line under the title: the players, then the clock, no night name", () => {
    /* "7 players · One Piece R3 · 31:13" (2026-12-25). */
    const room = webHeader.slice(webHeader.indexOf("export function RoomHeader"));
    const line = room.slice(room.indexOf("{going}"));
    expect(line.indexOf("{players}")).toBeLessThan(line.indexOf("{clock}"));
    expect(room.slice(0, room.indexOf("function RoundLink"))).not.toContain("named");
    const appRoom = appHeader.slice(appHeader.indexOf("if (inRoom) {"));
    expect(appRoom.slice(0, appRoom.indexOf("{clock}"))).toContain(
      "{playersLine(playersCount)}",
    );
    expect(appHeader).not.toContain("const named =");
  });

  it("is drawn by both the scheduled header and the walk-in door", () => {
    expect(webHeader).toMatch(/if \(inRoom\) \{\s*return \(\s*<RoomHeader/);
    expect(webHeader).toContain("{playersLine(roomCount ?? line?.goingCount ?? 0)}");
    /* The Going chip only for somebody not yet going or seated. */
    expect(webHeader).toContain("roomCount === null && line && !line.youGoing ? (");
    /* The walk-in door's players count still opens who is here and the
       leave form (EventLobby), on line two rather than a line of its own. */
    expect(webDoor).toMatch(
      /if \(inRoom\) \{\s*return \(\s*<RoomHeader[\s\S]*?<EventLobby/,
    );
  });
});

describe("the room clock", () => {
  it("is one line: your game's clock or the first, game, round, the digits", () => {
    for (const source of [webClock, appTimers]) {
      expect(source).toContain(
        "timers.find((timer) => timer.game === prefer) ?? timers[0]",
      );
      expect(source).toContain('{wire.round !== null ? ` R${wire.round}` : ""}');
    }
    expect(webClock).toContain("font-bold tabular-nums");
    expect(webClock).toContain('reading.atTime ? "text-danger" : "text-text-primary"');
  });

  it("opens every clock with a chevron when there is more than one", () => {
    expect(webClock).toContain("const many = timers.length > 1;");
    expect(webClock).toContain("aria-expanded={open}");
    expect(webClock).toContain("<ChevronDown");
    expect(webClock).toMatch(
      /export function RoomClocksCard\(\)[\s\S]*?<RoomTimersCard timers=\{clocks\.timers\} now=\{clocks\.now\} \/>/,
    );
  });

  it("polls and ticks with the card's own reading", () => {
    expect(webClock).toContain("useRoomTimers(initial, code)");
    expect(webTimers).toContain("export function useRoomTimers(");
    expect(webTimers).toContain("roomTimersAction(code)");
    expect(webTimers).toContain("setInterval(poll, 12_000)");
  });
});

describe("the game chips", () => {
  it("say the game and All, with no counts, on both platforms", () => {
    for (const source of [webChips, appChips]) {
      expect(source).toContain("label: gameShortName(entry.game),");
      expect(source).toContain("{ key: ALL_GAMES, label: ALL_GAMES_LABEL }");
      expect(source).not.toContain("entry.count}");
    }
  });
});

describe("the board's order", () => {
  const group = (playerSessionId: string, ids: string[]) => ({
    playerSessionId,
    entries: ids.map((id) => ({ id })),
  });

  it("puts you first, then the most cards that ring for you, then the board's order", () => {
    const groups = [
      group("a", ["a1"]),
      group("b", ["b1", "b2"]),
      group("you", ["y1", "y2"]),
      group("c", ["c1", "c2", "c3"]),
      group("d", ["d1"]),
    ];
    const rings = new Set(["b1", "c1", "c2", "d1", "y1", "y2"]);
    expect(matchedFirst(groups, "you", rings).map((g) => g.playerSessionId)).toEqual([
      "you",
      "c",
      "b",
      "d",
      "a",
    ]);
  });

  it("keeps the order when nothing rings", () => {
    const groups = [group("a", ["1"]), group("b", ["2"]), group("c", ["3"])];
    expect(matchedFirst(groups, "x", new Set()).map((g) => g.playerSessionId)).toEqual([
      "a",
      "b",
      "c",
    ]);
  });
});

/*
 * The trade room, decluttered (2026-12-25, from the design audit). Your
 * own section is one row; other people are a name and their cards; the
 * cards are bigger, captionless, and a match is a lime trade mark in the
 * corner instead of a thick outline. Both platforms.
 */
describe("the trade room, decluttered", () => {
  it("folds your own section into one row with a chevron, no pill and no Hide", () => {
    expect(webFold).toContain("{yourRowLine(count, openToTrades)}");
    expect(appScreen).toContain("const line = yourRowLine(count, openToTrades);");
    expect(appScreen).not.toContain("YourFlaresRow");
    expect(appScreen).not.toContain("HIDE_YOUR_FLARES");
  });

  it("draws nobody else's Open to trades line or card count in the room", () => {
    expect(webBoard).toContain(
      "const alsoOpen = !yourFold && openIds.has(group.playerSessionId);",
    );
    expect(appScreen).not.toContain("<OpenToTradesTag");
    expect(appScreen).not.toMatch(/group\.flares\.length === 1 \? "card" : "cards"/);
  });

  it("fits four cards across the rail with no caption under them", () => {
    expect(webBoard).toContain("w-[calc((100%-1.5rem)/4)]");
    expect(read("src/components/lists/section-fold.tsx")).toContain(
      "w-[calc((100%-1.5rem)/4)]",
    );
    expect(appScreen).toContain(
      "const tileWidth = Math.floor((railWidth - 3 * spacing(2)) / 4);",
    );
    expect(appScreen).not.toContain("styles.tileName");
    expect(webBoard).not.toContain("min-h-[14px] truncate text-[11px]");
  });

  it("marks a matching card with the lime trade mark, not an outline", () => {
    expect(webBoard).toContain("<MatchMark match={match ?? null} />");
    expect(webBoard).not.toContain("ring-[3px] ring-accent");
    expect(appScreen).toContain("<MatchMark match={flare.match ?? null} />");
    expect(appScreen).not.toContain('"package-variant-closed-check"');
  });
});
