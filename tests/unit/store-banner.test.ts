import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import { checkedInChip } from "@/lib/stores/check-in-copy";
import {
  OPEN_TRADE_ROOM,
  PEEK_EMPTY,
  roomPeekLine,
} from "@/lib/events/store-day-rules";

/**
 * The store banner (2026-11-29). The founder, at a store: the old one
 * "lookedl ike 'you're at dragon's... not now join this room' with a
 * random check in button just below that", then "if you're there and
 * you open the app, it should just give you the embers", and "i do like
 * the idea of it still having that banner at the top when you're at a
 * store so you can see the trade room of people's flares ... seeing the
 * timers in the trade room in app, and the flares of what people are
 * looking for."
 */

const read = (path: string) =>
  readFileSync(resolve(import.meta.dirname, "../..", path), "utf8");
const app = read("mobile/src/youre-here.tsx");
const web = read("src/components/stores/store-banner.tsx");

describe("the words", () => {
  it("says what is in the room, with no head count", () => {
    expect(roomPeekLine(12)).toBe("Looking for · 12 Flares");
    expect(roomPeekLine(1)).toBe("Looking for · 1 Flare");
    expect(roomPeekLine(0)).toBe(PEEK_EMPTY);
    expect(OPEN_TRADE_ROOM).toBe("Open trade room");
  });

  it("says what the day's check-in paid", () => {
    expect(checkedInChip(1)).toBe("+1 Ember");
    expect(checkedInChip(5)).toBe("+5 Embers");
    expect(checkedInChip(0)).toBe("Checked in");
  });

  it("is word for word the same in the app", () => {
    expect(read("mobile/src/check-in-copy.ts")).toBe(
      read("src/lib/stores/check-in-copy.ts"),
    );
    const tail = (source: string) =>
      source.slice(
        source.indexOf("export const OPEN_TRADE_ROOM"),
        source.indexOf("export const NOT_NOW"),
      );
    expect(tail(read("mobile/src/store-day-copy.ts"))).toBe(
      tail(read("src/lib/events/store-day-rules.ts")),
    );
  });
});

describe("being there is the check-in", () => {
  it("has no Check in button on either platform", () => {
    for (const source of [app, web]) {
      expect(source).not.toContain("CHECK_IN}");
      expect(source).not.toContain("Check in at a store");
    }
  });

  it("checks in from the same look that found the store", () => {
    const check = app.slice(app.indexOf("export async function checkStoreHere("));
    expect(check.slice(0, check.indexOf("\n}\n"))).toContain(
      "await checkInAt(position);",
    );
    expect(web).toContain("checkInAction(found.latitude, found.longitude)");
  });

  it("is silent when it cannot pay: no error line to show", () => {
    const at = app.slice(app.indexOf("async function checkInAt("));
    expect(at.slice(0, at.indexOf("\n}\n"))).not.toContain("setNote");
    expect(app).not.toContain("Could not reach cardflare");
    expect(web).not.toContain("Could not reach cardflare");
  });

  it("plays the small burst on the chip, not the full screen", () => {
    expect(app).toContain("<EmberChip");
    expect(app).not.toContain("<EmberBurst");
    expect(read("mobile/src/ember-burst.tsx")).toContain("const CHIP_SPARKS = 8;");
    expect(web).toContain("const CHIP_SPARKS = 8;");
  });
});

describe("a look into the trade room", () => {
  it("shows the clocks and the cards people are looking for, on both", () => {
    for (const source of [app, web]) {
      expect(source).toContain("readRoomTimer(wire, now)");
      expect(source).toContain("roomPeekLine(");
      /* Open, or Join when "Automatically join trade rooms" is off. */
      expect(source).toContain("{door}");
      expect(source).toMatch(
        /const door =\s*\w+ && !\w+\.inRoom \? JOIN_TRADE_ROOM : OPEN_TRADE_ROOM;/,
      );
    }
    const peek = read("src/lib/stores/store-peek.ts");
    expect(peek).toContain("[...byIntent(yoursFirst), ...byIntent(rest)]");
    expect(peek).not.toContain("hereNow");
    expect(peek).not.toContain("enterRoomByCode");
  });

  it("refreshes while it shows, every twenty seconds", () => {
    expect(app).toContain("const PEEK_EVERY_MS = 20_000;");
    expect(web).toContain("const PEEK_EVERY_MS = 20_000;");
    expect(read("mobile/src/api.ts")).toContain("/api/v1/stores/peek?store=");
  });
});
