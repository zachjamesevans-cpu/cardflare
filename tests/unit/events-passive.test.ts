import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import { EMBERS_ROOM_STARTED, roomStartedRef } from "@/lib/players/ember-rules";
import { roomStartedLine } from "@/lib/stores/check-in-copy";

/**
 * Events, made passive (2026-11-29). The founder: "if you're at the
 * store, you're already in the trade room automatically - it's
 * redundant to have a join thing", "a small ember boost for being the
 * first person in an empty room", and of the binders you're bringing,
 * "in reality that's too much work".
 */

const read = (path: string) =>
  readFileSync(resolve(import.meta.dirname, "../..", path), "utf8");
const exists = (path: string) => {
  try {
    read(path);
    return true;
  } catch {
    return false;
  }
};

describe("being there is being in the room", () => {
  it("joins the store's room from the check-in, by the counter code", () => {
    const checkIn = read("src/lib/stores/check-in.ts");
    expect(checkIn).toContain("enterStoreRoom(playerId, store.code)");
    const enter = read("src/lib/stores/enter-store-room.ts");
    expect(enter).toContain("await enterRoomByCode(storeCode)");
    expect(enter).toContain("await joinEvent(room.id, session.id)");
    expect(enter).toContain("await postFlaresOnJoin(room.id, session, playerId)");
    /* No fresh token per check-in for a seat nobody carries. */
    expect(enter).toContain("const existing = await sessionForPlayer(playerId);");
  });

  it("has no join step for a signed-in player, on either platform", () => {
    const app = read("mobile/src/screens/room.tsx");
    expect(app).not.toContain("Nothing on yet. Start the room");
    expect(app).toContain("const autoJoin =");
    expect(app).toMatch(/needsJoinForm =\s*!joined && guest &&/);
    const lobby = read("src/components/events/store-code-screens.tsx");
    expect(lobby).not.toContain("Nobody is trading yet");
    expect(lobby).toMatch(
      /if \(accountName && here\) \{[\s\S]{0,200}<AutoJoin code=\{code\} \/>/,
    );
    expect(read("src/components/events/auto-join.tsx")).toContain(
      "joinEventAction(JOIN_PLAYER_IDLE, form)",
    );
  });

  it("still asks a guest for the one thing a board needs: a name", () => {
    expect(read("mobile/src/screens/room.tsx")).toContain("Pick a name to trade here");
    expect(read("src/components/events/store-code-screens.tsx")).toContain(
      "Pick a name to trade here",
    );
  });
});

/* The simulator relaunched onto Dragon's Lair's room, joined it and
   opened a walk-in room with nobody in the shop (2026-11-29). */
describe("only where you are", () => {
  it("joins by itself only on arrival: the store banner or the counter's QR", () => {
    const app = read("mobile/src/screens/room.tsx");
    expect(app).toContain("const arrived = useMemo(() => takeArrival(code), [code]);");
    expect(app).toMatch(/const autoJoin =\s*arrived &&/);
    expect(read("mobile/src/youre-here.tsx")).toContain("markArrival(store.code);");
    expect(read("mobile/src/screens/scan.tsx")).toContain("markArrival(scanned.code);");
    const page = read("src/app/e/[code]/page.tsx");
    expect(page).toContain('const here = params_.here === "1";');
    expect(page).toMatch(/\{here \? \(\s*<AutoJoin code=\{normalized\} \/>/);
  });

  it("never pins a room to the Feed for a store you only follow", () => {
    expect(read("mobile/src/screens/home.tsx")).not.toContain("Room open at");
    expect(read("src/components/feed/feed-list.tsx")).not.toContain("LiveRoomBanner");
  });
});

/* "if i walk away from that location and open up cardflare again it
   should have me leave the room automatically" (2026-11-29). */
describe("walking away", () => {
  const away = read("src/lib/stores/leave-away.ts");

  it("takes you out from the same look that checks you in, on both", () => {
    expect(read("src/lib/stores/check-in.ts")).toContain(
      "leaveRoomsAway(playerId, latitude, longitude)",
    );
    const check = read("mobile/src/youre-here.tsx");
    const look = check.slice(check.indexOf("export async function checkStoreHere("));
    expect(look.slice(0, look.indexOf("\n}\n"))).toMatch(
      /publish\(await offerFor\(store\)\);[\s\S]*?\n\s*await checkInAt\(position\);/,
    );
    expect(read("src/components/stores/store-banner.tsx")).toMatch(
      /else if \(!store && signedIn\) \{[\s\S]{0,200}checkInAction\(latitude, longitude\)/,
    );
  });

  it("is generous: well past the store, only a room that has started", () => {
    expect(away).toContain("export const LEAVE_RADIUS_METERS = 500;");
    expect(away).toContain("if (meters <= LEAVE_RADIUS_METERS) continue;");
    expect(away).toContain(
      "if (room.starts_at && Date.parse(room.starts_at) > now) continue;",
    );
    /* Only rooms the account is actually in, and only live ones. */
    expect(away).toContain('.eq("player_session_id", session.id);');
    expect(away).toContain("await liveEventIds(");
  });

  it("takes your open Flares off that board with you", () => {
    expect(away).toContain("await leaveEvent(room.id, session.id);");
    expect(away).toMatch(
      /\.update\(\{ status: "cancelled"[\s\S]*?\.eq\("event_id", room\.id\)\s*\.eq\("player_session_id", session\.id\)\s*\.eq\("status", "open"\)/,
    );
  });
});

describe("the first-in bonus", () => {
  it("is 2 Embers, once a day wherever", () => {
    expect(EMBERS_ROOM_STARTED).toBe(2);
    expect(roomStartedRef("p1", "2026-11-29")).toBe("room-start:p1:2026-11-29");
    expect(roomStartedLine(2)).toBe("+2 Embers for starting the room");
  });

  it("pays only to a check-in that found the room empty", () => {
    const checkIn = read("src/lib/stores/check-in.ts");
    expect(checkIn).toContain(
      "const started = room?.started ? await awardRoomStarted(playerId, store.storeName) : 0;",
    );
    expect(read("src/lib/stores/enter-store-room.ts")).toContain(
      "return { roomId: room.id, started: wasEmpty };",
    );
    /* Typing the code from home joins the room but never pays it. */
    expect(read("src/app/api/v1/rooms/[code]/route.ts")).not.toContain(
      "awardRoomStarted",
    );
  });

  it("is not a second store visit on the milestone", () => {
    expect(read("src/lib/players/milestones.ts")).toContain(
      '.not("ref", "like", "room-start:%")',
    );
  });

  /* The declutter pass (2026-12-25): the banner's brief check-in word
     counts the starting bonus in with the day's Embers. */
  it("says so on the banner, on both", () => {
    expect(read("mobile/src/youre-here.tsx")).toContain(
      "bannerCheckedIn(paid.earned, paid.started)",
    );
    expect(read("src/components/stores/store-banner.tsx")).toContain(
      "bannerCheckedIn(chip.earned, chip.started)",
    );
  });
});

describe("what went", () => {
  it("has no Plan a visit and no binders you're bringing, on either platform", () => {
    for (const path of [
      "src/components/nights/plan-visit-sheet.tsx",
      "src/components/nights/plan-visit-card.tsx",
      "src/components/nights/bringing-picker.tsx",
      "src/components/nights/your-binders.tsx",
      "src/components/events/what-to-bring.tsx",
      "mobile/src/plan-visit-sheet.tsx",
      "mobile/src/bringing-sheet.tsx",
      "mobile/src/your-binders.tsx",
      "mobile/src/what-to-bring.tsx",
    ]) {
      expect(exists(path), path).toBe(false);
    }
    expect(read("src/components/nights/going-button.tsx")).not.toContain(
      "BringingPicker",
    );
    expect(read("mobile/src/going-button.tsx")).not.toContain(
      "offerBringingAfterGoing",
    );
  });

  it("calls it Events, on both", () => {
    expect(read("src/app/nights/page.tsx")).toContain('<TabPageShell title="Events">');
    expect(read("mobile/App.tsx")).toContain('tabBarLabel: "Events"');
  });
});
