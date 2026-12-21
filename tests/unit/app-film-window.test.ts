import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";

import { AHEAD, BEHIND, FilmWindow } from "../../mobile/src/film-window";

/**
 * Only the rows near the screen run their live rings (film-window.ts),
 * and a web view whose process died is made again (cosmetic-film.tsx).
 * Whether a ring is ever seen arriving is for a phone to say.
 */

const read = (path: string) =>
  readFileSync(resolve(import.meta.dirname, "../..", path), "utf8");

const SCREEN = 800;
const at = (y: number) => ({ y, height: 400 });

describe("which rows are live", () => {
  it("starts a row well before it is seen, and lets go of it later still", () => {
    const films = new FilmWindow(SCREEN);
    expect(films.keeps(at(SCREEN * (1 + AHEAD) - 1), false)).toBe(true);
    expect(films.keeps(at(SCREEN * (1 + AHEAD) + 1), false)).toBe(false);
    expect(films.keeps(at(SCREEN * (1 + AHEAD) + 1), true)).toBe(true);
    expect(films.keeps(at(SCREEN * (1 + BEHIND) + 1), true)).toBe(false);
  });

  it("counts rows behind the thumb the same way", () => {
    const films = new FilmWindow(SCREEN);
    films.scrolledTo(10_000);
    expect(films.keeps(at(10_000 - 400 - SCREEN * AHEAD + 1), false)).toBe(true);
    expect(films.keeps(at(0), true)).toBe(false);
  });

  it("measures rows from where the list starts", () => {
    const films = new FilmWindow(SCREEN);
    films.listAt(5000);
    expect(films.keeps(at(0), false)).toBe(false);
  });

  it("covered or away, keeps only what is on the screen and starts nothing", () => {
    const films = new FilmWindow(SCREEN);
    films.setAwake(false);
    expect(films.keeps(at(100), true)).toBe(true);
    expect(films.keeps(at(100), false)).toBe(false);
    expect(films.keeps(at(SCREEN + 1), true)).toBe(false);
  });

  it("asks the rows again only when something changed", () => {
    const films = new FilmWindow(SCREEN);
    const row = vi.fn();
    const stop = films.watch(row);
    films.scrolledTo(400);
    films.scrolledTo(400);
    films.setAwake(true);
    expect(row).toHaveBeenCalledTimes(1);
    stop();
    films.scrolledTo(800);
    expect(row).toHaveBeenCalledTimes(1);
  });
});

describe("where it is used", () => {
  it("wraps every row of the Feed and the Inbox", () => {
    for (const screen of ["home", "inbox"]) {
      const source = read(`mobile/src/screens/${screen}.tsx`);
      expect(source).toContain("const films = useFilmWindow();");
      expect(source).toContain("<NearFilms");
      expect(source).toContain("films.listAt(event.nativeEvent.layout.y)");
      expect(source).toContain("films.sized(event.nativeEvent.layout.height)");
    }
  });

  it("decides inside the film, so every cosmetic in a row follows", () => {
    const film = read("mobile/src/cosmetic-film.tsx");
    expect(film).toContain("return useFilmsLive() ? <Film {...props} /> : null;");
    expect(film).toContain("export const CosmeticFilm = memo(LiveFilm,");
    /* True outside a list: a profile and the shop always play. */
    expect(read("mobile/src/near-films.tsx")).toContain("createContext(true)");
  });
});

describe("a film whose process died", () => {
  it("is made again under a new key, hidden until it has drawn", () => {
    const film = read("mobile/src/cosmetic-film.tsx");
    expect(film.match(/key=\{life\}/g)).toHaveLength(2);
    expect(film.match(/onContentProcessDidTerminate=\{revive\}/g)).toHaveLength(2);
    expect(film.match(/onRenderProcessGone=\{revive\}/g)).toHaveLength(2);
    expect(film).toMatch(/opacity\.setValue\(0\);\s+setLife\(/);
    /* Not for ever, for a drawing that takes its own page down. */
    expect(film).toContain("if (quickDeaths.current >= QUICK_DEATHS) {");
  });
});
