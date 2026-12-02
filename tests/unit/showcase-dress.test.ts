import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

import {
  CARD_DRESS_KINDS,
  DRESS_ROWS,
  SHOWCASE_MAX,
  SHOWCASE_WORDS,
  cleanCardDress,
  tapped,
  wornOnCard,
} from "@/lib/players/showcase-dress";
import { SHOWCASE_LIMIT } from "@/lib/players/profile";

const read = (path: string) =>
  readFileSync(resolve(import.meta.dirname, "../..", path), "utf8");

/**
 * The Showcase as the profile's first tab, and the Dress view behind
 * every card (2026-12-02). The founder: "making 'showcase' the first
 * tab", then "an easy way to apply the card borders and holos and
 * stuff. should be very intuitive."
 */

describe("the shared rules", () => {
  it("are the website's, word for word, in the app", () => {
    expect(read("mobile/src/showcase-dress.ts")).toBe(
      read("src/lib/players/showcase-dress.ts"),
    );
  });

  it("holds as many cards as the server allows", () => {
    expect(SHOWCASE_MAX).toBe(SHOWCASE_LIMIT);
  });

  it("offers Border, Holo, Animation, then Background, in that order", () => {
    expect(CARD_DRESS_KINDS).toEqual(["border", "pattern", "animation"]);
    expect(DRESS_ROWS).toEqual(["border", "pattern", "animation", "background"]);
    expect(DRESS_ROWS.map((row) => SHOWCASE_WORDS.rows[row])).toEqual([
      "Border",
      "Holo",
      "Animation",
      "Background",
    ]);
  });

  it("lets a card's own pick win, follows the profile otherwise, and keeps None", () => {
    const profile = {
      border: "border-ice",
      pattern: "pattern-galaxy",
      animation: null,
    };
    expect(wornOnCard({}, profile)).toEqual({
      border: "border-ice",
      pattern: "pattern-galaxy",
      animation: null,
    });
    expect(
      wornOnCard({ border: "border-lava-cracks", pattern: null }, profile),
    ).toEqual({
      border: "border-lava-cracks",
      pattern: null,
      animation: null,
    });
    expect(wornOnCard(undefined, null)).toEqual({
      border: null,
      pattern: null,
      animation: null,
    });
  });

  it("wears a tapped option, and takes it off when it is tapped again", () => {
    expect(tapped(null, "border-ice")).toBe("border-ice");
    expect(tapped("border-ice", "border-ice")).toBeNull();
    expect(tapped("border-ice", "border-lava-cracks")).toBe("border-lava-cracks");
    expect(tapped("border-ice", null)).toBeNull();
  });

  it("reads only what a card can wear out of a stored dress", () => {
    expect(cleanCardDress(null)).toEqual({});
    expect(cleanCardDress([])).toEqual({});
    expect(
      cleanCardDress({
        border: "border-ice",
        pattern: null,
        ring: "ring-x",
        animation: "<x>",
      }),
    ).toEqual({ border: "border-ice", pattern: null });
  });
});

describe("both platforms draw it with the shared words", () => {
  const web = {
    shelf: read("src/components/players/showcase-shelf.tsx"),
    dress: read("src/components/players/showcase-dress.tsx"),
  };
  const app = {
    grid: read("mobile/src/showcase-grid.tsx"),
    sheet: read("mobile/src/showcase-dress-sheet.tsx"),
  };
  const webAll = web.shelf + web.dress;
  const appAll = app.grid + app.sheet;

  it("uses the same words on both, from the shared module", () => {
    for (const key of [
      "SHOWCASE_WORDS.emptyOwnTitle",
      "SHOWCASE_WORDS.emptyOwnBody",
      "SHOWCASE_WORDS.emptyTheirs",
      "SHOWCASE_WORDS.hint",
      "SHOWCASE_WORDS.full",
      "SHOWCASE_WORDS.rows[row]",
      "SHOWCASE_WORDS.none",
      "SHOWCASE_WORDS.ownNone",
      "SHOWCASE_WORDS.applyAll",
      "SHOWCASE_WORDS.applyAllNote",
      "SHOWCASE_WORDS.failed",
      "SHOWCASE_WORDS.moveEarlier",
      "SHOWCASE_WORDS.moveLater",
      "SHOWCASE_WORDS.remove",
      "SHOWCASE_WORDS.note",
    ]) {
      expect(webAll, `web ${key}`).toContain(key);
      expect(appAll, `app ${key}`).toContain(key);
    }
  });

  it("saves every tap at once, puts it back on failure, and has no Done", () => {
    for (const source of [web.dress, app.grid]) {
      expect(source).toContain("const optimistic = (");
      expect(source).toContain("undo();");
      expect(source).toContain("tapped(");
    }
    for (const source of [web.dress, app.sheet]) {
      expect(source).not.toMatch(/label="Done"|>\s*Done\s*</);
    }
  });

  it("gives a light haptic on the phone", () => {
    expect(app.grid).toContain("Haptics.selectionAsync()");
  });

  it("draws every option on the card itself", () => {
    expect(web.dress).toContain("worn={{ ...worn, [row]: option.slug }}");
    expect(app.sheet).toContain("face({ ...worn, [row]: option.slug }, SWATCH)");
  });
});

describe("the server", () => {
  it("stores a card's own picks in an additive column", () => {
    const sql = read("supabase/migrations/20261204090000_showcase_dress.sql");
    expect(sql).toContain(
      "add column if not exists dress jsonb not null default '{}'::jsonb",
    );
  });

  it("reads the shelf even before the column exists", () => {
    const profile = read("src/lib/players/profile.ts");
    expect(profile).toContain("note, dress");
    expect(profile).toContain(
      '"id, card_id, printing_id, position, frame_slug, holo_slug, note",',
    );
  });

  it("refuses a slug the player does not own", () => {
    const profile = read("src/lib/players/profile.ts");
    const fn = profile.slice(
      profile.indexOf("export async function dressShowcaseKind"),
    );
    expect(fn).toContain(
      "if (!ownsCosmetic(item, await ownedCosmetics(playerId))) return false;",
    );
  });

  it("answers the app's three new actions", () => {
    const route = read("src/app/api/v1/profile/route.ts");
    for (const action of [
      "showcase-dress-kind",
      "showcase-dress-whole",
      "showcase-move",
    ]) {
      expect(route).toContain(`z.literal("${action}")`);
      expect(route).toContain(`body.action === "${action}"`);
      expect(read("mobile/src/api.ts")).toContain(`action: "${action}"`);
    }
    expect(read("src/app/api/players/[playerId]/route.ts")).toContain(
      "dress: entry.dress,",
    );
  });
});

describe("the pickers put what is in the shop first", () => {
  it("sorts on-shelf cosmetics ahead of the rest of the catalogue", () => {
    const equips = readFileSync(
      resolve(import.meta.dirname, "../..", "src/lib/players/equips.ts"),
      "utf8",
    );
    expect(equips).toContain(
      ".sort((a, b) => Number(onShelf(b)) - Number(onShelf(a)))",
    );
    expect(equips).toContain(
      'return row.status === "live" && row.cost_embers > 0 && row.in_shop !== false;',
    );
  });
});
