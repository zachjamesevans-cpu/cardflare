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

  it("wears only the card's own picks: nothing absent falls back to the profile", () => {
    /* The founder (2026-12-02): "it still is defaulting to showing the
       hearts on my cards automatically." A card starts plain. */
    expect(wornOnCard({})).toEqual({ border: null, pattern: null, animation: null });
    expect(wornOnCard({ border: "border-lava-cracks", pattern: null })).toEqual({
      border: "border-lava-cracks",
      pattern: null,
      animation: null,
    });
    expect(wornOnCard(undefined)).toEqual({
      border: null,
      pattern: null,
      animation: null,
    });
    expect(wornOnCard.length).toBe(1);
  });

  it("is never handed the profile's equips by a screen that draws a card", () => {
    for (const path of [
      "src/components/players/showcase-viewer.tsx",
      "src/components/players/showcase-dress.tsx",
      "mobile/src/showcase-grid.tsx",
    ]) {
      const source = read(path);
      expect(source, path).toContain("wornOnCard(");
      expect(source, path).not.toMatch(/wornOnCard\([^)]*,/);
    }
  });

  it("applies to all by writing every card's dress, never the profile's equips", () => {
    const profile = read("src/lib/players/profile.ts");
    const fn = profile.slice(
      profile.indexOf("export async function dressWholeShowcase"),
      profile.indexOf("export async function moveShowcaseCard"),
    );
    expect(fn).not.toContain("setEquip(");
    expect(fn).toContain(".update({ dress })");
    expect(fn).toContain("ownsCosmetic(item, owned)");
    for (const path of [
      "src/components/players/showcase-dress.tsx",
      "mobile/src/showcase-grid.tsx",
    ]) {
      const source = read(path);
      const apply = source.slice(source.indexOf("const applyAll = () => {"));
      const body = apply.slice(0, apply.indexOf("\n  };"));
      expect(body, path).toContain("dress: { ...look }");
      expect(body, path).not.toContain("setEquips");
    }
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
  const webAll =
    web.shelf + web.dress + read("src/components/players/showcase-viewer.tsx");
  const appAll = app.grid + app.sheet + read("mobile/src/showcase-zoom.tsx");

  it("uses the same words on both, from the shared module", () => {
    for (const key of [
      "SHOWCASE_WORDS.emptyOwnTitle",
      "SHOWCASE_WORDS.emptyOwnBody",
      "SHOWCASE_WORDS.emptyTheirs",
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
      "SHOWCASE_WORDS.edit",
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
    /* On the shelf: priced and on sale now (live, in_shop and released,
       onSaleNow in shop-rules.ts). */
    expect(equips).toContain("return row.cost_embers > 0 && onSaleNow(row, now);");
  });
});

describe("Add a card is the usual search, exactly", () => {
  /* The founder (2026-12-02): "the showcase search feature is god awful.
     needs to pull up the usual search we have to make it simple", then
     "i cant click on their alt arts. it just does the base art. copy the
     search function exactly please." */
  it("on the web, opens the real card view, whose button adds the art on show", () => {
    const form = read("src/components/players/add-showcase-form.tsx");
    expect(form).toContain('import("@/components/feed/everything-search")');
    expect(form).toContain("<EverythingSearch showcaseReturn={back}");
    expect(form).not.toContain("CardSearch");
    expect(form).not.toContain("addShowcaseAction");

    const search = read("src/components/feed/everything-search.tsx");
    expect(search).toContain("`/cards/${card.id}?showcase=${encodeURIComponent(");
    expect(search).not.toContain("onPickCard");

    for (const path of [
      "src/app/cards/[cardId]/page.tsx",
      "src/app/@modal/(.)cards/[cardId]/page.tsx",
    ]) {
      expect(read(path), path).toContain("showcaseReturn={showcaseReturn}");
    }
    const page = read("src/components/cards/card-page.tsx");
    expect(page).toContain("<AddToShowcaseButton");
    expect(page).toContain("returnTo={showcaseReturn}");
    const button = read("src/components/cards/add-to-showcase-button.tsx");
    expect(button).toContain("const printingId = shownArtPrinting;");
    expect(button).toContain("addShowcaseCardAction(cardId, printingId)");
    expect(button).toContain("SHOWCASE_WORDS.addThis");
  });

  it("in the app, opens the real Card screen, whose button adds the art on show", () => {
    const sheet = read("mobile/src/add-to-showcase.tsx");
    expect(sheet).toContain("<SearchLabScreen showcase");
    const search = read("mobile/src/screens/search-lab.tsx");
    expect(search).toContain("? { cardId: card.cardId, showcase: true }");
    const card = read("mobile/src/screens/card.tsx");
    expect(card).toContain("label={SHOWCASE_WORDS.addThis}");
    expect(card).toContain("const printingId = shownPrinting;");
    expect(card).toContain("addToShowcase(card.cardId, printingId)");
    expect(read("mobile/App.tsx")).toContain("showcase={route.params.showcase}");
    expect(read("mobile/src/showcase-grid.tsx")).toContain(
      'navigation.navigate("ShowcaseSearch")',
    );
  });

  it("stores the printing picked, on both servers", () => {
    const actions = read("src/lib/players/showcase-actions.ts");
    expect(actions).toContain("await addToShowcase(playerId, cardId, printingId)");
    const route = read("src/app/api/v1/profile/route.ts");
    expect(route).toContain("body.printingId ?? null");
  });

  it("titles the search the same on both", () => {
    expect(read("src/components/players/add-showcase-form.tsx")).toContain(
      'title="Add to showcase"',
    );
    expect(read("mobile/src/add-to-showcase.tsx")).toContain("Add to showcase");
  });
});

describe("Add to showcase is instant, ahead of the server", () => {
  /* The founder (2026-12-02): "when clicking add card to showcase, it
     takes like 3 seconds for it to load. can u make it more instant,
     even before the server actually puts it there?" */
  it("on the web, lays the card on the grid and closes before the write answers", () => {
    const button = read("src/components/cards/add-to-showcase-button.tsx");
    expect(button).toContain("beginShowcaseAdd(");
    expect(button).toContain("settleShowcaseAdd(key, outcome.id)");
    expect(button).toContain("failShowcaseAdd(");
    /* Nothing awaited, nothing refreshed: the profile underneath is kept. */
    expect(button).not.toContain("await ");
    expect(button).not.toContain("router.refresh()");
    expect(button).toContain("if (closeModal) closeModal();");
    const actions = read("src/lib/players/showcase-actions.ts");
    const add = actions.slice(
      actions.indexOf("export async function addShowcaseCardAction"),
    );
    expect(add.slice(0, add.indexOf("\n}\n"))).not.toContain("repaint()");
    const grid = read("src/components/players/showcase-dress.tsx");
    expect(grid).toContain("useShowcasePending()");
    expect(grid).toContain("key={showcaseTileKey(card.id)}");
  });

  it("in the app, the same: drawn at once, the profile not read again", () => {
    const card = read("mobile/src/screens/card.tsx");
    expect(card).toContain("beginShowcaseAdd(");
    expect(card).toContain("settleShowcaseAdd(key, result.id)");
    expect(card).not.toContain("await addToShowcase");
    const grid = read("mobile/src/showcase-grid.tsx");
    expect(grid).toContain("useShowcasePending()");
    expect(grid).toContain("key={showcaseTileKey(card.id)}");
    expect(grid).not.toContain("takeShowcaseAdded");
  });

  it("the server names the new row, for the card already drawn", () => {
    expect(read("src/lib/players/profile.ts")).toContain(
      "return { ok: true, id: row.id };",
    );
    expect(read("src/app/api/v1/profile/route.ts")).toContain(
      "Response.json({ ok: true, id: outcome.id })",
    );
  });
});
