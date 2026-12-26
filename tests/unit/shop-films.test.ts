import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { FilmWindow } from "../../mobile/src/film-window";

const read = (path: string) => readFileSync(path, "utf8");

/*
 * The shop played every drawn cosmetic at once, each its own web view.
 * The founder (2026-12-25): "the store graphics runs at like 5 frames
 * per second". Now only art near the screen plays, as the Feed's does.
 */
describe("the shop's live art", () => {
  const shop = read("mobile/src/screens/shop.tsx");

  it("keeps a tight window: half a screen ahead, a screen behind", () => {
    expect(shop).toContain("const SHOP_FILM_RANGE = { ahead: 0.5, behind: 1 };");
    const films = new FilmWindow(800, 0.5, 1);
    films.scrolledTo(0);
    /* On screen and just below: live. */
    expect(films.keeps({ y: 100, height: 200 }, false)).toBe(true);
    expect(films.keeps({ y: 1100, height: 200 }, false)).toBe(true);
    /* Two screens down: not started. */
    expect(films.keeps({ y: 2400, height: 200 }, false)).toBe(false);
    /* Once started, kept until a screen past it. */
    films.scrolledTo(1000);
    expect(films.keeps({ y: 100, height: 200 }, true)).toBe(true);
    films.scrolledTo(1200);
    expect(films.keeps({ y: 100, height: 200 }, true)).toBe(false);
  });

  it("keeps the Feed's own reach as it was", () => {
    const feed = new FilmWindow(800);
    feed.scrolledTo(0);
    expect(feed.keeps({ y: 2000, height: 200 }, false)).toBe(true);
  });

  it("wraps the drop, every grid tile and the sets in a window fed by the scroll", () => {
    expect(shop).toContain("<NearFilms films={films} first>");
    /* The grid's first tiles play from their first frame only when no
       drop leads the page: the first visible collection goes first. */
    expect(shop).toMatch(
      /<NearFilms key=\{item\.slug\} films=\{films\} first=\{firstOnScreen && index < 4\}/,
    );
    expect(shop).toContain("firstOnScreen={!shop.drop}");
    expect(shop).toMatch(/<NearFilms films=\{films\}>\s*<SetsRow/);
    expect(shop).toContain(
      "onScroll={(event) => scrolled(event.nativeEvent.contentOffset.y)}",
    );
    expect(shop).toContain("gridFilms.listAt(styleAt + y)");
  });
});
