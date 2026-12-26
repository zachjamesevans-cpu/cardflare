import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import { checkedInChip } from "@/lib/stores/check-in-copy";
import {
  TRADE_ROOM,
  bannerCheckedIn,
  bannerClock,
  bannerMeta,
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
 *
 * The declutter pass (2026-12-25): one quiet tappable row on charcoal,
 * "● Dragon's Lair ... R3 · 31:56 ›" over "7 players · 22 Flares". No
 * "You're at", no door button, no Embers pill that stays, no dropdown,
 * no lime outline. The whole row opens the trade room.
 */

const read = (path: string) =>
  readFileSync(resolve(import.meta.dirname, "../..", path), "utf8");
const app = read("mobile/src/youre-here.tsx");
const web = read("src/components/stores/store-banner.tsx");

describe("the words", () => {
  it("says the clock, the people and the Flares on one row", () => {
    expect(bannerClock(3, "31:56")).toBe("R3 · 31:56");
    expect(bannerClock(null, "31:56")).toBe("31:56");
    expect(bannerMeta(7, 22)).toBe("7 players · 22 Flares");
    expect(bannerMeta(1, 1)).toBe("1 player · 1 Flare");
    /* No head count for anyone outside the room. */
    expect(bannerMeta(null, 22)).toBe("22 Flares");
    expect(bannerMeta(null, null)).toBe("");
    expect(TRADE_ROOM).toBe("Trade room");
  });

  it("says the check-in briefly, in words", () => {
    expect(bannerCheckedIn(3, 0)).toBe("Checked in · +3 Embers");
    expect(bannerCheckedIn(1, 2)).toBe("Checked in · +3 Embers");
    expect(bannerCheckedIn(1, 0)).toBe("Checked in · +1 Ember");
    expect(bannerCheckedIn(0, 0)).toBeNull();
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
        source.indexOf("export const TRADE_ROOM"),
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

  it("says it for a few seconds, with no pill that stays", () => {
    for (const source of [app, web]) {
      expect(source).not.toContain("<EmberChip");
      expect(source).not.toContain("<EmberBurst");
      expect(source).toContain("bannerCheckedIn(");
      expect(source).toContain("const CHECKED_IN_FOR_MS = 4000;");
    }
  });
});

describe("one quiet row into the trade room", () => {
  it("is one row with the clock and the count, on both", () => {
    for (const source of [app, web]) {
      expect(source).toContain("readRoomTimer(timer, now)");
      expect(source).toContain("bannerClock(timer.round, reading.clock)");
      expect(source).toContain("bannerMeta(");
      expect(source).toContain("{store.storeName}");
      /* What went: the old banner's words and its loud parts. */
      expect(source).not.toContain("youreAtLine");
      expect(source).not.toContain("OPEN_TRADE_ROOM");
      expect(source).not.toContain("JOIN_TRADE_ROOM");
      expect(source).not.toContain("roomPeekLine");
      expect(source).not.toContain("{door}");
      expect(source).not.toContain("useLabFlag");
    }
    expect(app).toContain('name="chevron-forward"');
    expect(web).toContain("<ChevronRight");
    /* Charcoal, no lime outline. */
    expect(app).not.toContain("borderColor: colors.accent");
    expect(app).toContain("backgroundColor: colors.surface");
    expect(web).not.toContain("border-accent");
    expect(web).toContain("bg-surface");
    /* The whole row is the door. */
    expect(app).toContain("onPress={() => void joinTheRoom()}");
    expect(web).toContain("href={`/e/${store.code}?here=1`}");
  });

  it("counts players only for someone seated in the room", () => {
    expect(app).toContain("useRoomPlayers(store, paid?.inRoom ?? false)");
    expect(web).toContain("storeRoomPlayersAction(code)");
    const action = read("src/lib/events/store-day-actions.ts");
    const players = action.slice(
      action.indexOf("export async function storeRoomPlayersAction("),
    );
    expect(players).toContain("if (!seated) return null;");
  });

  it("still looks into the room for the clock and the Flares", () => {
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
