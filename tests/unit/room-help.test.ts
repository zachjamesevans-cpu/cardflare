import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import { ROOM_HELP_LINES } from "@/lib/events/room-help-copy";

/**
 * The founder (2026-11-29): "delete all that text under '1 player' ...
 * try to consolidate all of the information of a trade room into that
 * question mark thing at the top."
 */

const read = (path: string) =>
  readFileSync(resolve(import.meta.dirname, "../..", path), "utf8");

describe("the room's ?", () => {
  it("says the same words on both platforms", () => {
    expect(read("mobile/src/room-help-copy.ts")).toBe(
      read("src/lib/events/room-help-copy.ts"),
    );
  });

  /* "this needs to go down to like 20% of this" (2026-11-29). */
  it("is short: four lines on the room, no tournament section", () => {
    expect(ROOM_HELP_LINES).toHaveLength(4);
    for (const line of ROOM_HELP_LINES) {
      expect(line.length, line).toBeLessThanOrEqual(90);
    }
    for (const path of [
      "mobile/src/tournament-help.tsx",
      "src/components/events/room-help.tsx",
    ]) {
      const source = read(path);
      expect(source, path).not.toContain("GAME_TLDRS");
      expect(source, path).not.toContain("TOURNAMENT_HELP");
      expect(source, path).not.toContain("ScrollView");
    }
  });

  it("opens the help sheet from the top of the room, on both", () => {
    expect(read("mobile/src/screens/room.tsx")).toContain("label={ROOM_HELP_LABEL}");
    /* The room's lines are the sheet's default; the store page's Ultra ⓘ
       passes its own (2026-12-01). */
    expect(read("mobile/src/tournament-help.tsx")).toContain(
      "lines = ROOM_HELP_LINES,",
    );
    for (const path of [
      "src/components/events/night-header.tsx",
      "src/components/events/room-door.tsx",
    ]) {
      expect(read(path), path).toContain("<RoomHelpButton />");
    }
  });

  it("leaves no explaining notes in the room itself", () => {
    for (const path of ["mobile/src/screens/room.tsx", "src/app/e/[code]/page.tsx"]) {
      const source = read(path);
      expect(source, path).not.toContain("You were already in this room");
      expect(source, path).not.toContain("of your Flares did not fit");
    }
  });
});
