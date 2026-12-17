import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { sanitizeSvg } from "@/lib/admin/svg-file";
import { tsxToArt } from "@/lib/admin/tsx-to-art";
import {
  hasShippedArt,
  isShippedFile,
  SHIPPED_ART,
  sceneFilmHeight,
  shippedArt,
} from "@/lib/players/shipped-art";
import { isWrapRing } from "@/lib/players/wrap-rings";

/**
 * Snow, Falling Embers and Ice, redrawn for launch (2026-12-03). The
 * founder: "making the snow scene better and more accurate, and the card
 * border more icy... fix the falling embers scene... needs to look
 * insane." This pins the plumbing: the drawings ship and match their
 * sources, both platforms read one list, and every surface that draws a
 * scene or a border falls back to the drawing by slug.
 */

const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");

describe("the shipped-art list", () => {
  it("is the same file on both platforms", () => {
    expect(read("mobile/src/shipped-art.ts")).toBe(
      read("src/lib/players/shipped-art.ts"),
    );
  });

  it("points at drawings that ship", () => {
    for (const path of Object.values(SHIPPED_ART)) {
      expect(existsSync(join(process.cwd(), "public", path))).toBe(true);
    }
  });

  it("knows its own and nothing else", () => {
    expect(hasShippedArt("scene-snow")).toBe(true);
    expect(hasShippedArt("scene-falling-embers")).toBe(true);
    expect(hasShippedArt("border-ice")).toBe(true);
    expect(hasShippedArt("border-lava-cracks")).toBe(true);
    expect(hasShippedArt("border-sapphire")).toBe(true);
    expect(hasShippedArt("pattern-hearts")).toBe(true);
    expect(hasShippedArt("ring-heart")).toBe(true);
    expect(hasShippedArt("border-lightning")).toBe(true);
    expect(hasShippedArt("bg-lightning-storm")).toBe(true);
    expect(hasShippedArt("ring-lightning")).toBe(false);
    expect(hasShippedArt("scene-rain")).toBe(false);
    expect(hasShippedArt("toString")).toBe(false);
    expect(hasShippedArt(null)).toBe(false);
    expect(shippedArt("border-ice")).toEqual({
      kind: "svg",
      url: "/cosmetics/border-ice.svg",
      artboard: null,
      stateMachine: null,
    });
    expect(
      isShippedFile({ url: "https://www.cardflare.gg/cosmetics/scene-snow.svg" }),
    ).toBe(true);
    expect(isShippedFile({ url: "/api/avatars/cosmetics/x.svg" })).toBe(false);
    expect(isShippedFile(null)).toBe(false);
  });
});

describe("a shipped scene's box", () => {
  it("covers the top of a tall block, never more than 4:3", () => {
    /* The app's profile block holds the whole card grid. */
    expect(sceneFilmHeight(393, 2400)).toBe(524);
    expect(sceneFilmHeight(390, 300)).toBe(300);
    expect(read("src/components/players/worn.tsx")).toContain(
      "aspect-[3/4] max-h-full w-full",
    );
    expect(read("mobile/src/cosmetic-paint.tsx")).toContain(
      "height={sceneFilmHeight(width, height)}",
    );
  });
});

describe.each([
  ["scene-snow", "xMidYMin slice"],
  ["scene-falling-embers", "xMidYMax slice"],
  ["border-ice", "none"],
  ["border-lava-cracks", "none"],
  ["border-white-pearl", "none"],
  ["border-sapphire", "none"],
  ["border-obsidian", "none"],
  ["border-ruby", "none"],
  ["border-emerald", "none"],
  ["pattern-hearts", "xMidYMid slice"],
  ["anim-heart-particles", "xMidYMid slice"],
  ["ring-heart", "xMidYMid meet"],
  ["aura-hearts", "xMidYMid meet"],
  ["border-lightning", "none"],
  ["pattern-lightning", "none"],
  ["anim-electric-arcs", "none"],
  ["ring-electric", "xMidYMid meet"],
  ["aura-static", "xMidYMid meet"],
  ["bg-lightning-storm", "xMidYMid slice"],
  ["pattern-star-shapes", "none"],
  ["anim-floating-stars", "none"],
  ["border-starfield", "none"],
  ["ring-starfield", "default"],
  ["aura-stars", "default"],
  ["scene-shooting-stars", "xMidYMin slice"],
])("the shipped %s drawing", (slug, fit) => {
  const source = read(`src/cosmetics/${slug}.tsx`);
  const shipped = read(`public/cosmetics/${slug}.svg`);

  it("matches what its source converts to today", () => {
    const rebuilt = tsxToArt(source, renderToStaticMarkup);
    expect(rebuilt.ok).toBe(true);
    if (!rebuilt.ok) return;
    expect(rebuilt.kind).toBe("svg");

    const clean = sanitizeSvg(rebuilt.markup);
    expect(clean.ok).toBe(true);
    if (!clean.ok) return;

    expect(shipped).toBe(clean.svg);
  });

  it("is light enough to sit behind a profile", () => {
    expect(new TextEncoder().encode(shipped).length).toBeLessThan(80_000);
  });

  it("places itself in any box, and animates without script", () => {
    /* No width or height: the film draws it with object-fit fill and
       this attribute decides the fit. */
    if (fit === "default") {
      /* A ring or an aura is square in a square film: the default fit. */
      expect(shipped.slice(0, shipped.indexOf(">"))).not.toContain(
        "preserveAspectRatio",
      );
    } else {
      expect(shipped).toContain(`preserveAspectRatio="${fit}"`);
    }
    expect(shipped.slice(0, shipped.indexOf(">"))).not.toMatch(/\s(width|height)=/);
    expect(shipped).toContain("@keyframes");
    expect(shipped).not.toMatch(/<script|on[a-z]+=/i);
    expect(shipped).toContain("prefers-reduced-motion");
    /* Cheap to play: no filters on anything that moves. */
    expect(shipped).not.toContain("<filter");
  });
});

describe("the catalogue switch", () => {
  const sql = read("supabase/migrations/20261203180000_launch_art.sql");

  const lava = read("supabase/migrations/20261206090000_lava_cracks_art.sql");

  const gems = read("supabase/migrations/20261216110000_five_mana_gems.sql");
  const GEMS = [
    "border-white-pearl",
    "border-sapphire",
    "border-obsidian",
    "border-ruby",
    "border-emerald",
  ];

  const hearts = read("supabase/migrations/20261217090000_hearts.sql");
  const HEARTS: Record<string, [string, number]> = {
    "pattern-hearts": ["rare", 100],
    "anim-heart-particles": ["rare", 90],
    "ring-heart": ["epic", 200],
    "aura-hearts": ["epic", 150],
  };
  const storm = read("supabase/migrations/20261217110000_lightning.sql");
  const STORM: [string, string, number][] = [
    ["border-lightning", "legendary", 250],
    ["ring-electric", "epic", 200],
    ["aura-static", "epic", 110],
    ["bg-lightning-storm", "epic", 80],
    ["pattern-lightning", "rare", 100],
    ["anim-electric-arcs", "rare", 90],
  ];

  it("makes all three drawings, carrying only their own art", () => {
    expect(sql).toContain("art_kind = 'svg'");
    /* The launch three only: every later drawing has its own migration. */
    for (const slug of ["scene-snow", "scene-falling-embers", "border-ice"]) {
      expect(sql).toContain(`when '${slug}' then '${SHIPPED_ART[slug]}'`);
    }
    expect(sql).toContain("rive_path = null");
    expect(sql).toContain("html_path = null");
    expect(sql).toContain(
      "where slug in ('scene-snow', 'scene-falling-embers', 'border-ice')",
    );
  });

  it("makes Lava Cracks a drawing too, carrying only its own art", () => {
    expect(lava).toContain("art_kind = 'svg'");
    expect(lava).toContain(`svg_path = '${SHIPPED_ART["border-lava-cracks"]}'`);
    expect(lava).toContain("rive_path = null");
    expect(lava).toContain("html_path = null");
    expect(lava).toContain("where slug = 'border-lava-cracks';");
  });

  it("makes the Five Mana Gems drawings, each in one statement, still drafts", () => {
    for (const slug of GEMS) {
      const statement = gems.slice(
        gems.lastIndexOf(
          "update public.cosmetics",
          gems.indexOf(`where slug = '${slug}';`),
        ),
        gems.indexOf(`where slug = '${slug}';`),
      );
      expect(statement).toContain(
        `set art_kind = 'svg', svg_path = '${SHIPPED_ART[slug]}', rive_path = null,`,
      );
      expect(statement).toContain("html_path = null, rarity = 'epic'");
    }
    /* A pilot: nothing goes live from here. */
    expect(gems).not.toMatch(/status\s*=\s*'live'/);
    expect(gems).toContain(`array[${GEMS.map((slug) => `'${slug}'`).join(", ")}]`);
    expect(gems).toContain("'draft'");
    expect(gems).toContain("on conflict (slug) do nothing;");
  });

  it("makes the Storm Collection drawings, each in one statement, still drafts", () => {
    for (const [slug, rarity, embers] of STORM) {
      const end = storm.indexOf(`where slug = '${slug}';`);
      expect(end).toBeGreaterThan(0);
      const statement = storm.slice(
        storm.lastIndexOf("update public.cosmetics", end),
        end,
      );
      expect(statement).toContain(
        `set art_kind = 'svg', svg_path = '${SHIPPED_ART[slug]}', rive_path = null,`,
      );
      expect(statement).toContain(
        `html_path = null, rarity = '${rarity}', cost_embers = ${embers}`,
      );
    }
    /* Nothing goes live from here. */
    expect(storm).not.toMatch(/status\s*=/);
    expect(storm).toContain(
      `array[${["border-lightning", "pattern-lightning", "anim-electric-arcs", "ring-electric", "aura-static", "bg-lightning-storm"].map((slug) => `'${slug}'`).join(", ")}]`,
    );
    /* A quarter off the pieces apart, to the nearest 10 below. */
    const apart = STORM.reduce((sum, [, , embers]) => sum + embers, 0);
    expect(storm).toContain(
      `  ${Math.floor((apart * 0.75) / 10) * 10},\n  999,\n  'draft'`,
    );
    expect(storm).toContain("on conflict (slug) do nothing;");
  });

  it("makes the Heartbeat drawings, each in one statement, priced by rarity, still drafts", () => {
    for (const [slug, [rarity, embers]] of Object.entries(HEARTS)) {
      const end = hearts.indexOf(`where slug = '${slug}';`);
      expect(end).toBeGreaterThan(-1);
      const statement = hearts.slice(
        hearts.lastIndexOf("update public.cosmetics", end),
        end,
      );
      expect(statement).toContain(
        `set art_kind = 'svg', svg_path = '${SHIPPED_ART[slug]}', rive_path = null,`,
      );
      expect(statement).toContain(
        `html_path = null, rarity = '${rarity}', cost_embers = ${embers}`,
      );
    }
    /* Nothing goes live from here. */
    expect(hearts).not.toMatch(/status\s*=\s*'live'/);
    const slugs = Object.keys(HEARTS);
    expect(hearts).toContain(`array[${slugs.map((slug) => `'${slug}'`).join(", ")}]`);
    /* The set: a quarter off the pieces, rounded down to the nearest 10. */
    const apart = Object.values(HEARTS).reduce((sum, [, embers]) => sum + embers, 0);
    expect(hearts).toContain(
      `  ${Math.floor((apart * 0.75) / 10) * 10},\n  999,\n  'draft'`,
    );
    expect(hearts).toContain("'heartbeat-set'");
    expect(hearts).toContain("on conflict (slug) do nothing;");
  });

  it("keeps the Heart ring off the picture: it is not a wrap ring", () => {
    expect(isWrapRing("ring-heart")).toBe(false);
  });

  it("keeps the Hearts aura off the face: it masks its own middle out", () => {
    const aura = read("public/cosmetics/aura-hearts.svg");
    /* The film is laid over the avatar at -22%: the picture runs to 139. */
    expect(aura).toMatch(/<mask[^>]*>[\s\S]*<circle cx="200" cy="200" r="140"/);
  });
});

describe("the Starfall switch", () => {
  const stars = read("supabase/migrations/20261217100000_stars.sql");
  const STARS: Record<string, [string, number]> = {
    "pattern-star-shapes": ["rare", 100],
    "anim-floating-stars": ["rare", 90],
    "border-starfield": ["epic", 150],
    "ring-starfield": ["epic", 200],
    "aura-stars": ["epic", 150],
    "scene-shooting-stars": ["legendary", 250],
  };

  it.each(Object.entries(STARS))(
    "makes %s a drawing at its rarity and price, in one statement",
    (slug, [rarity, embers]) => {
      expect(SHIPPED_ART[slug]).toBe(`/cosmetics/${slug}.svg`);
      const end = stars.indexOf(`where slug = '${slug}';`);
      expect(end).toBeGreaterThan(-1);
      const statement = stars.slice(
        stars.lastIndexOf("update public.cosmetics", end),
        end,
      );
      expect(statement).toContain(
        `set art_kind = 'svg', svg_path = '${SHIPPED_ART[slug]}', rive_path = null,`,
      );
      expect(statement).toContain(
        `html_path = null, rarity = '${rarity}', cost_embers = ${embers}`,
      );
    },
  );

  it("leaves every piece a draft and adds the set as a draft, once", () => {
    /* Nothing goes live from here. */
    expect(stars).not.toMatch(/status\s*=/);
    expect(stars).toContain("'starfall-set',\n  'Starfall Collection',");
    for (const slug of Object.keys(STARS)) expect(stars).toContain(`'${slug}'`);
    /* A quarter off the pieces' 940, to the nearest 10, and $9.99. */
    const apart = Object.values(STARS).reduce((sum, [, embers]) => sum + embers, 0);
    expect(apart).toBe(940);
    expect(stars).toContain("  700,\n  999,\n  'draft'\n)");
    expect(stars).toContain("on conflict (slug) do nothing;");
  });
});

describe("every surface draws the drawing", () => {
  it("on the website, by slug when no file came", () => {
    const worn = read("src/components/players/worn.tsx");
    expect(worn).toContain("const film = rive?.scene ?? shippedArt(worn.scene);");
    expect(worn).toContain("const film = rive?.[kind] ?? shippedArt(worn[kind]);");
    expect(read("src/components/players/cosmetic-art.tsx")).toContain(
      "const shipped = isShippedFile(art) ? art : shippedArt(slug);",
    );
    expect(read("src/app/cosmetic-player/page.tsx")).toContain('fitParam === "fill"');
  });

  it("in the app, by slug, in a film that fills its box", () => {
    expect(read("mobile/src/cosmetic-paint.tsx")).toContain(
      "const film = shippedArt(scene);",
    );
    expect(read("mobile/src/cosmetic-card.tsx")).toContain(
      "const edgeFilm = edge ? shippedArt(edge) : null;",
    );
    expect(read("mobile/src/cosmetic-film.tsx")).toContain(
      'if (fit) query.set("fit", fit);',
    );
    expect(read("mobile/src/screens/customize.tsx")).toContain(
      "item.art && !hasShippedArt(item.slug)",
    );
  });
});

/*
 * Holo patterns, card animations and showcase backgrounds are being
 * redrawn as drawings. Each of the three must ask shippedArt on BOTH
 * platforms, draw the drawing instead of its CSS / Skia, and fall back
 * to that CSS / Skia for every slug without one.
 */
describe("a drawn pattern, animation or background draws on both platforms", () => {
  const worn = read("src/components/players/worn.tsx");
  const preview = read("src/components/players/cosmetic-art.tsx");
  const paint = read("mobile/src/cosmetic-paint.tsx");
  const body = (source: string, name: string) => {
    const start = source.indexOf(`export function ${name}(`);
    expect(start, name).toBeGreaterThan(-1);
    const next = source.indexOf("\nexport function ", start + 1);
    return source.slice(start, next === -1 ? undefined : next);
  };

  it("on the website: worn cards and backdrops ask shippedArt by slug", () => {
    /* Pattern and animation ride the card shell's film loop. */
    expect(worn).toContain('(["border", "pattern", "animation"] as const)');
    expect(worn).toContain("const film = rive?.[kind] ?? shippedArt(worn[kind]);");
    /* ...and their CSS steps aside for the drawing. */
    expect(worn).toContain("hasShippedArt(worn.pattern) ? null : worn.pattern");
    expect(worn).toContain("hasShippedArt(worn.animation) ? null : worn.animation");
    expect(worn).toContain("pattern && `cfa-${pattern}`");
    expect(worn).toContain("animation && `cfa-${animation}`");
    /* The backdrop draws a shipped background with no file. */
    expect(body(worn, "WornBackdrop")).toContain(
      "const film = rive?.background ?? shippedArt(background);",
    );
    expect(body(worn, "backgroundClass")).toContain("!hasShippedArt(worn.background)");
    for (const path of [
      "src/components/players/showcase-shelf.tsx",
      "src/components/shop/look-preview.tsx",
    ]) {
      const source = read(path);
      const calls = source.match(/<WornBackdrop [^>]*\/>/g) ?? [];
      expect(calls.length, path).toBeGreaterThan(0);
      for (const call of calls) expect(call, path).toContain("background={");
    }
  });

  it("on the website: preview tiles draw all three from the drawing", () => {
    expect(preview).toContain(
      'if (shipped && (kind === "pattern" || kind === "animation")) {',
    );
    expect(preview).toContain('if (shipped && kind === "background") {');
  });

  it("in the app: each component asks shippedArt before Skia", () => {
    const pattern = body(paint, "WornPattern");
    expect(pattern).toContain("const film = shippedArt(pattern);");
    expect(pattern.indexOf("shippedArt(pattern)")).toBeLessThan(
      pattern.indexOf("PATTERN_ART["),
    );
    const background = body(paint, "WornBackground");
    expect(background).toContain("const film = shippedArt(background);");
    expect(background.indexOf("shippedArt(background)")).toBeLessThan(
      background.indexOf("BACKGROUND_ART["),
    );
    const animation = body(paint, "WornAnimation");
    expect(animation).toContain("const film = shippedArt(animation);");
    expect(animation.indexOf("shippedArt(animation)")).toBeLessThan(
      animation.indexOf("kit.Animation"),
    );
    /* Over the face, inside the edge, at the face's corners. */
    expect(animation).toContain("width={width - inset * 2}");
    expect(animation).toContain("radius={faceRadius}");
    /* All three draw in the bundled film, filling and clipped. */
    expect(paint).toMatch(
      /function ShippedFace[\s\S]*overflow: "hidden"[\s\S]*<CosmeticFilm art=\{film\} width=\{width\} height=\{height\} fit="fill" \/>/,
    );
    /* No Skia flame edge stands in for a drawn animation. */
    expect(body(paint, "drawsAnimationEdge")).toContain("!hasShippedArt(slug)");
  });

  it("in the app: every screen's 'has art' check says yes for a drawing", () => {
    for (const name of ["drawsPattern", "drawsBackground", "drawsAnimation"]) {
      expect(body(paint, name), name).toMatch(/return hasShippedArt\(slug\) \|\|/);
    }
  });
});
