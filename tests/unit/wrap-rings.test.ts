import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import {
  isWrapRing,
  shippedRingArt,
  WRAP_RINGS,
  wrapsPicture,
} from "@/lib/players/wrap-rings";

/**
 * Inferno and Frozen, drawn as Discord-style wraps (2026-12-03). The
 * founder: "discord has full wraps around the profile pic, and
 * sometimes obstructs them. make them both better go".
 *
 * The geometry (how far onto the picture, never the middle) is pinned
 * in rive-cosmetics.test.ts and app-avatar-geometry.test.ts. This file
 * pins the plumbing: one list on both platforms, the art switch in the
 * catalogue, and every surface that previews a ring getting the file.
 */

const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");

describe("the wrap-ring list", () => {
  it("is the same file on both platforms", () => {
    expect(read("mobile/src/wrap-rings.ts")).toBe(
      read("src/lib/players/wrap-rings.ts"),
    );
  });

  it("points at drawings that ship", () => {
    for (const path of Object.values(WRAP_RINGS)) {
      expect(existsSync(join(process.cwd(), "public", path))).toBe(true);
    }
  });

  it("knows its own and nothing else", () => {
    expect(isWrapRing("ring-inferno")).toBe(true);
    expect(isWrapRing("ring-frozen")).toBe(true);
    expect(isWrapRing("ring-lightning")).toBe(false);
    expect(isWrapRing("toString")).toBe(false);
    expect(isWrapRing(null)).toBe(false);
    expect(shippedRingArt("ring-frozen")).toEqual({
      kind: "svg",
      url: "/cosmetics/ring-frozen.svg",
      artboard: null,
      stateMachine: null,
    });
    expect(shippedRingArt("ring-lightning")).toBeNull();
  });

  it("decides by the file when there is one", () => {
    /* The app's API stamps art with our origin. Same drawing. */
    expect(
      wrapsPicture(null, {
        url: "https://www.cardflare.gg/cosmetics/ring-inferno.svg",
      }),
    ).toBe(true);
    expect(wrapsPicture("ring-frozen", { url: "/cosmetics/ring-frozen.svg?v=2" })).toBe(
      true,
    );
    /* Lightning keeps the rule it always had. */
    expect(
      wrapsPicture("ring-lightning", { url: "/cosmetics/ring-lightning.svg" }),
    ).toBe(false);
    /* A file dropped in later for one of these slugs was not drawn to
       overlap, so it does not. */
    expect(wrapsPicture("ring-inferno", { url: "/api/avatars/cosmetics/x.svg" })).toBe(
      false,
    );
    expect(wrapsPicture("ring-inferno", null)).toBe(true);
  });
});

describe("the catalogue switch", () => {
  const sql = read("supabase/migrations/20261203120000_wrap_rings.sql");

  it("makes both rings drawings, carrying only their own art", () => {
    expect(sql).toContain("art_kind = 'svg'");
    expect(sql).toContain("when 'ring-inferno' then '/cosmetics/ring-inferno.svg'");
    expect(sql).toContain("when 'ring-frozen' then '/cosmetics/ring-frozen.svg'");
    /* cosmetics_art_source_check: an svg row has no other kind's file. */
    expect(sql).toContain("rive_path = null");
    expect(sql).toContain("html_path = null");
    expect(sql).toContain("where slug in ('ring-inferno', 'ring-frozen')");
  });
});

describe("every preview draws the file", () => {
  it("sends the art with each shop item, and the app types it", () => {
    expect(read("src/lib/shop/shop.ts")).toContain("art: artFileOf(row),");
    expect(read("mobile/src/api.ts")).toMatch(
      /requiresEarned: number \| null;[\s\S]{0,400}art\?: ArtFile \| null;/,
    );
  });

  it("hands the app's shop drawings the files", () => {
    const art = read("mobile/src/shop-art.tsx");
    expect(art).toContain("owner.art?.[slug]");
    /* Tiles, bundles and the try-on / locker preview all ask. */
    expect((art.match(/fileFor\(owner, "ringArt"/g) ?? []).length).toBe(3);
    expect(read("mobile/src/screens/shop.tsx")).toContain(
      "item.art ? [[item.slug, item.art]",
    );
  });

  it("shows them in demo mode", () => {
    expect(read("mobile/src/demo/demo-shop.ts")).toContain(
      "art: shippedRingArt(slug) ?? shippedArt(slug),",
    );
    expect(read("mobile/src/demo/demo-server.ts")).toContain(
      "shippedRingArt(item.slug)",
    );
    expect(read("mobile/src/demo/demo-world.ts")).toContain(
      "ringArt: shippedRingArt(p.ring),",
    );
  });

  it("falls back to the shipped drawing by slug on both platforms", () => {
    expect(read("src/components/players/player-avatar.tsx")).toContain(
      "const ringFilm = ringArt ?? shippedRingArt(ring);",
    );
    expect(read("src/components/players/avatar-form.tsx")).toContain(
      "const ringFilm = ringArt ?? shippedRingArt(ring);",
    );
    expect(read("src/components/players/cosmetic-art.tsx")).toContain(
      'const art = file ?? (kind === "ring" ? shippedRingArt(slug) : null);',
    );
    expect(read("mobile/src/player-avatar.tsx")).toContain(
      "const ringFilm = ringArt ?? shippedRingArt(ring);",
    );
  });
});
