import { RING_ART } from "./cosmetic-art-data";
import { PICTURE_RADIUS, WRAP_HOLE } from "./wrap-rings";

/**
 * Where a worn cosmetic is drawn, relative to the picture it is worn on.
 *
 * Every one of these numbers exists on the website first, in
 * `src/app/cosmetic-art.css`, as an inset or a mask on a layer around
 * the avatar. React Native has no insets-as-percentages and no masks, so
 * the app has to arrive at the same places by arithmetic - and the first
 * attempt did not. It stroked the ring at a radius INSIDE the picture and
 * drew it underneath, so twenty-five rings people had spent Embers on
 * were not dim or flat, they were invisible. The aura orbited inside the
 * picture too, which is what the founder saw: "I can kinda see the
 * animated hearts on an avatar, but they're behind the avatar."
 *
 * So the arithmetic lives here on its own, away from any component, and
 * `tests/unit/app-avatar-geometry.test.ts` reads the stylesheet and
 * checks it. A layer that lands on somebody's face, or under it, fails
 * in the test run rather than on a phone three days later.
 *
 * All of them return a `box` (the square the layer is drawn on, bigger
 * than the avatar) and an `offset` (how far to pull that box up and
 * left so it stays centred on the avatar).
 */

/**
 * `.cfx-ring-avatar { inset: -4px }` — the layer a catalogue ring is
 * drawn on, four points proud of the picture on every side.
 */
export const RING_INSET = 4;

/**
 * The band, masked to the outer two points of that layer.
 *
 * Two points of colour, two points of gap, and that is the whole rule.
 * The catalogue drifted to three once and the founder called it "far
 * too thick" — so this is a fixed number of points at every avatar
 * size, exactly as the stylesheet has it, rather than a fraction that
 * would fatten on a profile header.
 */
export const RING_BAND = 2;

/**
 * `.cfx-ring-film { inset: -17.568% }`, which is 400/296.
 *
 * Dropped-in ring art is drawn in a 400 box with the picture filling
 * the middle out to radius 148. Scaling the film by 400/296 puts radius
 * 148 exactly on the avatar's edge, so the art is tangent to the
 * picture and covers none of it.
 */
export const FILM_SCALE = 400 / 296;

/**
 * How far in over the picture a WRAP ring may draw, in points.
 *
 * Every other film is drawn UNDER the face, so it covers none of it.
 * A wrap ring (wrap-rings.ts: Inferno, Frozen) is laid OVER the face on
 * purpose - the founder wanted Discord's wraps, which "sometimes
 * obstruct" the picture - and its drawing masks itself out inside
 * WRAP_HOLE of the 400 box, the same radius `.cfx-ring-film-wrap`
 * masks at on the website. In points that leaves this much of the
 * picture's rim, and never more than a fifth of its radius.
 */
export function wrapReach(size: number): number {
  return (size / 2) * (1 - WRAP_HOLE / PICTURE_RADIUS);
}

/** `.cfx-aura-avatar { inset: -18% }` — wider than the ring layer, so
    the two mix without colliding. */
export const AURA_INSET = 0.18;

/**
 * Where the aura's particles ride, as a fraction of the avatar's width.
 *
 * The website scatters a tiled particle layer across the whole aura box
 * and masks the middle out (`transparent 52%, #000 70%`), so nothing is
 * visible until 0.476 of the avatar's width from centre and everything
 * is by 0.68. A phone draws discrete particles rather than a tile, so
 * they need one radius, and it has to sit in that same visible band.
 *
 * 0.60 rather than something tighter because the stylesheet says the
 * aura layer "sits a little wider than the ring layer so the two mix
 * without colliding", and at profile size a tighter orbit puts the
 * particles straight onto the ring band. It cannot hold at every size —
 * the band is a fixed two points and this is a fraction, so on a 24pt
 * roster avatar they overlap again — but that is the web's own bargain
 * and it is the big avatar anybody actually studies.
 *
 * The number that matters is that it is GREATER THAN 0.5. At 0.44 —
 * where this started — every particle orbited inside the picture.
 */
export const AURA_ORBIT = 0.6;

export interface Layer {
  /** The square the layer draws on. */
  box: number;
  /** How far to pull the box up and left to keep it centred. */
  offset: number;
}

/** A catalogue ring: a band of `strokeWidth` centred on `radius`. */
export function ringLayer(size: number): Layer & {
  radius: number;
  strokeWidth: number;
} {
  const box = size + RING_INSET * 2;

  return {
    box,
    offset: RING_INSET,
    /* Outer edge on the layer's edge, so the band runs from the
       picture's edge plus a two-point gap to plus four. */
    radius: box / 2 - RING_BAND / 2,
    strokeWidth: RING_BAND,
  };
}

/** A catalogue aura: particles orbiting `centre` at `orbit`. */
export function auraLayer(size: number): Layer & {
  centre: number;
  orbit: number;
} {
  const box = size * (1 + AURA_INSET * 2);

  return {
    box,
    offset: size * AURA_INSET,
    centre: box / 2,
    orbit: size * AURA_ORBIT,
  };
}

/** A dropped-in art file, worn as either slot. */
export function filmLayer(size: number): Layer {
  const box = size * FILM_SCALE;

  return { box, offset: (box - size) / 2 };
}

/**
 * A ring's glow, the website's `filter: drop-shadow(0 0 Rpx ...)`.
 *
 * CSS's blur radius is twice the Gaussian's sigma, and Skia's BlurMask
 * takes the sigma, so the glow is drawn at R/2; the fall-off is gone by
 * about three sigmas, R * 1.5, and that is the room it needs. It was
 * drawn at R with only R of room: twice as wide as the website's, and
 * cut off square at the canvas's edge - a faint box behind every gold
 * and water ring, seen on "Wanted near you".
 */
export function ringGlow(radius: number): { sigma: number; reach: number } {
  return { sigma: radius / 2, reach: Math.ceil(radius * 1.5) };
}

/** The widest glow any catalogue ring wears. */
const WIDEST_RING_GLOW = Math.max(
  0,
  ...Object.values(RING_ART).map((art) => art.glow?.radius ?? 0),
);

/**
 * How far past its own edge a worn avatar can draw: the widest of the
 * ring with its glow, the aura and a dropped-in film. A scrolling list
 * clips at its bounds, so a list of avatars needs at least this much
 * room on every side or the rings are cut off - the founder, of "Wanted
 * near you": "the profile pics on here are kinda cut off."
 */
export function avatarOverhang(size: number): number {
  return Math.ceil(
    Math.max(
      RING_INSET + ringGlow(WIDEST_RING_GLOW).reach,
      auraLayer(size).offset,
      filmLayer(size).offset,
    ),
  );
}

/**
 * How close to the centre a RISING or FALLING particle may come.
 *
 * `AURA_ORBIT` puts a particle on a circle outside the picture, and for
 * the auras that go round - drift, twinkle, flicker - that is the whole
 * rule. Rise and fall do not go round. They hold one x and sweep y
 * through the layer's full height, so a particle whose x happens to sit
 * near the middle travels straight down somebody's face; with the
 * golden-ratio scatter these use, five of aura-hearts' ten do exactly
 * that, and it was visible on a real profile in the simulator.
 *
 * That is the rule the ring already keeps - "the ring kinda digs into
 * the profile pic... please don't ever do that again with these" - and
 * an aura is no more entitled to a face than a ring is. The website
 * never had the fault because it masks the middle out of the particle
 * layer; the app has no masks, so the path itself has to avoid the
 * picture.
 *
 * This is the radius it has to clear: the picture's edge plus the
 * particle's own radius, so a speck grazing the edge does not half-land
 * on it. Callers slide x outward while |y - centre| is inside this,
 * which leaves the scatter intact above and below the picture and hugs
 * the edge across the middle - "up the outside and away", which is what
 * those two motions always claimed to do.
 */
export function auraClearance(size: number, dot: number): number {
  return size / 2 + dot;
}
