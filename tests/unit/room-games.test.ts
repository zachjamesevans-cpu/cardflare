import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import {
  ALL_GAMES,
  defaultBoardGame,
  gamesOnBoard,
  showsOnBoard,
  yourGamesFrom,
} from "@/lib/events/room-games";

/**
 * The room board opens on your games (2026-11-29). The founder: "as a
 * one piece player, i dont really care to see gundam cards in a room
 * ... if 99% of my flares have only ever been one piece, it should
 * default to only one piece flares. maybe a separate tab for 'all
 * flares'", and "20% is good."
 */

const read = (path: string) =>
  readFileSync(resolve(import.meta.dirname, "../..", path), "utf8");

describe("your games", () => {
  it("are the games that make up at least a fifth of your Flares", () => {
    expect(yourGamesFrom({ "one-piece": 99, gundam: 1 })).toEqual(["one-piece"]);
    expect(yourGamesFrom({ pokemon: 40, "one-piece": 60 })).toEqual([
      "one-piece",
      "pokemon",
    ]);
    expect(yourGamesFrom({ a: 20, b: 80 })).toEqual(["b", "a"]);
    expect(yourGamesFrom({ a: 19, b: 81 })).toEqual(["b"]);
    expect(yourGamesFrom({})).toEqual([]);
  });

  it("are read off posted Flares, with the profile's picks as the fallback", () => {
    const mix = read("src/lib/players/game-mix.ts");
    expect(mix).toContain('.from("flares")');
    expect(mix).toContain("yourGamesFrom(counts)");
    expect(mix).toContain("listPlayerGames(playerId)");
  });
});

describe("the board's chips", () => {
  const board = [
    { game: "one-piece" },
    { game: "one-piece" },
    { game: "gundam" },
    { game: null },
  ];

  it("count each game on the board, most first", () => {
    expect(gamesOnBoard(board)).toEqual([
      { game: "one-piece", count: 2 },
      { game: "gundam", count: 1 },
    ]);
  });

  it("open on your game, fall back to All, and keep a choice while it is here", () => {
    const here = ["one-piece", "gundam"];
    expect(defaultBoardGame(["one-piece"], here, null)).toBe("one-piece");
    expect(defaultBoardGame(["pokemon"], here, null)).toBe(ALL_GAMES);
    expect(defaultBoardGame([], here, null)).toBe(ALL_GAMES);
    expect(defaultBoardGame(["one-piece"], here, "gundam")).toBe("gundam");
    expect(defaultBoardGame(["one-piece"], here, ALL_GAMES)).toBe(ALL_GAMES);
    /* A choice whose game has left the room falls back. */
    expect(defaultBoardGame(["one-piece"], here, "lorcana")).toBe("one-piece");
  });

  it("filter the board by the chip", () => {
    expect(showsOnBoard("gundam", "one-piece")).toBe(false);
    expect(showsOnBoard("one-piece", "one-piece")).toBe(true);
    expect(showsOnBoard(null, ALL_GAMES)).toBe(true);
  });

  it("are the same rule on both platforms, drawn on both", () => {
    expect(read("mobile/src/room-games.ts")).toBe(read("src/lib/events/room-games.ts"));
    expect(read("mobile/src/screens/room.tsx")).toContain("<BoardGameChips");
    expect(read("src/app/e/[code]/page.tsx")).toContain("<BoardGameChips");
    expect(read("src/app/api/v1/rooms/[code]/route.ts")).toContain("yourGames: games,");
  });
});

describe("the rail's edge", () => {
  it("has no half-height fade on either platform", () => {
    expect(read("src/components/lists/rail.tsx")).not.toContain("bg-gradient-to-l");
    expect(read("mobile/src/screens/room.tsx")).not.toContain("LinearGradient");
  });
});

/* "this dropdown is a bit redundant" (2026-11-29): a player's row of cards
   is their section; only your own opens, while somebody has offered. */
describe("a player's section", () => {
  it("opens into the list only for your own Flares with an offer on one", () => {
    const app = read("mobile/src/screens/room.tsx");
    expect(app).toMatch(
      /const canOpen =\s*mine && group\.flares\.some\(\(flare\) => flare\.offers\.length > 0\);/,
    );
    /* Your own row has no header to tap since 2026-12-25: opened, it
       shows the list while somebody has offered, the rail otherwise. */
    expect(app).toContain("const groupOpen = canOpen;");
    const web = read("src/components/lists/list-entries.tsx");
    expect(web).toMatch(
      /const offeredOnYours =\s*isYou && entries\.some\(\(entry\) => \(offers\.get\(entry\.id\) \?\? \[\]\)\.length > 0\);/,
    );
    expect(web).toContain("canOpen={offeredOnYours}");
    expect(web).toContain("{offeredOnYours ? groupStacked : groupRail}");
    expect(read("src/components/lists/group-view.tsx")).toContain("{!canOpen ? (");
  });
});
