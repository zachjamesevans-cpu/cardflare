import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import {
  hasLine,
  moreBindersLine,
  NO_TRADE_BINDER,
  WHOS_GOING,
} from "@/lib/events/going-copy";
import { sortGoing, type GoingPerson } from "@/lib/events/going-list";

/**
 * Who's going (2026-12-01). The founder: tap "14 going" and see "all
 * people that are going, their profile pic, and the binder they're
 * bringing ... should default to their trade binder for less friction",
 * then "yes build it go" to: matches first, the first trade binder with
 * "+1 more", and signed-in only.
 */

const read = (path: string) =>
  readFileSync(resolve(import.meta.dirname, "../..", path), "utf8");

const person = (id: string, over: Partial<GoingPerson> = {}): GoingPerson => ({
  playerId: id,
  displayName: id,
  avatarUrl: null,
  you: false,
  following: false,
  has: 0,
  binder: null,
  moreBinders: 0,
  ...over,
});

describe("the order", () => {
  it("puts you first, then cards you're looking for, then people you follow", () => {
    const sorted = sortGoing([
      person("stranger"),
      person("followed", { following: true }),
      person("two", { has: 2 }),
      person("me", { you: true }),
      person("five", { has: 5 }),
      person("later-stranger"),
    ]);
    expect(sorted.map((p) => p.playerId)).toEqual([
      "me",
      "five",
      "two",
      "followed",
      "stranger",
      "later-stranger",
    ]);
  });
});

describe("the words", () => {
  it("says what a row needs and nothing when there is nothing", () => {
    expect(WHOS_GOING).toBe("Who's going");
    expect(hasLine(3)).toBe("Has 3 you're looking for");
    expect(hasLine(0)).toBeNull();
    expect(moreBindersLine(1)).toBe("+1 more");
    expect(moreBindersLine(0)).toBeNull();
    expect(NO_TRADE_BINDER).toBe("No trade binder");
  });
});

describe("the binder", () => {
  it("is their pick for the night, else their first trade binder, never a private one", () => {
    const server = read("src/lib/events/going-list.ts");
    expect(server).toContain('.from("night_binders")');
    expect(server).toContain('.eq("for_trade", true)');
    expect(server).toContain('.eq("is_public", true)');
    expect(server).toContain("if (!row.is_public) continue;");
  });
});

describe("who may look", () => {
  it("is signed in only, on both platforms", () => {
    expect(read("src/app/api/v1/rooms/[code]/going/route.ts")).toContain(
      'if (!account) return Response.json({ error: "sign-in" }, { status: 401 });',
    );
    expect(read("src/app/e/[code]/going/page.tsx")).toContain("SIGN_IN_TO_SEE_GOING");
    expect(read("mobile/src/screens/whos-going.tsx")).toContain(
      "caught.status === 401",
    );
  });

  it("opens from the count on a store's night post, on both platforms", () => {
    expect(read("src/components/feed/store-post-card.tsx")).toContain(
      "href={`/e/${item.event.code}/going`}",
    );
    expect(read("mobile/src/store-post-card.tsx")).toContain("code={item.event.code}");
    expect(read("mobile/src/night-going.tsx")).toContain(
      'navigation.navigate("WhosGoing", { code })',
    );
  });
});

describe("Going on a store's post (2026-12-01)", () => {
  it("is on and off, and never opens a room", () => {
    expect(read("mobile/src/store-post-card.tsx")).toContain("<NightGoing");
    const app = read("mobile/src/night-going.tsx");
    expect(app).toContain("const next = !going;");
    expect(app).toContain("await setGoing(eventId, next)");
    expect(app).not.toContain("disabled={going}");
    expect(read("mobile/src/store-post-card.tsx")).not.toContain("onRsvp");
    expect(read("mobile/src/screens/home.tsx")).not.toContain("rsvpToCode");
    const web = read("src/components/events/night-going.tsx");
    expect(web).toContain("await goingAction(eventId, next)");
    expect(read("src/components/feed/store-post-card.tsx")).not.toContain("rsvpAction");
  });

  it("puts you on the list with your binder, and leaves your Flares for the walk-in", () => {
    const going = read("src/lib/events/going.ts");
    const setGoing = going.slice(going.indexOf("export async function setGoing("));
    expect(
      setGoing.slice(0, setGoing.indexOf("export interface RosterBinder")),
    ).not.toContain("postFlaresOnJoin");
    /* Walking in is what posts them. */
    expect(read("src/lib/stores/enter-store-room.ts")).toContain(
      "await postFlaresOnJoin(room.id, session, playerId);",
    );
  });
});

describe("a friend's pickup", () => {
  it("draws the binder as a plain cover, no Open pill", () => {
    expect(read("mobile/src/pickup-card.tsx")).not.toContain("OPEN_BINDER");
    expect(read("src/components/feed/feed-items.tsx")).not.toContain("OPEN_BINDER");
  });
});
