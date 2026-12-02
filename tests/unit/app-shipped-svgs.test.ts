import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { appSvgModule } from "../../scripts/app-svg-module";
import { SHIPPED_SVGS } from "../../mobile/src/shipped-art-svgs";
import { SHIPPED_ART } from "@/lib/players/shipped-art";
import { WRAP_RINGS } from "@/lib/players/wrap-rings";

/**
 * The app draws the shipped drawings from its own bundle
 * (mobile/src/shipped-art-svgs.ts), not from the live site - the
 * founder's "it loads the old inferno and ice for a second before
 * showing the new one". A bundled copy is only right while it IS the
 * file the website serves, so this fails the moment they drift.
 */
describe("the app's bundled drawings", () => {
  const root = process.cwd();

  it("is exactly what `npm run cosmetics:svg` would generate", () => {
    const committed = readFileSync(
      join(root, "mobile/src/shipped-art-svgs.ts"),
      "utf8",
    );
    expect(committed).toBe(appSvgModule(root));
  });

  it("carries every shipped drawing, byte for byte", () => {
    const paths = [...Object.values(WRAP_RINGS), ...Object.values(SHIPPED_ART)];
    for (const path of paths) {
      expect(SHIPPED_SVGS[path]).toBe(readFileSync(join(root, "public", path), "utf8"));
    }
    expect(Object.keys(SHIPPED_SVGS).sort()).toEqual([...new Set(paths)].sort());
  });

  it("is what the film draws from, inline, on our own origin", () => {
    const film = readFileSync(join(root, "mobile/src/cosmetic-film.tsx"), "utf8");
    expect(film).toContain('from "./shipped-art-svgs"');
    expect(film).toContain("baseUrl: FILM_BASE");
    /* Hidden until ready, then faded in: never the old look first. */
    expect(film).toContain("FADE_MS");
  });
});
