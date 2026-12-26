import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

/**
 * The app's room while the night is on. The founder (2026-11-15): "When
 * someone scans into a room I feel like it should be dead simple imo.
 * This is so much info." These read the screen and fail if a planning
 * block comes back into the room, or your own Flares unfold by default.
 */
const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");
const room = read("mobile/src/screens/room.tsx");
const header = read("mobile/src/night-header.tsx");

describe("the app's room while the night is on", () => {
  it("decides the view from the shared rule", () => {
    expect(room).toContain('const inRoom = roomViewFor(phase) === "in-room";');
    expect(room).toContain('from "../room-view";');
  });

  it("keeps the header to the store, the name and how many players", () => {
    expect(room).toContain("inRoom={inRoom}");
    expect(room).toContain("youreIn={joined || Boolean(going?.youGoing)}");
    /* No date line in the room. */
    expect(header).toContain("{startsAt && !inRoom ? (");
    /* The Going chip only as the way in for somebody not in yet. */
    expect(header).toMatch(/phase !== "finished" && !\(inRoom && youreIn\)/);
  });

  it("draws no match banner in the room: matched players come first instead", () => {
    /* 2026-12-24, the founder on the room's top: "so much info up
       top! how can we simplify?" */
    expect(room).toMatch(
      /inRoom \?\s*(\/\*[\s\S]*?\*\/\s*)?null : \(\s*<MatchesForYou/,
    );
    expect(room).not.toContain("<RoomMatchLine");
    expect(room).toMatch(
      /return bMine - aMine \|\| ringCount\(b\.entry\[1\]\) - ringCount\(a\.entry\[1\]\) \|\| a\.order - b\.order;/,
    );
    expect(room).toContain("{sortedGroups.map(([sessionId, group], index) => {");
  });

  it("leaves the planning blocks for before the night", () => {
    /* The binders you're bringing and What to bring went (2026-11-29). */
    expect(room).not.toContain("<YourBinders");
    expect(room).not.toContain("<WhatToBring");
    expect(room).toMatch(/\{inRoom \? null : \(\s*<>\s*<PlayersGoing/);
  });

  it("folds your own section to one row, an offer said on the row", () => {
    expect(room).toContain(
      "const [yoursOpen, setYoursOpen] = useState<boolean | null>(null);",
    );
    /* Folded until opened (2026-12-26); an offer is said in the accent. */
    expect(room).toContain("const yoursShown = mine && (yoursOpen ?? false);");
    expect(room).toContain("const offered = yourRowOffers(offers);");
    expect(room).toMatch(/if \(mine && !yoursShown\) \{/);
    expect(room).toContain("const line = yourRowLine(count, openToTrades);");
    /* A row a thumb can hit. */
    expect(room).toMatch(/function YourRow[\s\S]*?minHeight: 44/);
  });

  it("draws the whole board, with no filter", () => {
    expect(room).not.toContain("FlareFilterRow");
    expect(room).toContain("const flares = state.flares ?? [];");
  });
});
