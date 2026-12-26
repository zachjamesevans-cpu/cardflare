import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

/**
 * Quieter rooms and a way out of them (2026-11-29). The founder, of
 * notifications: "they should only be notified if someone messages them
 * or makes an offer on a card they're looking for." And agreed: a switch
 * for being seated in a room just by being at the store.
 */

const read = (path: string) =>
  readFileSync(resolve(import.meta.dirname, "../..", path), "utf8");

describe("no push for a post to a room", () => {
  it("is gone from every path that posts to a board", () => {
    for (const path of [
      "src/app/api/v1/flares/publish/route.ts",
      "src/app/api/v1/rooms/[code]/flares/route.ts",
      "src/lib/flares/publish-actions.ts",
      "src/lib/events/auto-post.ts",
      "src/lib/events/follow-on.ts",
      "src/lib/players/account-actions.ts",
    ]) {
      const source = read(path);
      expect(source, path).not.toContain("notifyRoomFlare");
      expect(source, path).not.toContain("notifyEarlyBoardFlares");
    }
    const notify = read("src/lib/notifications/notify.ts");
    expect(notify).not.toContain("export async function notifyRoomFlare(");
    expect(notify).not.toContain("export async function notifyEarlyBoardFlares(");
    /* Offers and messages still buzz. */
    expect(notify).toMatch(/"offer-received",\s*actorId,?\s*\)/);
    expect(notify).toContain('"message-received"');
  });
});

describe("automatically join trade rooms", () => {
  it("is an account switch, on by default, that the room entry obeys", () => {
    expect(read("supabase/migrations/20261129160000_show_in_rooms.sql")).toContain(
      "add column if not exists show_in_rooms boolean not null default true",
    );
    const enter = read("src/lib/stores/enter-store-room.ts");
    expect(enter).toContain("if (!(await showInRoomsFor(playerId))) return null;");
    /* The check-in still pays: the switch is read inside the room entry,
       not around the award. */
    expect(read("src/lib/stores/check-in.ts")).toContain(
      "awardCheckIn(playerId, store.storeId)",
    );
  });

  it("is the same switch with the same words on both platforms", () => {
    expect(read("mobile/src/room-presence-copy.ts")).toBe(
      read("src/lib/stores/room-presence-copy.ts"),
    );
    expect(read("mobile/src/screens/settings.tsx")).toContain("saveShowInRooms(next)");
    expect(read("src/components/players/auto-post-toggle.tsx")).toContain(
      "setShowInRoomsAction(next)",
    );
    expect(read("src/app/api/v1/profile/route.ts")).toContain(
      'action: z.literal("set-show-in-rooms")',
    );
  });
});

/* "there should still be a way to join a room. it'll still show up, but
   it'll say 'join trade room' instead of 'open trade room'" (2026-11-29). */
describe("with automatic joining off", () => {
  it("names the switch for what it does", async () => {
    const copy = await import("@/lib/stores/room-presence-copy");
    expect(copy.SHOW_IN_ROOMS).toBe("Automatically join trade rooms");
    expect(copy.SHOW_IN_ROOMS_HINT).toContain("When you arrive at a store");
  });

  /* The declutter pass (2026-12-25): one row, one name, "Trade room";
     the tap joins when the check-in did not seat you, as it opens when
     it did, and nobody outside the room is told who is in it. */
  it("still shows the banner, and its tap joins", () => {
    expect(read("src/lib/stores/check-in.ts")).toContain("inRoom: room !== null,");
    expect(read("src/lib/events/store-day-rules.ts")).toContain(
      'export const TRADE_ROOM = "Trade room";',
    );
    expect(read("mobile/src/youre-here.tsx")).toContain(
      "useRoomPlayers(store, paid?.inRoom ?? false)",
    );
  });
});
