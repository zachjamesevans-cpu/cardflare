import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import { ROOM_HELP_LINES } from "@/lib/events/room-help-copy";
import { MAX_FLARES } from "@/lib/lists/schema";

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

  it("names the board's real cap", () => {
    expect(ROOM_HELP_LINES.join(" ")).toContain(
      `holds ${MAX_FLARES} Flares per player`,
    );
  });

  it("opens the help sheet from the top of the room, on both", () => {
    expect(read("mobile/src/screens/room.tsx")).toContain("label={ROOM_HELP_LABEL}");
    expect(read("mobile/src/tournament-help.tsx")).toContain("ROOM_HELP_LINES.map(");
    for (const path of [
      "src/components/events/night-header.tsx",
      "src/components/events/room-door.tsx",
    ]) {
      expect(read(path), path).toContain("<RoomHelpButton from={helpFrom} />");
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
