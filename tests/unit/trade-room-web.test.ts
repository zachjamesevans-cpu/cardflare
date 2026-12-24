import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

/* The grid renders outside an app router; the room's own links and the
   card viewer only need a router to exist. */
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push() {}, refresh() {}, replace() {}, prefetch() {} }),
  usePathname: () => "/e/ABC123",
  useSearchParams: () => new URLSearchParams(),
}));

import {
  buildLiveRoom,
  GRID_PAGE,
  orderPeople,
  roomMatchCount,
  type RoomPerson,
  type RoomTile,
} from "@/components/events/trade-room-data";
import { EMPTY_MATCHES, type NightMatches } from "@/lib/events/night-matches";
import type { Participant } from "@/lib/events/participants";
import type { ListEntry } from "@/lib/lists/repository";
import type { MatchKind } from "@/lib/matching/schema";

/**
 * The website's live trade room (2026-12-24, the store and trade room
 * redesign): "Who should I trade with while I'm here?" A seated viewer
 * while the night is on gets the app's new room (mobile/src/screens/
 * room.tsx, the "{inRoom && joined ? (" branch) in the same order and
 * with the same words from trade-room-copy.ts. The planning dashboard
 * and the outside view are unchanged (room-door / room-view-web tests).
 */

const ROOT = resolve(import.meta.dirname, "../..");
const read = (path: string) => readFileSync(resolve(ROOT, path), "utf8");
const code = (source: string) =>
  source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

const page = read("src/app/e/[code]/page.tsx");
const parts = read("src/components/events/trade-room-parts.tsx");
const topper = read("src/components/events/room-topper.tsx");
const data = read("src/components/events/trade-room-data.ts");
const door = read("src/components/events/room-composer-door.tsx");

/* The live seated branch, from its guard to its closing return. */
const liveStart = page.indexOf("if (roomView && inRoom && session) {");
const live = page.slice(liveStart, page.indexOf("const header = scheduled ?"));

describe("the live seated room on the web", () => {
  it("is its own branch, for a seated viewer while the night is on", () => {
    expect(liveStart).toBeGreaterThan(-1);
    expect(page).toContain('const roomView = roomViewFor(phase) === "in-room";');
    expect(page).toContain("const inRoom = Boolean(participation && session);");
    /* The planning page is still there after it. */
    expect(page.indexOf("<NightShell wide={inRoom || browsing}>")).toBeGreaterThan(
      liveStart,
    );
  });

  it("draws the app's pieces in the app's order", () => {
    const order = [
      "<RoomTicker",
      "<RoomTopper",
      "<CompactTimers",
      "<PresenceBar",
      "<OwnFlareRows",
      "<RoomComposerDoor",
      "<TradeRoomBoard",
      "<BoardGameChips",
      '<Tour id="room" />',
      "<TradedTonight",
    ];
    const positions = order.map((marker) => live.indexOf(marker));
    for (const [index, position] of positions.entries()) {
      expect(position, order[index]).toBeGreaterThan(-1);
    }
    expect([...positions].sort((a, b) => a - b)).toEqual(positions);
    /* The game chips are drawn above the switch, inside the board. */
    expect(code(parts)).toMatch(
      /\{chips\}\s*<div className="flex items-center gap-1">/,
    );
  });

  it("takes every word from trade-room-copy", () => {
    for (const source of [parts, topper]) {
      expect(source).toContain('from "@/lib/events/trade-room-copy"');
    }
    expect(page).toContain(
      'import { NOTHING_POSTED, ONLY_YOU } from "@/lib/events/trade-room-copy";',
    );
    /* No copy retyped as a literal where the twin has a word for it. */
    for (const literal of [
      '"Looking for"',
      '"Offering"',
      '"All Flares"',
      '"Manage"',
      '"Done"',
      '"View binder"',
      '"Open to trades"',
      '"Just browsing"',
      '"Post a Flare"',
      ">Looking for<",
      ">Offering<",
    ]) {
      expect(code(parts), literal).not.toContain(literal);
      expect(code(topper), literal).not.toContain(literal);
    }
  });

  it("has the header: store, Verified, live dot and room, faces and the presence line", () => {
    expect(topper).toContain("href={`/s/${storeId}`}");
    expect(topper).toContain("{verified && <VerifiedMark");
    expect(topper).toContain("<LiveDot />");
    expect(topper).toContain("const line = roomPresenceLine(players, flareCount);");
    expect(topper).toContain("<FaceStack faces={faces} />");
    expect(topper).toContain("<RoomHelpButton />");
    expect(topper).toContain('aria-label="Timer remote"');
    expect(live).toContain("remoteHref={remoteHref}");
  });

  it("folds the clocks to one line each, the chosen game first, amber and never red", () => {
    expect(parts).toContain("export function CompactTimers(");
    expect(parts).toContain("Number(b.game === prefer) - Number(a.game === prefer)");
    expect(parts).toContain("ordered.slice(0, 1)");
    expect(parts).toContain("{open ? FEWER_CLOCKS : moreClocks(rest)}");
    expect(parts).toContain("`Round ${wire.round}`");
    expect(parts).toContain("const CLOCK_WARN_MS = 5 * 60_000;");
    expect(parts).toContain('warn ? "text-warning"');
    expect(parts).toContain("tabular-nums");
    const timers = parts.slice(
      parts.indexOf("export function CompactTimers("),
      parts.indexOf("/* You "),
    );
    expect(timers).not.toContain("danger");
    expect(live).toContain("prefer={allGames ? null : boardGame}");
  });

  it("puts you at the top: your status as a switch, your count, Manage and Post a Flare", () => {
    expect(parts).toContain("{yourStatusLine(open)}");
    expect(parts).toContain("{activeFlaresLine(count)}");
    expect(parts).toContain('role="switch"');
    expect(parts).toContain("aria-checked={open}");
    expect(parts).toContain("<form action={setOpenToTradesAction}");
    expect(parts).toContain('value={open ? "off" : "on"}');
    expect(parts).toContain("{expanded ? DONE : MANAGE}");
    expect(parts).toContain("{POST_A_FLARE}");
    expect(live).toContain("open={youAreOpen}");
    expect(live).toContain("canPost={Boolean(poster && writable)}");
    expect(live).toContain(
      '<p className="text-sm text-text-muted">{NOTHING_POSTED}</p>',
    );
    /* Post a Flare opens the room's own composer rather than a second one. */
    expect(parts).toContain("window.dispatchEvent(new Event(OPEN_COMPOSER_EVENT))");
    expect(door).toContain("window.addEventListener(OPEN_COMPOSER_EVENT, onAsk);");
  });

  it("keeps your Flares' controls: Found it and Take down, offers with We traded, Traded it", () => {
    expect(topper).toContain("<RemoveEntry");
    expect(topper).toContain('variant="row"');
    expect(topper).toContain("<OfferList");
    expect(topper).toContain("<MarkTraded");
    expect(topper).toContain("<PledgeSummary");
  });

  it("has the switch: All Flares, Matches · n, and Players or Cards remembered", () => {
    expect(parts).toContain('segment("all", ALL_FLARES)');
    expect(parts).toContain('segment("matches", matchesTab(matchCount))');
    expect(data).toContain('export const ROOM_VIEW_KEY = "cf_room_view";');
    expect(parts).toMatch(
      /try \{\s*return window\.localStorage\.getItem\(ROOM_VIEW_KEY\)/,
    );
    expect(parts).toMatch(
      /try \{\s*window\.localStorage\.setItem\(ROOM_VIEW_KEY, view\);/,
    );
    expect(parts).toContain('next === "cards" ? CARDS_VIEW : PLAYERS_VIEW');
  });

  it("draws each player with their status, match line, Message, both rows and their binder", () => {
    expect(parts).toContain("{open ? OPEN_TO_TRADES : JUST_BROWSING}");
    expect(parts).toContain("const matchLine = playerMatchLine(matches);");
    expect(parts).toContain(
      "<MessageIcon playerId={person.playerId} name={person.name} />",
    );
    expect(parts).toContain('<SideLabel side="want" count={wants.length} />');
    expect(parts).toContain('<SideLabel side="showcase" count={offers.length} />');
    expect(parts).toContain("const Icon = want ? Search : Tag;");
    expect(parts).toContain("youHoldLine(wants.filter((tile) => tile.held).length)");
    expect(parts).toContain("{VIEW_BINDER}");
    expect(parts).toContain("href={`/e/${code}/p/${person.playerId}`}");
    /* About three and a half across a phone; a lime ring on a match. */
    expect(parts).toContain("w-[calc((100%-1.5rem)/3.6)]");
    expect(parts).toContain("ring-accent");
    expect(parts).toContain("{tile.badge && (");
    expect(parts).toContain("<QuantityBadge");
  });

  it("draws the matches mutual first, then they want, then they have", () => {
    const list = parts.slice(parts.indexOf("function MatchList("));
    const order = [
      "mutualHeadline(m.player.displayName)",
      "{YOU_HAVE}",
      "theyHaveLabel(m.player.displayName)",
      "theyWantThis(m.player.displayName)",
      "theyWantHeadline(m.player.displayName",
      "theyHaveHeadline(",
    ];
    for (const marker of order) expect(list, marker).toContain(marker);
    expect(list.indexOf("mutualHeadline")).toBeLessThan(
      list.indexOf("theyWantHeadline"),
    );
    expect(list.indexOf("theyWantHeadline")).toBeLessThan(
      list.indexOf("theyHaveHeadline"),
    );
    expect(list).toContain("{NO_MATCHES}");
    expect(list).toContain("{NO_MATCHES_HINT}");
    expect(parts).toContain("{VIEW_MATCH}");
  });

  it("has the Cards view: search, filters, owner and direction in words, matches only in Matches", () => {
    expect(parts).toContain("placeholder={SEARCH_CARDS}");
    expect(parts).toContain("CARD_FILTERS.map(");
    expect(parts).toContain("tile.cardNumber.toLowerCase().includes(needle)");
    expect(parts).toContain("grid-cols-3");
    expect(parts).toContain("{want ? LOOKING_FOR : OFFERING}");
    expect(parts).toContain(
      'tiles={mode === "matches" ? tiles.filter((tile) => tile.match) : tiles}',
    );
  });
});

describe("the room's safety, unchanged", () => {
  it("lets only an account start a conversation, and writes nothing for you", () => {
    expect(live).toContain("canMessage={Boolean(accountPlayerId)}");
    expect(parts).toContain("await openDirectThreadAction(playerId);");
    expect(parts).toContain("{canMessage && person.playerId && (");
    expect(parts).toContain("{canMessage && <MessageWide");
  });

  it("keeps the outside view nameless and the planning page whole", () => {
    expect(page).toContain("flares={remoteFlares(entries)}");
    expect(page).toContain("<FlareBoard");
    expect(page).toContain("<MatchesForYou");
    expect(live).toContain("<AccountPitch");
  });

  it("offers only on somebody else's want; your own cards stay yours", () => {
    expect(data).toContain(".filter((entry) => entry.playerSessionId !== youId)");
    expect(data).toMatch(/offer: showcase\s*\? null/);
  });

  it("writes no hex colour and no em dash", () => {
    for (const source of [parts, topper, data, live]) {
      expect(code(source)).not.toMatch(/#[0-9a-f]{3,8}\b/i);
      expect(source).not.toContain(String.fromCharCode(0x2014));
    }
  });

  it("keeps the server parts server-side and the client parts small", () => {
    expect(parts).toMatch(/^"use client";/);
    expect(topper).not.toContain('"use client"');
    expect(data).not.toContain('"use client"');
  });
});

/* ------------------------------------------------------------------ */
/* Behaviour                                                            */
/* ------------------------------------------------------------------ */

function entry(
  over: Partial<ListEntry> & { id: string; playerSessionId: string },
): ListEntry {
  return {
    quantity: 1,
    note: null,
    cardNote: null,
    slab: null,
    deckLabel: null,
    postedBatch: null,
    cardId: `card-${over.id}`,
    cardNumber: `OP01-${over.id}`,
    cardName: `Card ${over.id}`,
    game: "one-piece",
    printingId: null,
    printingLabel: null,
    imageUrl: null,
    displayName: null,
    confirmedAt: null,
    localTrade: false,
    intent: "want",
    acceptsTrade: true,
    acceptsCash: false,
    createdAt: "2026-12-24T10:00:00Z",
    huntRequestId: null,
    foundQuantity: 0,
    ...over,
  } as ListEntry;
}

function participant(id: string, over: Partial<Participant> = {}): Participant {
  return {
    playerSessionId: id,
    displayName: id.toUpperCase(),
    joinedAt: "2026-12-24T09:00:00Z",
    lastSeenAt: "2026-12-24T10:00:00Z",
    present: true,
    openToTrades: false,
    embersEarned: null,
    playerId: null,
    avatarUrl: null,
    frame: null,
    ring: null,
    aura: null,
    ringArt: null,
    auraArt: null,
    ...over,
  };
}

describe("the room's order and matches", () => {
  const person = (
    id: string,
    open = false,
    playerId: string | null = null,
  ): RoomPerson => ({
    sessionId: id,
    playerId,
    name: id,
    avatarUrl: null,
    frame: null,
    ring: null,
    aura: null,
    ringArt: null,
    auraArt: null,
    open,
  });

  it("puts matches first, then open to trades, then most Flares; nothing posted last on All only", () => {
    const people = new Map([
      ["a", person("a")],
      ["b", person("b", true)],
      ["c", person("c", false, "pc")],
      ["d", person("d")],
      ["idle", person("idle", true)],
      ["you", person("you")],
    ]);
    const args = {
      posted: ["a", "b", "c", "d", "you"],
      present: ["idle", "you", "a"],
      people,
      perPlayer: { pc: 2 },
      flareCounts: new Map([
        ["a", 1],
        ["b", 1],
        ["c", 1],
        ["d", 4],
        ["you", 3],
      ]),
      youId: "you",
    };
    expect(orderPeople({ ...args, allGames: true })).toEqual([
      "c",
      "b",
      "d",
      "a",
      "idle",
    ]);
    expect(orderPeople({ ...args, allGames: false })).toEqual(["c", "b", "d", "a"]);
  });

  it("rings a want you hold and an offer you want, never your own", () => {
    const flares = [
      entry({ id: "1", playerSessionId: "kai" }),
      entry({ id: "2", playerSessionId: "kai", intent: "showcase", cardId: "shanks" }),
      entry({ id: "3", playerSessionId: "kai", intent: "showcase", cardId: "zoro" }),
      entry({ id: "4", playerSessionId: "you", cardId: "shanks" }),
    ];
    const room = buildLiveRoom({
      flares,
      allFlares: flares,
      participants: [participant("kai", { openToTrades: true }), participant("you")],
      youId: "you",
      code: "ABC123",
      early: false,
      matches: EMPTY_MATCHES,
      boardMatches: new Map<string, MatchKind>([["1", "exact"]]),
      offers: new Map(),
      heldCounts: new Map([["card-1", 2]]),
      allGames: true,
    });
    const byId = new Map(room.tiles.map((tile: RoomTile) => [tile.id, tile]));
    expect([...byId.keys()]).toEqual(["1", "2", "3"]);
    expect(byId.get("1")).toMatchObject({ match: true, held: true });
    expect(byId.get("1")?.zoom.offer).toMatchObject({ code: "ABC123", flareId: "1" });
    expect(byId.get("2")).toMatchObject({ match: true, held: false });
    expect(byId.get("2")?.zoom.offer).toBeNull();
    expect(byId.get("3")?.match).toBe(false);
    expect(room.own.map((own) => own.id)).toEqual(["4"]);
    expect(room.order).toEqual(["kai"]);
    expect(room.presentCount).toBe(2);
    expect(room.faces.map((face) => face.id)).toEqual(["kai"]);
  });

  it("counts each matching player once on the switch", () => {
    const player = (playerId: string) =>
      ({ playerId }) as NightMatches["mutual"][number]["player"];
    expect(
      roomMatchCount({
        mutual: [{ player: player("a"), youWant: [], theyWant: [] }],
        theyWant: [
          { player: player("a"), cards: [] },
          { player: player("b"), cards: [] },
        ],
        theyHave: [{ player: player("c"), cards: [] }],
      }),
    ).toBe(3);
  });
});

describe("the Cards view's grid", () => {
  it("draws sixty at a time with Show N more", async () => {
    const { CardGrid } = await import("@/components/events/trade-room-parts");
    const tiles: RoomTile[] = Array.from({ length: 130 }, (_, index) => ({
      id: `t${index}`,
      sessionId: "kai",
      intent: index % 2 ? "showcase" : "want",
      cardName: `Card ${index}`,
      cardNumber: `OP01-${index}`,
      quantity: 1,
      badge: null,
      match: false,
      held: false,
      dim: false,
      zoom: { imageUrl: null, exactName: `Card ${index}`, cardNumber: `OP01-${index}` },
    }));
    const html = renderToStaticMarkup(
      createElement(CardGrid, {
        tiles,
        people: new Map(),
        code: "ABC123",
        imagesEnabled: false,
      }),
    );
    expect(GRID_PAGE).toBe(60);
    expect(html.match(/<li /g)?.length).toBe(GRID_PAGE);
    expect(html).toContain("Show 60 more");
    expect(html).toContain("Looking for");
    expect(html).toContain("Offering");
  }, 20_000);
});
