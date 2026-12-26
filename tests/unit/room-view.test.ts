import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import * as web from "@/lib/events/room-view";
import * as app from "../../mobile/src/room-view";

const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");

/**
 * The founder (2026-11-15): "When someone scans into a room I feel like
 * it should be dead simple imo. This is so much info." While a night is
 * on, the screen is the room; before it, the planning dashboard.
 */
describe("which room a person is looking at", () => {
  it("is the room only while the night is on", () => {
    expect(web.roomViewFor("live")).toBe("in-room");
    for (const phase of ["upcoming", "early", "pending", "finished", null, undefined]) {
      expect(web.roomViewFor(phase)).toBe("planning");
    }
  });

  it("counts players in the header, never 'here now'", () => {
    expect(web.roomPlayersLine(1)).toBe("1 player");
    expect(web.roomPlayersLine(3)).toBe("3 players");
    expect(web.roomPlayersLine(0)).toBe("Nobody yet");
    /* The founder took "here now" out on 2026-10-09: it counted people
       looking at the room from home. */
    expect(read("src/lib/events/room-view.ts")).not.toMatch(/here now/i);
  });

  it("says one match line, and nothing when nobody here matters to you", () => {
    expect(web.roomMatchLine(null)).toBeNull();
    expect(web.roomMatchLine({ cardsHuntingHere: 0, playersWantYours: 0 })).toBeNull();
    expect(web.roomMatchLine({ cardsHuntingHere: 4, playersWantYours: 0 })).toBe(
      "4 cards you're hunting are here",
    );
    expect(web.roomMatchLine({ cardsHuntingHere: 1, playersWantYours: 2 })).toBe(
      "1 card you're hunting is here · 2 players want cards you have",
    );
    expect(web.roomMatchLine({ cardsHuntingHere: 0, playersWantYours: 1 })).toBe(
      "1 player wants cards you have",
    );
  });

  it("folds your own section to one row (2026-12-25)", () => {
    expect(web.yourRowLine(3, true)).toBe("You · Open to trades · 3 Flares");
    expect(web.yourRowLine(1, false)).toBe("You · 1 Flare");
    expect(web.yourRowLine(0, true)).toBe("You · Open to trades · No Flares up");
    expect(web.yourRowLine(0, false)).toBe("You · No Flares up");
  });

  it("reads the same in the app", () => {
    for (const phase of ["live", "upcoming", "early", "pending", "finished", null]) {
      expect(app.roomViewFor(phase)).toBe(web.roomViewFor(phase));
    }
    for (const n of [0, 1, 2, 16]) {
      expect(app.roomPlayersLine(n)).toBe(web.roomPlayersLine(n));
      for (const open of [true, false]) {
        expect(app.yourRowLine(n, open)).toBe(web.yourRowLine(n, open));
      }
      for (const m of [0, 1, 3]) {
        const summary = { cardsHuntingHere: n, playersWantYours: m };
        expect(app.roomMatchLine(summary)).toBe(web.roomMatchLine(summary));
      }
    }
  });

  it("is the same file on both platforms below its header", () => {
    const body = (path: string) =>
      read(path).slice(read(path).indexOf("export type RoomView"));
    expect(body("mobile/src/room-view.ts")).toBe(body("src/lib/events/room-view.ts"));
  });
});

/**
 * 2026-12-27: trading intent back under each name, and an offer on yours
 * said plainly with one quiet "View offer". "Mark it done" moved into the
 * card's ⋯; "Spoken for" left your own section, since nothing records an
 * offer as accepted.
 */
describe("what a player's cards are, and an offer on yours", () => {
  const room = read("mobile/src/screens/room.tsx");
  const entries = read("src/components/lists/list-entries.tsx");
  const controls = read("src/components/matching/offer-controls.tsx");

  it("labels cards Looking for or Offering, the same on both platforms", () => {
    for (const side of [web, app]) {
      expect(side.roomCardsLabel("want")).toBe("Looking for");
      expect(side.roomCardsLabel("showcase")).toBe("Offering");
    }
    expect(entries).toContain("roomCardsLabel(");
    expect(room).toContain("roomCardsLabel(");
    /* Quiet but readable (2026-12-27): secondary text, 13, no accent. */
    expect(entries).toContain(
      '<span className="mb-1 block text-[13px] text-text-secondary">',
    );
    expect(room).toMatch(
      /kindLabel: \{\s*get color\(\) \{\s*return colors\.textSecondary;\s*\},\s*fontSize: 13,/,
    );
  });

  it("says who offered, the note on its own line, then View offer", () => {
    for (const side of [web, app]) {
      expect(side.offeredThisLine("Maya Chen", 1)).toBe("Maya Chen offered this card");
      expect(side.offeredThisLine(null, 1)).toBe("A player offered this card");
      expect(side.offeredThisLine("Maya Chen", 2)).toBe("Maya Chen offered 2 of these");
      expect(side.offerNoteLine("I have this one, here till close")).toBe(
        "“I have this one, here till close”",
      );
      expect(side.offerNoteLine("  ")).toBeNull();
      expect(side.VIEW_OFFER).toBe("View offer");
      expect(side.MARK_IT_DONE).toBe("Mark it done");
    }
    for (const source of [room, controls]) {
      expect(source).not.toContain("Go find them");
      expect(source).toContain("VIEW_OFFER");
      expect(source).toContain("We traded");
    }
  });

  it("moves Mark it done into the card's ⋯ and drops the underlined link", () => {
    for (const source of [room, controls, entries]) {
      expect(source).not.toContain("Traded it? Mark it done");
    }
    expect(read("src/components/lists/remove-entry.tsx")).toContain("{MARK_IT_DONE}");
    expect(read("mobile/src/ui.tsx")).toContain("{MARK_IT_DONE}");
    expect(room).toContain(
      "done: () => act(() => confirmTrade(code, f.id, undefined)),",
    );
    /* No "Spoken for" over your own offers. */
    expect(entries).toContain(
      "{!isYou && <PledgeSummary offers={entryOffers} asked={entry.quantity} />}",
    );
    expect(room).toContain("{pledgeLine && !mine && (");
  });

  it("says Offered, never Spoken for, on the coverage caption", () => {
    const zoom = read("src/components/cards/card-image-zoom.tsx");
    const ui = read("mobile/src/ui.tsx");
    expect(entries).toContain("? `All ${entry.quantity} offered`");
    expect(room).toContain('`All ${flare.quantity} offered` : "Offered"');
    expect(controls).toContain('"Offered."');
    expect(zoom).toContain('" · all offered"');
    expect(ui).toContain('" · all offered"');
    for (const source of [entries, room, controls, zoom, ui]) {
      expect(source).not.toMatch(/["`][^"`\n]*spoken for[^"`\n]*["`]/i);
    }
  });
});
