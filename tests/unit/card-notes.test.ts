import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import {
  CARD_NOTE_MAX,
  CARD_NOTE_PLACEHOLDER,
  tidyCardNote,
} from "@/lib/flares/card-note";

/**
 * A note on each card of a Flare. The founder (2026-10-12): "let's say
 * there's 10 people looking for a card you have ... how do you choose
 * who to message? it should have their note under it ... the note would
 * be perfect to be placed under the full card view. so it's not taking
 * up feed space and only visible if someone clicks the card."
 */

const root = path.resolve(__dirname, "../..");
const read = (file: string) => readFileSync(path.join(root, file), "utf8");

describe("the note itself", () => {
  it("is one short line, and empty is no note", () => {
    expect(tidyCardNote("  For   my\nPC  ")).toBe("For my PC");
    expect(tidyCardNote("   ")).toBeNull();
    expect(tidyCardNote(null)).toBeNull();
    expect(tidyCardNote("x".repeat(200))).toHaveLength(CARD_NOTE_MAX);
    expect(CARD_NOTE_MAX).toBe(80);
  });

  /* One field, the example in its placeholder: the founder, of the
     one-tap buttons above it, "just needs to be simplified." */
  it("is one field, the example in its placeholder", () => {
    expect(CARD_NOTE_PLACEHOLDER).toContain("For my PC");
    for (const file of [
      "mobile/src/ui.tsx",
      "src/components/flares/card-note-field.tsx",
    ]) {
      expect(read(file), file).not.toContain("CARD_NOTE_SUGGESTIONS");
    }
  });

  it("is the same module, word for word, in the app", () => {
    expect(read("mobile/src/card-note.ts")).toBe(read("src/lib/flares/card-note.ts"));
  });

  it("has its own column, not the caption's", () => {
    const sql = read("supabase/migrations/20261120090000_flare_card_notes.sql");
    expect(sql).toMatch(/add column if not exists card_note text/);
    expect(sql).toMatch(/char_length\(card_note\) <= 80/);
  });
});

describe("posting a note", () => {
  it("writes each card's note on both paths, and onto the saved want", () => {
    const publish = read("src/lib/flares/publish.ts");
    expect(publish).toContain("card_note: cardNote");
    expect(publish).toContain("cardNote: tidyCardNote(item.cardNote)");
    expect(read("src/lib/local/area.ts")).toContain(
      "...(input.cardNote ? { card_note: input.cardNote } : {})",
    );
    expect(read("src/app/api/v1/flares/publish/route.ts")).toContain(
      "cardNote: tidyCardNote(item.cardNote)",
    );
  });

  /* Posting used to upsert every want with note: null. */
  it("never wipes a saved want's note when a Flare has none", () => {
    const wants = read("src/lib/players/wants.ts");
    expect(wants).toContain(
      "...(entry.note !== undefined ? { note: entry.note } : {})",
    );
    expect(read("src/lib/flares/publish.ts")).not.toMatch(
      /saveWant\(input\.playerId, \{[^}]*note: null/,
    );
  });

  /* The founder (2026-11-25), of the composer's card editor: "remove the
     add a note button it's so awkward." No field to write one any more;
     a note already on a draft line still goes up with it, and notes
     already posted still show. */
  it("is no longer written in the composer, but a draft's note still posts", () => {
    for (const file of [
      "src/components/flares/flare-composer.tsx",
      "mobile/src/screens/flare-composer.tsx",
    ]) {
      expect(read(file), file).not.toContain("<CardNoteField");
      expect(read(file), file).toContain("cardNote: item.cardNote?.trim() || null");
    }
  });
});

describe("reading a note", () => {
  it("rides every Feed card and the post's own page", () => {
    const feed = read("src/lib/feed/repository.ts");
    expect(feed.match(/note, card_note,/g)?.length).toBeGreaterThanOrEqual(4);
    expect(read("src/lib/lists/repository.ts")).toContain("note, card_note,");
    expect(read("src/lib/feed/posts.ts")).toContain("cardNote: flare.cardNote");
  });

  it("is under the card when it is opened, never on the Feed itself", () => {
    expect(read("mobile/src/flare-deck-pager.tsx")).toContain(
      "note: card.cardNote ?? null",
    );
    expect(read("src/components/feed/flare-feed-card.tsx")).toContain(
      "note: card.cardNote ?? null",
    );
    /* No mark on the Feed's tiles: the founder, "delete that note icon
       from the feed ... it mainly applies to nearby feature." The note
       is read when the card is opened, and on Wanted near you. */
    for (const file of [
      "mobile/src/flare-deck-pager.tsx",
      "mobile/src/flare-feed-card-compact.tsx",
      "mobile/src/card-rail.tsx",
      "src/components/feed/feed-tile.tsx",
      "src/components/feed/flare-feed-card.tsx",
      "src/components/feed/flare-feed-card-compact.tsx",
    ]) {
      expect(read(file), file).not.toMatch(/NoteMark|hasNote/);
    }
  });

  it("is under each person on Wanted near you, from a Flare or a saved want", () => {
    const matching = read("src/lib/nearby/matching.ts");
    expect(matching).toContain("note: row.card_note ?? null");
    expect(matching).toContain("note: row.note ?? null");
    /* Near you (2026-12-26): one row per person, their words under it. */
    expect(read("mobile/src/screens/wanted.tsx")).toContain("{person.note ? (");
    /* Nearby matches (2026-12-26): the newest note on the person's row. */
    expect(read("src/components/nearby/nearby-matches.tsx")).toContain(
      "{person.note && (",
    );
  });
});

describe("changing a note later", () => {
  it("is the owner's only, and the saved want follows", () => {
    const server = read("src/lib/flares/card-note-server.ts");
    expect(server).toContain(
      'if (owner !== playerId) return { ok: false, reason: "not-yours" }',
    );
    expect(server).toContain('.from("player_wants")');
    expect(read("src/app/api/v1/posts/[postId]/route.ts")).toContain(
      'action: z.literal("set-card-note")',
    );
  });

  it("is no longer offered on any card, but a saved one still shows (2026-12-22)", () => {
    for (const path of [
      "mobile/src/flare-deck-pager.tsx",
      "src/components/feed/flare-feed-card.tsx",
      "src/components/feed/flare-feed-card-compact.tsx",
      "src/components/feed/feed-tile.tsx",
    ]) {
      expect(read(path), path).not.toContain("noteEdit:");
      expect(read(path), path).toContain("note: card.cardNote ?? null");
    }
  });
});
