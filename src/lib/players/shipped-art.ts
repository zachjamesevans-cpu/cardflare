/**
 * Shipped art: catalogue cosmetics whose drawing lives in the repo
 * (launch, 2026-12-03). Shared by the website and the app, twinned word
 * for word at mobile/src/shipped-art.ts.
 *
 * The founder, on the launch six: "making the snow scene better and
 * more accurate, and the card border more icy, and then fix the falling
 * embers scene... its just basically fire emojis with red dots in the
 * background". A tiled CSS glyph cannot be a snowfall, so these three
 * are drawings (src/cosmetics/*.tsx, built into public/cosmetics by
 * `npm run cosmetics:svg`), each animating itself.
 *
 * The slug is enough: a surface that has no file from the catalogue for
 * one of these (the migration has not run, a preview drawn by slug)
 * still draws the drawing. The `.cfa-` CSS for each stays as the
 * stand-in a phone shows while the drawing loads.
 *
 * How each sits: a SCENE is laid over its whole block, and a BORDER is
 * laid over the card it frames, ON TOP of the CSS edge (which keeps the
 * card's padding and glow). Both are drawn with object-fit `fill`, so
 * the drawing's own preserveAspectRatio decides the fit: snow covers
 * from the top, embers from the bottom, the ice frame stretches to the
 * card.
 *
 * A holo PATTERN, a card ANIMATION and a showcase BACKGROUND can ship a
 * drawing too, and then the drawing is the whole look: no `.cfa-` CSS
 * (web) or Skia (app) is drawn under it. A pattern or animation is laid
 * over the card (in the app, over the face inside its edge, clipped to
 * the face's corners), a background over its whole block. Same `fill`
 * rule, so a background that should cover its block says
 * preserveAspectRatio="xMidYMid slice". Any slug not listed here keeps
 * its CSS and Skia art.
 *
 * Pure: no server, no React, so both platforms and the tests read the
 * same file.
 */

/** The art each shipped cosmetic draws with, in public/cosmetics. */
export const SHIPPED_ART: Record<string, string> = {
  "scene-snow": "/cosmetics/scene-snow.svg",
  "scene-falling-embers": "/cosmetics/scene-falling-embers.svg",
  "border-ice": "/cosmetics/border-ice.svg",
  "border-lava-cracks": "/cosmetics/border-lava-cracks.svg",
  /* Five Mana Gems (2026-12-16): the five gem borders, redrawn at Epic. */
  "border-white-pearl": "/cosmetics/border-white-pearl.svg",
  "border-sapphire": "/cosmetics/border-sapphire.svg",
  "border-obsidian": "/cosmetics/border-obsidian.svg",
  "border-ruby": "/cosmetics/border-ruby.svg",
  "border-emerald": "/cosmetics/border-emerald.svg",
  /* Starfall (2026-12-17): the Stars family, redrawn. A PATTERN and an
     ANIMATION are laid over the card face like a border, a RING is
     drawn in the 400 box at radius 152 (not a wrap ring: it stops at
     the picture's edge), and an AURA in the avatar's film box, clear of
     the picture out to radius 150. */
  "pattern-star-shapes": "/cosmetics/pattern-star-shapes.svg",
  "anim-floating-stars": "/cosmetics/anim-floating-stars.svg",
  "border-starfield": "/cosmetics/border-starfield.svg",
  "ring-starfield": "/cosmetics/ring-starfield.svg",
  "aura-stars": "/cosmetics/aura-stars.svg",
  "scene-shooting-stars": "/cosmetics/scene-shooting-stars.svg",
  /* Storm Collection (2026-12-17): the Lightning family, redrawn. */
  "border-lightning": "/cosmetics/border-lightning.svg",
  "pattern-lightning": "/cosmetics/pattern-lightning.svg",
  "anim-electric-arcs": "/cosmetics/anim-electric-arcs.svg",
  "ring-electric": "/cosmetics/ring-electric.svg",
  "aura-static": "/cosmetics/aura-static.svg",
  "bg-lightning-storm": "/cosmetics/bg-lightning-storm.svg",
  /* Heartbeat (2026-12-17): the hearts family, redrawn. The holo and
     the animation are laid over the card face; the ring and the aura
     are drawn round the picture in the 400 box (the ring stops at the
     picture's edge, the aura masks its own middle out). */
  "pattern-hearts": "/cosmetics/pattern-hearts.svg",
  "anim-heart-particles": "/cosmetics/anim-heart-particles.svg",
  "ring-heart": "/cosmetics/ring-heart.svg",
  "aura-hearts": "/cosmetics/aura-hearts.svg",
};

/**
 * How tall a shipped scene may be, as a multiple of its width.
 *
 * A profile block can be thousands of points tall - on the phone it
 * holds the whole card grid - and a scene stretched over all of it
 * would scale by HEIGHT, three times too big, with the fire buried
 * under the cards. So a scene covers the top of its block, never more
 * than 4:3 tall, where the cover, the picture and the name are. The
 * drawings fade out before their bottom edge so the cut never shows.
 */
export const SCENE_MAX_ASPECT = 4 / 3;

/** The height a shipped scene is drawn at, over a block this size. */
export function sceneFilmHeight(width: number, height: number): number {
  return Math.min(height, Math.round(width * SCENE_MAX_ASPECT));
}

/** Whether this slug draws from a shipped drawing. */
export function hasShippedArt(slug: string | null | undefined): boolean {
  return Boolean(slug && Object.prototype.hasOwnProperty.call(SHIPPED_ART, slug));
}

/** The shipped drawing for a slug, or null for any other slug. */
export function shippedArt(slug: string | null | undefined): {
  kind: "svg";
  url: string;
  artboard: null;
  stateMachine: null;
} | null {
  if (!slug || !hasShippedArt(slug)) return null;
  return { kind: "svg", url: SHIPPED_ART[slug], artboard: null, stateMachine: null };
}

/**
 * Whether an art file IS one of these drawings - the catalogue hands
 * some surfaces the file rather than the slug, sometimes stamped with
 * our origin. Those are drawn to fill their box, not cropped to it.
 */
export function isShippedFile(art: { url: string } | null | undefined): boolean {
  if (!art) return false;
  const path = art.url.replace(/^[a-z]+:\/\/[^/]+/i, "").split(/[?#]/)[0];
  return Object.values(SHIPPED_ART).includes(path);
}
