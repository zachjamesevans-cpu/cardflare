/**
 * Wrap rings: the profile borders allowed onto the picture's rim
 * (2026-12-03). Shared by the website and the app, twinned word for
 * word at mobile/src/wrap-rings.ts.
 *
 * Every other worn ring keeps the standing rule - the founder, after
 * the lightning ring: "the ring kinda digs into the profile pic...
 * please don't ever do that again with these" - and is masked off at
 * the picture's edge. These two are the exception, because he asked for
 * exactly that on the Fire & Ice drop: "discord has full wraps around
 * the profile pic, and sometimes obstructs them. make them both better".
 *
 * So a wrap ring is an illustrated decoration (src/cosmetics/*.tsx) that
 * may cover the OUTER RIM of the picture, and only that. Nothing it
 * draws reaches inside WRAP_HOLE, on either platform: the website masks
 * the hole out of the layer (`.cfx-ring-film-wrap`), and the drawing
 * masks itself there too, which is what holds on a phone, where there
 * is no CSS mask and the film is laid over the face.
 *
 * Pure: no server, no React, so both platforms and the tests read the
 * same file.
 */

/** The art each wrap ring ships with, in public/cosmetics. */
export const WRAP_RINGS: Record<string, string> = {
  "ring-inferno": "/cosmetics/ring-inferno.svg",
  "ring-frozen": "/cosmetics/ring-frozen.svg",
};

/**
 * How close to the centre a wrap ring may draw, in the 400 box where
 * the picture runs out to radius 148: 119 leaves the middle 80% of the
 * picture's radius untouched, so it covers the outer fifth at most -
 * a flame tip, a big shard - and the face never.
 */
export const WRAP_HOLE = 119;

/** The picture's radius in that same box. */
export const PICTURE_RADIUS = 148;

/** Whether this ring slug is a wrap ring. */
export function isWrapRing(slug: string | null | undefined): boolean {
  return Boolean(slug && Object.prototype.hasOwnProperty.call(WRAP_RINGS, slug));
}

/** The shipped art for a wrap ring, or null for any other slug. */
export function shippedRingArt(slug: string | null | undefined): {
  kind: "svg";
  url: string;
  artboard: null;
  stateMachine: null;
} | null {
  if (!slug || !isWrapRing(slug)) return null;
  return { kind: "svg", url: WRAP_RINGS[slug], artboard: null, stateMachine: null };
}

/**
 * Whether a worn ring may draw over the picture's rim.
 *
 * Either the slug says so, or the art file IS one of the wrap rings'
 * own drawings - some surfaces hand an avatar only the file, and an
 * absolute URL ("https://www.cardflare.gg/cosmetics/ring-frozen.svg")
 * is the same drawing as the stored path. Anything else, including a
 * file the founder drops in later for one of these slugs, keeps the
 * default: it never touches the picture.
 */
export function wrapsPicture(
  slug: string | null | undefined,
  art: { url: string } | null | undefined,
): boolean {
  if (art) {
    const path = art.url.replace(/^[a-z]+:\/\/[^/]+/i, "").split(/[?#]/)[0];
    return Object.values(WRAP_RINGS).includes(path);
  }
  return isWrapRing(slug);
}
