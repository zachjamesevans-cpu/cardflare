/**
 * Turns the website's cosmetic stylesheet into the table the app draws
 * from.
 *
 *   npm run cosmetics:art
 *
 * WHY THIS EXISTS. The first two families a phone learned to draw -
 * rings and auras - were extracted out of `src/app/cosmetic-art.css`
 * by hand. Thirty-three cosmetics of hand-copied hex is thirty-three
 * chances to be subtly wrong about something somebody spent Embers on,
 * and there are two hundred and nineteen in the catalogue. Hand
 * extraction does not go there. This does.
 *
 * The stylesheet stays the source of truth. This reads it, converts
 * what CSS says into what Skia understands, and writes
 * `mobile/src/cosmetic-art-data.ts`. Nothing downstream is allowed to
 * transcribe a colour.
 *
 * THE THREE CONVERSIONS WORTH KNOWING ABOUT:
 *
 * 1. A CSS conic gradient is a Skia sweep gradient, and CSS's two stop
 *    syntaxes mean different things. Bare colours spread evenly;
 *    `#aaa 8% 16%` is a HARD BAND and becomes two Skia stops at one
 *    colour. That is why Frozen has twenty stops and Inferno has seven.
 *
 * 2. A card border's edge is a stack of background layers, painted
 *    last-first. The bottom layer is the gradient that gives the border
 *    its colour; anything above it is a repeating particle texture. We
 *    take the bottom layer as the base and record the texture's name
 *    without drawing it, so the app is honest about which borders are
 *    still missing their speckle.
 *
 * 3. An `inset` box-shadow is a hairline, not a glow. They are stored
 *    apart because they are drawn apart.
 *
 * WHAT IS NOT GENERATED. The aura table is CURATED, below, and only
 * verified against the stylesheet. CSS says how fast a particle field
 * moves; it cannot say how many particles a phone should draw, because
 * the web tiles a repeating image and a phone draws discrete specks.
 * Those counts were tuned by hand and stay that way; the generator
 * fails loudly if the motion or the period behind them drifts.
 */

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const CSS_PATH = resolve(root, "src/app/cosmetic-art.css");
const OUT_PATH = resolve(root, "mobile/src/cosmetic-art-data.ts");

/* ---------------------------------------------------------------- */
/* Curation: the parts of a cosmetic CSS does not state              */
/* ---------------------------------------------------------------- */

/**
 * Particles per aura, and how big each one is.
 *
 * The web paints a tiled image and lets the tile decide; a phone draws
 * circles and has to be told. Tuned against the web at avatar size and
 * against what a room roster of a dozen can afford to draw.
 */
/**
 * The particle shapes the app can actually draw.
 *
 * NOT a curation - the shape itself is read out of the stylesheet, the
 * same as every other number here. This is only the list of the ones
 * `cosmetic-worn.tsx` has a Skia path for, so that a new `--cfa-p-*`
 * arriving in an aura fails the generator instead of silently coming
 * out as a plain dot on a phone. Every aura was a plain dot once, which
 * is how "Hearts" reached a real profile as a pink circle.
 */
const AURA_SHAPES = new Set([
  "heart",
  "petal",
  "spark",
  "star",
  "flake",
  "bubble",
  "bolt",
  "shard",
  "ember",
  "crystal",
]);

const AURA_CURATION = {
  /* Fire & Ice (2026-12): flame-tongue embers, alternately orange and
     white-hot, a few more of them and a touch bigger. */
  "aura-sparks": { colors: ["#ff7a24", "#ffe7a3"], count: 18, scale: 0.042 },
  "aura-bubbles": { colors: ["#bfe4ff", "#eaf7ff"], count: 11, scale: 0.05 },
  "aura-hearts": { colors: ["#ff8fb1", "#ffd0dd"], count: 10, scale: 0.045 },
  "aura-sakura": { colors: ["#f59ac0", "#ffd3e3"], count: 16, scale: 0.055 },
  "aura-holo-shards": { colors: ["#a5b4fc", "#7fe3d4"], count: 12, scale: 0.04 },
  /* Fire & Ice: six-armed crystals, white and glacier blue. */
  "aura-snow": { colors: ["#f4fbff", "#a9dcff"], count: 16, scale: 0.045 },
  "aura-stars": { colors: ["#ffe08a", "#fff6d5"], count: 13, scale: 0.035 },
  "aura-static": { colors: ["#a5b4fc", "#eaf7ff"], count: 16, scale: 0.028 },
};

/**
 * Borders whose edge-only `::after` overlay the app draws.
 *
 * The web layers some borders' glints, frost and molten seams on an
 * `::after` masked to the edge band. The app paints that overlay with
 * the holo-pattern renderer, masked to the same band - but only for the
 * borders listed here, each checked on a phone when it was added, so
 * that Lightning, Galaxy and the rest keep drawing exactly as they did
 * until somebody looks at theirs. The Fire & Ice drop (2026-12) is the
 * first three.
 */
const BORDER_OVERLAYS = new Set([
  "border-holographic-chrome",
  "border-ice",
  "border-lava-cracks",
]);

/* ---------------------------------------------------------------- */
/* A very small CSS reader                                           */
/* ---------------------------------------------------------------- */

const source = readFileSync(CSS_PATH, "utf8");
/* Comments first, or a selector inside a banner comment parses as a
   rule and every property on the real rule goes missing. */
const css = source.replace(/\/\*[\s\S]*?\*\//g, "");

/** Every `selector { body }` in the sheet, in source order. */
const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((match) => ({
  selector: match[1].trim().replace(/\s+/g, " "),
  body: match[2],
}));

/** One declaration's value, from the first rule whose selector matches. */
function decl(selector, property) {
  for (const rule of rules) {
    /* A rule written for two selectors at once (ripple's ::before and
       ::after share one) answers for either of them. */
    if (
      rule.selector !== selector &&
      !rule.selector.split(",").some((part) => part.trim() === selector)
    ) {
      continue;
    }
    const found = new RegExp(`(?:^|;)\\s*${property}:\\s*([^;]+)`, "m").exec(rule.body);
    if (found) return found[1].trim().replace(/\s+/g, " ");
  }
  return null;
}

/** Splits on `sep` at bracket depth zero, so rgba(...) survives. */
function splitTop(value, sep = ",") {
  const parts = [];
  let depth = 0;
  let current = "";
  for (const character of value) {
    if (character === "(") depth += 1;
    if (character === ")") depth -= 1;
    if (character === sep && depth === 0) {
      parts.push(current.trim());
      current = "";
      continue;
    }
    current += character;
  }
  if (current.trim()) parts.push(current.trim());
  return parts;
}

/** The inside of the outermost `name(...)`, or null. */
function inside(value, name) {
  const start = value.indexOf(`${name}(`);
  if (start === -1) return null;
  let depth = 0;
  for (let i = start + name.length; i < value.length; i += 1) {
    if (value[i] === "(") depth += 1;
    if (value[i] === ")") {
      depth -= 1;
      if (depth === 0) return value.slice(start + name.length + 1, i);
    }
  }
  return null;
}

const round = (value) => Number(value.toFixed(4));

/**
 * CSS colour stops, as Skia's parallel colours and 0-1 positions.
 *
 * Implements the real rule rather than a convenient one: an unpositioned
 * stop is spread evenly between its nearest positioned neighbours, the
 * ends default to 0 and 1, and `<colour> <a> <b>` is two stops.
 */
function colorStops(tokens, unit, { extend = true } = {}) {
  const entries = [];

  for (const token of tokens) {
    /*
     * SPLIT ON SPACES, never scanned for numbers. A stop is a colour
     * and up to two positions - `#ef3ef0 32% 55%` - and scanning it for
     * a trailing bare zero finds one at the end of `#ef3ef0`, turns the
     * colour into `#ef3ef`, and invents a stop at the top of the sweep.
     * Glitch and Aurora both shipped that way for about ten minutes.
     */
    const parts = splitTop(token, " ");
    const color = parts[0];
    const rest = parts.slice(1);

    if (rest.length === 0) entries.push({ color, at: null });
    else
      for (const part of rest) {
        const measure = fraction(part, unit);
        if (measure !== null) entries.push({ color, at: measure });
      }
  }

  if (entries.length === 0) return null;

  /* Pixel stops are a PERIOD rather than a fraction - one run of a
     repeating gradient - so they normalise against the longest and the
     period travels separately for the app to tile with. */
  let period = null;
  if (unit === "px") {
    period = Math.max(...entries.map((entry) => entry.at ?? 0));
    if (period > 0) {
      for (const entry of entries) {
        if (entry.at !== null) entry.at /= period;
      }
    }
  }

  if (entries[0].at === null) entries[0].at = 0;
  if (entries[entries.length - 1].at === null) {
    entries[entries.length - 1].at = 1;
  }

  for (let i = 0; i < entries.length; i += 1) {
    if (entries[i].at !== null) continue;
    let end = i;
    while (entries[end].at === null) end += 1;
    const from = entries[i - 1].at;
    const span = entries[end].at - from;
    for (let k = i; k < end; k += 1) {
      entries[k].at = from + (span * (k - i + 1)) / (end - i + 1);
    }
    i = end;
  }

  /* Skia refuses a decreasing stop list. CSS clamps instead. */
  for (let i = 1; i < entries.length; i += 1) {
    entries[i].at = Math.max(entries[i].at, entries[i - 1].at);
  }

  /*
   * CSS lets a gradient stop short and holds the last colour to the
   * end; Skia wants the whole range described. Meteor ends at 97% and
   * stays dark navy for the last 3%, which as a bare stop list is a
   * sweep with a seam in it.
   *
   * NOT for a repeating gradient, whose last stop is the length of one
   * wedge and is about to be tiled. Padding it to 1 first makes the
   * wedge look like the whole turn and the tiling silently does
   * nothing.
   */
  if (extend) {
    if (entries[0].at > 0) {
      entries.unshift({ color: entries[0].color, at: 0 });
    }
    if (entries[entries.length - 1].at < 1) {
      entries.push({ color: entries[entries.length - 1].color, at: 1 });
    }
  }

  return {
    colors: entries.map((entry) => entry.color),
    positions: entries.map((entry) => round(entry.at)),
    period,
  };
}

/**
 * One position token as a 0-1 fraction of the gradient it belongs to.
 *
 * The unit on the token wins; a bare number falls back to whatever the
 * gradient is measured in, which is how `#bfe4ff 0 8%` and
 * `#0b0d11 0deg 7deg` both start at the very beginning. Getting this
 * wrong once put a whole repeating sweep at position 1.94.
 */
function fraction(token, gradientUnit) {
  const found = /^(-?[0-9.]+)(%|px|deg)?$/.exec(token);
  if (!found) return null;

  const value = Number(found[1]);
  switch (found[2] ?? gradientUnit) {
    case "%":
      return value / 100;
    case "deg":
      return value / 360;
    default:
      /* Pixels stay as pixels until the period is known. */
      return value;
  }
}

/** One wedge of a repeating sweep, laid end to end around the turn. */
function tile(stops) {
  const period = stops.positions[stops.positions.length - 1];
  if (!period || period >= 1) return stops;

  const colors = [];
  const positions = [];

  for (let turn = 0; turn * period < 1; turn += 1) {
    for (let i = 0; i < stops.colors.length; i += 1) {
      /*
       * The wedge's last stop and the next wedge's first sit at the
       * same angle in DIFFERENT colours, and that coincidence is the
       * hard edge - Manga's black meeting Manga's white. Dropping one
       * as a duplicate turns every stripe boundary into a soft blend
       * and the ring into a smear.
       */
      const at = turn * period + stops.positions[i];
      if (at > 1) break;
      colors.push(stops.colors[i]);
      positions.push(round(at));
    }
  }

  if (positions[positions.length - 1] < 1) {
    colors.push(colors[colors.length - 1]);
    positions.push(1);
  }

  return { colors, positions, period: null };
}

/** `160deg` / `to right` as degrees, CSS's convention: 0 is up. */
function angleOf(token) {
  const deg = /^(-?[0-9.]+)deg$/.exec(token);
  if (deg) return Number(deg[1]);
  if (/^to /.test(token)) {
    const named = {
      "to top": 0,
      "to right": 90,
      "to bottom": 180,
      "to left": 270,
      "to top right": 45,
      "to bottom right": 135,
      "to bottom left": 225,
      "to top left": 315,
    };
    return named[token] ?? 180;
  }
  return null;
}

/** `0 0 12px rgba(...)` from a box-shadow, split from insets. */
function shadows(value) {
  let glow = null;
  let hairline = null;
  if (!value) return { glow, hairline };

  for (const layer of splitTop(value)) {
    const isInset = /^inset\b/.test(layer);
    const color = /(rgba?\([^)]*\)|#[0-9a-fA-F]{3,8})/.exec(layer);
    if (!color) continue;

    /*
     * The lengths, in order: x, y, blur, spread. Taken as TOKENS rather
     * than by hunting for `px`, because `0 0 10px rgba(...)` writes its
     * zeros without a unit - and matching only the `px` ones made the
     * blur look like the x offset, so every glow in the catalogue came
     * out null and forty-three borders lost their halo.
     */
    const lengths = layer
      .replace(color[0], " ")
      .replace(/\binset\b/, " ")
      .trim()
      .split(/\s+/)
      .map((token) => Number(token.replace("px", "")))
      .filter((value) => !Number.isNaN(value));

    if (isInset) {
      hairline = { color: color[1], width: lengths[3] || lengths[2] || 1 };
    } else if ((lengths[2] ?? 0) > 0) {
      glow = { color: color[1], radius: lengths[2] };
    }
  }
  return { glow, hairline };
}

/** `cfa-pan 5s linear infinite alternate` from an animation shorthand. */
function motionOf(value) {
  if (!value) return null;
  const found = /cfa-([a-z-]+)\s+([0-9.]+)s/.exec(value);
  if (!found) return null;
  return {
    kind: found[1],
    seconds: Number(found[2]),
    alternate: /\balternate\b/.test(value),
  };
}

/* ---------------------------------------------------------------- */
/* Families                                                          */
/* ---------------------------------------------------------------- */

/** Every slug of one family the stylesheet actually styles. */
function slugsOf(prefix) {
  const found = css.matchAll(new RegExp(`\\.cfa-(${prefix}-[a-z0-9-]+)`, "g"));
  return [...new Set([...found].map((match) => match[1]))].sort();
}

function rings() {
  const out = {};

  for (const slug of slugsOf("ring")) {
    const band = decl(`.cfa-${slug}`, "--cfa-band");
    if (!band) throw new Error(`${slug} has no --cfa-band`);

    const repeating = inside(band, "repeating-conic-gradient");
    const conic = repeating ?? inside(band, "conic-gradient");
    if (!conic) throw new Error(`${slug}'s band is not a conic gradient`);

    const tokens = splitTop(conic);
    /* `from 0deg` leads some sweeps; it is a rotation, and the app
       rotates the whole canvas anyway. */
    if (/^from /.test(tokens[0])) tokens.shift();

    /* Repeating sweeps are written in degrees for one wedge - Manga is
       twenty degrees of black and white and then "again". Skia has a
       repeat tile mode, but a sweep gradient with the whole turn spelt
       out needs nothing clever at the drawing end, so the wedge is
       tiled here instead. */
    const unit = /\d+deg/.test(conic) ? "deg" : "%";
    const stops = repeating
      ? tile(colorStops(tokens, unit, { extend: false }))
      : colorStops(tokens, unit);
    const spin = motionOf(decl(`.cfa-${slug} .cfx-ring-band::before`, "animation"));
    const filter = decl(`.cfa-${slug} .cfx-ring-band`, "filter");
    /* Several rings stack two drop-shadows: a tight inner one and a
       wide outer one. The wide one is the glow anybody sees, so the
       widest wins rather than the first. */
    const glow = filter
      ? ([...filter.matchAll(/drop-shadow\(([^()]*(?:\([^)]*\)[^()]*)*)\)/g)]
          .map((match) => ({
            color: /(rgba?\([^)]*\)|#[0-9a-fA-F]{3,8})/.exec(match[1])?.[1] ?? null,
            radius: Number(/([0-9.]+)px/.exec(match[1])?.[1] ?? 0),
          }))
          .filter((shadow) => shadow.color && shadow.radius > 0)
          .sort((a, b) => b.radius - a.radius)[0] ?? null)
      : null;

    out[slug] = {
      colors: stops.colors,
      positions: stops.positions,
      spinSeconds: spin ? spin.seconds : null,
      glow,
    };
  }
  return out;
}

function auras() {
  const out = {};

  for (const slug of slugsOf("aura")) {
    const curated = AURA_CURATION[slug];
    if (!curated) {
      throw new Error(
        `${slug} is new. Add its particle count and scale to ` +
          `AURA_CURATION in scripts/extract-cosmetic-art.mjs - CSS ` +
          `tiles an image and cannot say how many a phone should draw.`,
      );
    }

    const fx = `.cfa-${slug} .cfx-aura-fx`;
    const motion = motionOf(decl(fx, "animation"));
    if (!motion) throw new Error(`${slug} has no aura animation`);

    /*
     * WHAT the particle is, not just how it moves. The web layers two
     * tiles - `var(--cfa-p-heart), var(--cfa-p-heart)` - and the first
     * is the one that names the effect. Stars layer a star over a dot;
     * the star is the point of it.
     */
    const layers = decl(fx, "background-image");
    const shape = /var\(--cfa-p-([a-z-]+)\)/.exec(layers ?? "")?.[1] ?? null;
    if (!shape) throw new Error(`${slug} has no particle image`);
    if (!AURA_SHAPES.has(shape)) {
      throw new Error(
        `${slug} draws --cfa-p-${shape}, which the app has no path for. ` +
          `Add one to PARTICLE in mobile/src/cosmetic-worn.tsx and list ` +
          `it in AURA_SHAPES here, or it ships as a plain dot.`,
      );
    }

    out[slug] = {
      motion: motion.kind,
      seconds: motion.seconds,
      opacity: Number(decl(fx, "opacity") ?? 1),
      shape,
      colors: curated.colors,
      count: curated.count,
      scale: curated.scale,
    };
  }
  return out;
}

function borders() {
  const out = {};

  for (const slug of slugsOf("border")) {
    const edge = decl(`.cfa-${slug}`, "--cfa-edge");
    if (!edge) throw new Error(`${slug} has no --cfa-edge`);

    /* Background layers paint front to back, so the LAST one is the
       colour underneath and everything before it is texture. */
    const layers = splitTop(edge);
    const base = layers[layers.length - 1];
    const textures = layers
      .slice(0, -1)
      .map((layer) => /var\(\s*(--cfa-p-[a-z0-9-]+)/.exec(layer)?.[1])
      .filter(Boolean);

    /* Lightning and Galaxy carry their speckle on a ::after rule rather
       than in the edge stack, and reading only the edge made those two
       look like plain gradients with nothing missing. */
    for (const rule of rules) {
      if (!rule.selector.startsWith(`.cfa-${slug}::`)) continue;
      const extra = /var\(\s*(--cfa-p-[a-z0-9-]+)/.exec(rule.body);
      if (extra && !textures.includes(extra[1])) textures.push(extra[1]);
    }

    let paint = null;
    const repeating = inside(base, "repeating-linear-gradient");
    const linear = repeating ?? inside(base, "linear-gradient");
    const radial = inside(base, "radial-gradient");

    if (linear) {
      const tokens = splitTop(linear);
      const angle = angleOf(tokens[0]);
      if (angle !== null) tokens.shift();
      const unit = /\d+px/.test(linear) ? "px" : "%";
      const stops = colorStops(tokens, unit, { extend: !repeating });
      paint = {
        type: repeating ? "repeat" : "linear",
        angle: angle ?? 180,
        colors: stops.colors,
        positions: stops.positions,
        ...(repeating ? { periodPx: stops.period ?? 16 } : {}),
      };
    } else if (radial) {
      const tokens = splitTop(radial);
      const shape = tokens.shift();
      const at = /at\s+([0-9.]+)%\s+([0-9.]+)%/.exec(shape);
      const size = [...shape.matchAll(/([0-9.]+)%/g)].map((m) => Number(m[1]) / 100);
      const stops = colorStops(tokens, "%");
      paint = {
        type: "radial",
        /* Skia's radial is a circle; a CSS ellipse averages to one. */
        cx: at ? Number(at[1]) / 100 : 0.5,
        cy: at ? Number(at[2]) / 100 : 0.5,
        radius: size.length >= 2 ? (size[0] + size[1]) / 2 : 0.7,
        colors: stops.colors,
        positions: stops.positions,
      };
    } else {
      /* A flat colour edge. Rare, and it still has to draw. */
      const flat = /(rgba?\([^)]*\)|#[0-9a-fA-F]{3,8})/.exec(base);
      if (!flat) throw new Error(`${slug}'s edge is not a gradient: ${base}`);
      paint = {
        type: "linear",
        angle: 180,
        colors: [flat[1], flat[1]],
        positions: [0, 1],
      };
    }

    const { glow, hairline } = shadows(decl(`.cfa-${slug}`, "box-shadow"));
    const motion = motionOf(decl(`.cfa-${slug}`, "animation"));
    const size = decl(`.cfa-${slug}`, "background-size");
    const spread = size
      ? (() => {
          const percents = [...size.matchAll(/([0-9.]+)%/g)].map((m) =>
            Number(m[1] / 100),
          );
          return percents.length >= 2 ? { x: percents[0], y: percents[1] } : null;
        })()
      : null;

    /* The edge-only overlay, for a border that has been checked. */
    const overlaySel = `.cfa-${slug}::after`;
    const overlay = BORDER_OVERLAYS.has(slug)
      ? {
          layers: paintStack(overlaySel),
          motion: motionOf(decl(overlaySel, "animation")),
        }
      : null;

    out[slug] = {
      base: paint,
      glow,
      hairline,
      motion,
      spread,
      textures,
      ...(overlay ? { overlay } : {}),
    };
  }
  return out;
}

/* ---------------------------------------------------------------- */
/* Emit                                                              */
/* ---------------------------------------------------------------- */

/**
 * `text-shadow`'s layers, kept as data rather than judged here.
 *
 * A soft zero-offset layer is a glow; a hard offset layer is the web's
 * way of drawing pixel-art depth or a manga outline. The app decides
 * which is which at draw time - React Native's Text carries exactly one
 * shadow, so what cannot be drawn is at least named.
 */
function textShadows(value) {
  if (!value) return [];

  return splitTop(value)
    .map((layer) => {
      const color = /(rgba?\([^)]*\)|#[0-9a-fA-F]{3,8})/.exec(layer);
      if (!color) return null;
      const lengths = layer
        .replace(color[0], " ")
        .trim()
        .split(/\s+/)
        .map((token) => Number(token.replace("px", "")))
        .filter((number) => !Number.isNaN(number));

      return {
        x: lengths[0] ?? 0,
        y: lengths[1] ?? 0,
        blur: lengths[2] ?? 0,
        color: color[1],
      };
    })
    .filter(Boolean);
}

/**
 * How a name is filled: one colour, or a gradient clipped to the glyphs.
 *
 * The gradient case is the reason nameplates need Skia in the app -
 * there is no `background-clip: text` in React Native, so the honest
 * version draws the glyphs with a gradient shader.
 */
function names() {
  const out = {};

  for (const slug of slugsOf("name")) {
    const sel = `.cfa-${slug}.cfx-name`;
    const background = decl(sel, "background");
    const gradient = background ? inside(background, "linear-gradient") : null;

    let fill;
    if (gradient) {
      const tokens = splitTop(gradient);
      const angle = angleOf(tokens[0]);
      if (angle !== null) tokens.shift();
      const stops = colorStops(tokens, "%");
      const size = decl(sel, "background-size");
      const spread = size ? Number(/([0-9.]+)%/.exec(size)?.[1] ?? 100) / 100 : 1;
      fill = {
        type: "gradient",
        angle: angle ?? 180,
        colors: stops.colors,
        positions: stops.positions,
        /* background-size 300% is what lets cfa-pan travel: the paint
           is three names wide and slides. 1 for a gradient that just
           sits. */
        spread,
      };
    } else {
      fill = { type: "solid", color: decl(sel, "color") ?? "#f2f5f7" };
    }

    /* A glow can arrive as text-shadow on a solid fill or drop-shadow
       on a clipped one - clipped text has no text-shadow that follows
       the glyphs, so the web uses filter there. Same answer either way. */
    const layered = textShadows(decl(sel, "text-shadow"));
    const filter = decl(sel, "filter");
    const drop = filter ? inside(filter, "drop-shadow") : null;
    if (drop) {
      const parsed = textShadows(drop);
      if (parsed.length) layered.push(parsed[0]);
    }

    const family = decl(sel, "font-family") ?? "";
    const stroke = decl(sel, "-webkit-text-stroke");
    const strokeMatch = stroke
      ? /([0-9.]+)px\s+(#[0-9a-fA-F]{3,8}|rgba?\([^)]*\))/.exec(stroke)
      : null;

    out[slug] = {
      fill,
      shadows: layered,
      font: /monospace/.test(family) ? "mono" : /serif/.test(family) ? "serif" : "sans",
      italic: (decl(sel, "font-style") ?? "") === "italic",
      letterSpacingEm:
        Number(/([0-9.]+)em/.exec(decl(sel, "letter-spacing") ?? "")?.[1] ?? 0) || null,
      stroke: strokeMatch
        ? { width: Number(strokeMatch[1]), color: strokeMatch[2] }
        : null,
      motion: motionOf(decl(sel, "animation")),
    };
  }
  return out;
}

/** A badge: a gradient pill, its glow, and the ink on it. */
function badges() {
  const out = {};

  for (const slug of slugsOf("badge")) {
    const sel = `.cfa-${slug}.cfx-badge`;
    const background = decl(sel, "background");
    const gradient = background ? inside(background, "linear-gradient") : null;
    if (!gradient) throw new Error(`${slug} has no gradient pill`);

    const tokens = splitTop(gradient);
    const angle = angleOf(tokens[0]);
    if (angle !== null) tokens.shift();
    const stops = colorStops(tokens, "%");
    const { glow } = shadows(decl(sel, "box-shadow"));

    out[slug] = {
      angle: angle ?? 140,
      colors: stops.colors,
      positions: stops.positions,
      glow,
      /* The scaffold's dark ink unless the rule says otherwise - the
         bronze badge is the one that does. */
      textColor: decl(sel, "color"),
    };
  }
  return out;
}

/** A title chip: the scaffold recoloured, occasionally glowing. */
function titles() {
  const out = {};

  for (const slug of slugsOf("title")) {
    const sel = `.cfa-${slug}.cfx-title-chip`;

    out[slug] = {
      borderColor: decl(sel, "border-color"),
      color: decl(sel, "color"),
      italic: (decl(sel, "font-style") ?? "") === "italic",
      shadows: textShadows(decl(sel, "text-shadow")),
      motion: motionOf(decl(sel, "animation")),
    };
  }
  return out;
}

/* ---------------------------------------------------------------- */
/* Stacked paints: holo patterns and showcase backgrounds            */
/* ---------------------------------------------------------------- */

/*
 * A pattern or a background is a CSS `background` stack: gradients,
 * tiled particle textures and the brand mark, each with a position
 * and a size, blended and animated as one. The app gets the stack as
 * LAYERS, bottom first, each one a shape Skia can paint, with every
 * length kept in the unit the stylesheet wrote it in: the app knows
 * the box it is painting and resolves them there.
 */

/** `14px` / `42%` / `auto` as a length the app resolves against its box. */
function length(token) {
  if (token === undefined || token === null) return null;
  if (token === "auto") return "auto";
  const found = /^(-?[0-9.]+)(px|%)?$/.exec(token);
  if (!found) return null;
  const value = Number(found[1]);
  return found[2] === "%" ? { frac: round(value / 100) } : { px: value };
}

/**
 * The position / size / repeat that follow an image in one layer.
 *
 * `0 0 / 14px 14px`, `4% 8% / 42% 38% no-repeat`, `50% 50% / 34px auto
 * repeat`. Nothing at all means the layer fills the box once.
 */
function placement(rest, ruleSize) {
  const repeat = !/\bno-repeat\b/.test(rest);
  const cleaned = rest.replace(/\b(no-repeat|repeat)\b/g, " ").trim();
  const [positionPart, sizePart] = cleaned.split("/").map((part) => part.trim());
  const position = positionPart ? positionPart.split(/\s+/) : [];
  const size = sizePart ? sizePart.split(/\s+/) : ruleSize ? ruleSize.split(/\s+/) : [];

  const x = length(position[0]) ?? { frac: 0 };
  const y = length(position[1]) ?? { frac: 0 };
  const w = length(size[0]);
  const h = length(size[1]) ?? (size[0] ? "auto" : null);

  if (w === null && h === null && repeat && x.frac === 0 && y.frac === 0) return null;
  return { x, y, w, h, repeat };
}

/** `circle 2px at 12% 18%` / `45% 40% at 30% 25%` / `circle 1.3px`. */
function radialShape(token) {
  const at = /at\s+([0-9.]+)%\s+([0-9.]+)%/.exec(token);
  const cx = at ? Number(at[1]) / 100 : 0.5;
  const cy = at ? Number(at[2]) / 100 : 0.5;
  const circlePx = /circle\s+([0-9.]+)px/.exec(token);
  if (circlePx) return { kind: "circle", cx, cy, radiusPx: Number(circlePx[1]) };
  const sizes = [...token.replace(/at\s+[^)]*$/, "").matchAll(/([0-9.]+)%/g)].map(
    (m) => Number(m[1]) / 100,
  );
  return {
    kind: "ellipse",
    cx,
    cy,
    rx: sizes[0] ?? 0.7,
    ry: sizes[1] ?? sizes[0] ?? 0.7,
  };
}

/** One layer of a `background` stack, or null when it is not paint. */
function paintLayer(layer, ruleSize) {
  const texture = /var\(\s*--cfa-p-([a-z0-9-]+)\s*\)/.exec(layer);
  if (texture) {
    const rest = layer.slice(texture.index + texture[0].length);
    return { type: "texture", name: texture[1], place: placement(rest, ruleSize) };
  }

  const image = /url\(\s*"?([^")]+)"?\s*\)/.exec(layer);
  if (image) {
    const rest = layer.slice(image.index + image[0].length);
    const name = image[1]
      .split("/")
      .pop()
      .replace(/\.[a-z]+$/, "");
    return { type: "image", name, place: placement(rest, ruleSize) };
  }

  const kinds = [
    "repeating-linear-gradient",
    "repeating-conic-gradient",
    "repeating-radial-gradient",
    "linear-gradient",
    "conic-gradient",
    "radial-gradient",
  ];
  const kind = kinds.find((name) => layer.startsWith(name));
  if (!kind) {
    const flat = /^(rgba?\([^)]*\)|#[0-9a-fA-F]{3,8})\s*$/.exec(layer.trim());
    return flat ? { type: "solid", color: flat[1] } : null;
  }

  const body = inside(layer, kind);
  const rest = layer.slice(layer.indexOf(`${kind}(`) + kind.length + body.length + 2);
  const place = placement(rest, ruleSize);
  const tokens = splitTop(body);
  const repeating = kind.startsWith("repeating-");

  if (kind.endsWith("linear-gradient")) {
    const angle = angleOf(tokens[0]);
    if (angle !== null) tokens.shift();
    const pxStops = /\d+px/.test(body);
    const stops = colorStops(tokens, pxStops ? "px" : "%", { extend: !repeating });
    if (repeating) {
      return {
        type: "repeat",
        angle: angle ?? 180,
        colors: stops.colors,
        positions: stops.positions,
        periodPx: stops.period ?? 16,
        place,
      };
    }
    /*
     * A plain gradient with pixel stops (`#0b0d11 4px, transparent 4px`)
     * is a hairline across a tile whose size the app resolves, so the
     * stops stay in pixels and are marked as such.
     */
    if (pxStops) {
      return {
        type: "linear",
        angle: angle ?? 180,
        colors: stops.colors,
        positions: stops.positions.map((at) => round(at * (stops.period ?? 1))),
        positionsPx: true,
        place,
      };
    }
    return {
      type: "linear",
      angle: angle ?? 180,
      colors: stops.colors,
      positions: stops.positions,
      place,
    };
  }

  if (kind.endsWith("conic-gradient")) {
    let from = 0;
    let cx = 0.5;
    let cy = 0.5;
    if (/^from\b|^at\b/.test(tokens[0])) {
      const head = tokens.shift();
      const deg = /from\s+(-?[0-9.]+)deg/.exec(head);
      if (deg) from = Number(deg[1]);
      const at = /at\s+([0-9.]+)%\s+([0-9.]+)%/.exec(head);
      if (at) {
        cx = Number(at[1]) / 100;
        cy = Number(at[2]) / 100;
      }
    }
    const stops = colorStops(tokens, "deg", { extend: !repeating });
    const sweep = repeating ? tile(stops) : stops;
    return {
      type: "sweep",
      cx,
      cy,
      fromDeg: from,
      colors: sweep.colors,
      positions: sweep.positions,
      place,
    };
  }

  /* Radial: an ellipse that fills, or a pixel-sized speck that tiles. */
  const shape = radialShape(tokens[0]);
  if (/^(circle|ellipse|[0-9.]+%)/.test(tokens[0]) || /^at\b/.test(tokens[0])) {
    tokens.shift();
  }
  const stops = colorStops(tokens, "%");
  if (shape.kind === "circle") {
    return {
      type: "speck",
      cx: shape.cx,
      cy: shape.cy,
      radiusPx: shape.radiusPx,
      color: stops.colors[0],
      place,
    };
  }
  return {
    type: "radial",
    cx: shape.cx,
    cy: shape.cy,
    rx: shape.rx,
    ry: shape.ry,
    colors: stops.colors,
    positions: stops.positions,
    place,
  };
}

/** The stack as the app paints it: bottom layer first. */
function paintStack(selector) {
  const value = decl(selector, "background") ?? decl(selector, "background-image");
  if (!value) throw new Error(`${selector} has no background`);
  const listOf = (property) => {
    const found = decl(selector, property);
    return found ? splitTop(found) : [];
  };
  const sizeList = listOf("background-size");
  const positionList = listOf("background-position");
  const repeatList = listOf("background-repeat");
  const pick = (list, index) => (list.length === 1 ? list[0] : (list[index] ?? null));
  const layers = splitTop(value);
  return layers
    .map((layer, index) => {
      /* Longhand position / size / repeat, written beside the stack,
         folded into the layer as if the shorthand had carried them. */
      const position = pick(positionList, index);
      const repeat = pick(repeatList, index);
      const trailing = [position, repeat].filter(Boolean).join(" ");
      const paint = paintLayer(
        trailing ? `${layer.trim()} ${trailing}` : layer.trim(),
        pick(sizeList, index),
      );
      if (!paint) throw new Error(`${selector}: cannot read layer "${layer}"`);
      return paint;
    })
    .reverse();
}

function blendOf(value) {
  switch (value) {
    case "screen":
    case "overlay":
    case "multiply":
    case "luminosity":
      return value;
    case "color-dodge":
      return "colorDodge";
    default:
      return "normal";
  }
}

function filtersOf(value) {
  return value ? value.split(/\s+(?=[a-z-]+\()/) : [];
}

function patterns() {
  const out = {};
  for (const slug of slugsOf("pattern")) {
    const fx = `.cfa-${slug} .cfx-card-fx`;
    out[slug] = {
      layers: paintStack(fx),
      blend: blendOf(decl(fx, "mix-blend-mode")),
      opacity: Number(decl(fx, "opacity") ?? 1),
      motion: motionOf(decl(fx, "animation")),
      filters: filtersOf(decl(fx, "filter")),
    };
  }
  return out;
}

function backgrounds() {
  const out = {};
  for (const slug of slugsOf("bg")) {
    const selector = `.cfa-${slug}`;
    const { hairline } = shadows(decl(selector, "box-shadow"));
    const blends = decl(selector, "background-blend-mode");
    const flashRule = rules.find((rule) => rule.selector === `${selector}::after`);
    const flash = flashRule
      ? (() => {
          const color = /background:\s*(rgba?\([^)]*\)|#[0-9a-fA-F]{3,8})/.exec(
            flashRule.body,
          );
          const motion = motionOf(
            /animation:\s*([^;]+)/.exec(flashRule.body)?.[1] ?? null,
          );
          return color && motion ? { color: color[1], seconds: motion.seconds } : null;
        })()
      : null;
    out[slug] = {
      layers: paintStack(selector),
      opacity: Number(decl(selector, "opacity") ?? 1),
      motion: motionOf(decl(selector, "animation")),
      filters: filtersOf(decl(selector, "filter")),
      inset: hairline,
      blends: blends ? splitTop(blends).map(blendOf) : null,
      flash,
    };
  }
  return out;
}

/* ---------------------------------------------------------------- */
/* Textures: the --cfa-p-* marks, as paths                           */
/* ---------------------------------------------------------------- */

/**
 * Every `--cfa-p-*` is a tiny SVG in a data URI. The app cannot tile an
 * SVG, so each is read back into its marks: a path per element, with
 * its own fill and stroke, in the icon's viewBox. Text glyphs (the
 * matrix rain) have no path and are left out, which the data says.
 */
function textures() {
  const out = {};
  const found = css.matchAll(
    /--cfa-p-([a-z0-9-]+):\s*url\("data:image\/svg\+xml,([^"]+)"\)/g,
  );
  for (const match of found) {
    const name = match[1];
    const svg = decodeURIComponent(match[2]);
    const viewBox = /viewBox='([0-9.\s-]+)'/.exec(svg);
    const [, , vw, vh] = (viewBox?.[1] ?? "0 0 64 64").split(/\s+/).map(Number);

    const attr = (tag, key) => new RegExp(`\\b${key}='([^']*)'`).exec(tag)?.[1] ?? null;
    const marks = [];
    let group = {};
    for (const tag of svg.matchAll(/<(g|path|circle|rect|polygon|text)\b([^>]*)>/g)) {
      const [, element, attrs] = tag;
      if (element === "g") {
        group = {
          fill: attr(attrs, "fill"),
          fillOpacity: attr(attrs, "fill-opacity"),
          stroke: attr(attrs, "stroke"),
          strokeOpacity: attr(attrs, "stroke-opacity"),
          strokeWidth: attr(attrs, "stroke-width"),
        };
        continue;
      }
      if (element === "text") continue;

      let d = null;
      if (element === "path") d = attr(attrs, "d");
      if (element === "circle") {
        const cx = Number(attr(attrs, "cx"));
        const cy = Number(attr(attrs, "cy"));
        const r = Number(attr(attrs, "r"));
        d = `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0z`;
      }
      if (element === "rect") {
        const x = Number(attr(attrs, "x"));
        const y = Number(attr(attrs, "y"));
        const w = Number(attr(attrs, "width"));
        const h = Number(attr(attrs, "height"));
        d = `M${x} ${y}h${w}v${h}h${-w}z`;
      }
      if (element === "polygon") {
        const points = attr(attrs, "points")
          .trim()
          .split(/\s+/)
          .map((pair) => pair.split(",").join(" "));
        d = `M${points.join("L")}Z`;
      }
      if (!d) continue;

      const fillAttr = attr(attrs, "fill") ?? group.fill ?? null;
      const stroke = attr(attrs, "stroke") ?? group.stroke ?? null;
      const rotate = /rotate\(\s*(-?[0-9.]+)/.exec(attr(attrs, "transform") ?? "");
      marks.push({
        d,
        fill: fillAttr === "none" ? null : (fillAttr ?? (stroke ? null : "#000000")),
        fillOpacity: Number(attr(attrs, "fill-opacity") ?? group.fillOpacity ?? 1),
        stroke,
        strokeOpacity: Number(
          attr(attrs, "stroke-opacity") ?? group.strokeOpacity ?? 1,
        ),
        strokeWidth: Number(attr(attrs, "stroke-width") ?? group.strokeWidth ?? 1),
        rotate: rotate ? Number(rotate[1]) : null,
      });
    }
    out[name] = { viewBox: { w: vw, h: vh }, marks };
  }
  return out;
}

/* ---------------------------------------------------------------- */
/* Motion: the keyframes, as tracks                                   */
/* ---------------------------------------------------------------- */

/** `cfa-sheen 3.4s ease-in-out infinite` and friends, fully. */
function timingOf(value) {
  if (!value) return null;
  const found = /cfa-([a-z-]+)\s+([0-9.]+)s(?:\s+([a-z-]+(?:\([^)]*\))?))?/.exec(value);
  if (!found) return null;
  const easing = found[3] ?? "ease";
  const steps = /steps\((\d+)/.exec(easing);
  return {
    kind: found[1],
    seconds: Number(found[2]),
    alternate: /\balternate\b/.test(value),
    easing: steps ? "steps" : easing.replace(/\(.*$/, ""),
    steps: steps ? Number(steps[1]) : null,
    delaySeconds: 0,
  };
}

/** Every animation in a shorthand, which can list several. */
function timingsOf(value) {
  if (!value) return [];
  return splitTop(value).map(timingOf).filter(Boolean);
}

/** `translate(-3px, 1px)` / `scale(0.35)` / `rotate3d(1, 1, 0, 7deg)` as fields. */
function transformFields(value) {
  const out = {};
  for (const fn of value.matchAll(/([a-zA-Z0-9]+)\(([^)]*)\)/g)) {
    const args = fn[2].split(",").map((part) => part.trim());
    switch (fn[1]) {
      case "translate":
        out.tx = length(args[0]) ?? { px: 0 };
        out.ty = length(args[1] ?? "0") ?? { px: 0 };
        break;
      case "translateX":
        out.tx = length(args[0]) ?? { px: 0 };
        break;
      case "translateY":
        out.ty = length(args[0]) ?? { px: 0 };
        break;
      case "scale":
        out.scale = Number(args[0]);
        break;
      case "rotate":
        out.rotate = Number(args[0].replace("deg", ""));
        break;
      case "skewX":
        out.skewX = Number(args[0].replace("deg", ""));
        break;
      case "rotate3d":
        out.tilt = {
          x: Number(args[0]),
          y: Number(args[1]),
          deg: Number(args[3].replace("deg", "")),
        };
        break;
      default:
        break;
    }
  }
  return out;
}

/**
 * The transform and opacity keyframes, as tracks of stops the app
 * interpolates. Background-position keyframes (pan, rise, fall, drift,
 * wander) are not here: those move paint, and the paint renderer
 * handles them by kind.
 */
function motions() {
  const out = {};
  for (const match of css.matchAll(
    /@keyframes (cfa-[a-z0-9-]+)\s*\{((?:[^{}]*\{[^{}]*\})*)\s*\}/g,
  )) {
    const name = match[1].slice(4);
    const stops = [];
    let usable = false;
    for (const frame of match[2].matchAll(/([0-9.%,\s a-z]+)\{([^}]*)\}/g)) {
      const body = frame[2];
      const fields = {};
      const opacity = /opacity:\s*([0-9.]+)/.exec(body);
      if (opacity) fields.opacity = Number(opacity[1]);
      const transform = /transform:\s*([^;]+)/.exec(body);
      if (transform) Object.assign(fields, transformFields(transform[1]));
      if (Object.keys(fields).length === 0) continue;
      usable = true;
      for (const at of frame[1].split(",")) {
        const token = at.trim();
        const fraction =
          token === "from"
            ? 0
            : token === "to"
              ? 1
              : Number(token.replace("%", "")) / 100;
        stops.push({ at: round(fraction), ...fields });
      }
    }
    if (!usable) continue;
    stops.sort((a, b) => a.at - b.at);
    /* A track that only says where it ends (spin's lone `to`) starts
       from rest; said outright so the app never has to guess. */
    if (stops[0].at > 0) stops.unshift({ at: 0 });
    out[name] = stops;
  }
  return out;
}

/* ---------------------------------------------------------------- */
/* Card animations and profile scenes                                 */
/* ---------------------------------------------------------------- */

/** `inset: -20% -35%` / `inset: 0 0 auto 0` plus width/height, as a box. */
function spriteBox(selector) {
  const inset = decl(selector, "inset");
  const sides = inset ? inset.split(/\s+/) : [];
  const [t, r = t, b = t, l = r] = sides;
  const top = length(decl(selector, "top") ?? t ?? "0") ?? { frac: 0 };
  const left = length(decl(selector, "left") ?? l ?? "0") ?? { frac: 0 };
  const widthDecl = decl(selector, "width");
  const heightDecl = decl(selector, "height");
  const span = (from, to) =>
    from && to && "frac" in from && "frac" in to
      ? { frac: round(1 - from.frac - to.frac) }
      : { frac: 1 };
  const width = widthDecl ? length(widthDecl) : span(left, length(r ?? "0"));
  const height = heightDecl ? length(heightDecl) : span(top, length(b ?? "0"));
  return { top, left, width, height };
}

/** A `::before` / `::after` on the fx layer: a sprite with its own paint and motion. */
function sprite(selector) {
  const background = decl(selector, "background");
  const borderDecl = decl(selector, "border");
  const border = borderDecl
    ? (() => {
        const width = /([0-9.]+)px/.exec(borderDecl);
        const color = /(rgba?\([^)]*\)|#[0-9a-fA-F]{3,8})/.exec(borderDecl);
        return width && color ? { width: Number(width[1]), color: color[1] } : null;
      })()
    : null;
  const { glow } = shadows(decl(selector, "box-shadow"));
  const radiusDecl = decl(selector, "border-radius");
  const timing = timingOf(decl(selector, "animation"));
  const delay = /animation-delay:\s*([0-9.]+)s/.exec(
    rules.find((rule) => rule.selector === selector)?.body ?? "",
  );
  if (timing && delay) timing.delaySeconds = Number(delay[1]);
  return {
    box: spriteBox(selector),
    round: radiusDecl === "9999px" || radiusDecl === "inherit",
    layers: background ? paintStack(selector) : [],
    border,
    glow,
    filters: filtersOf(decl(selector, "filter")),
    timing,
  };
}

/** The pseudo-element rules under one selector, each as a sprite. */
function spritesUnder(prefix) {
  const out = [];
  const seen = new Set();
  for (const rule of rules) {
    for (const part of rule.selector.split(",").map((s) => s.trim())) {
      if (!part.startsWith(prefix) || !/::(before|after)$/.test(part)) continue;
      if (seen.has(part)) continue;
      seen.add(part);
      out.push(sprite(part));
    }
  }
  /* Ripple's ::after shares the ::before's rule and adds a delay; the
     shared rule lists both selectors, so `decl` on the ::after finds
     its own delay rule first and the shared body for everything else.
     Nothing to do here but keep the order the sheet wrote. */
  return out;
}

function fxLayer(selector) {
  const value = decl(selector, "background") ?? decl(selector, "background-image");
  if (!value) return null;
  const heightDecl = decl(selector, "height");
  const padding = decl(selector, "padding");
  return {
    layers: paintStack(selector),
    opacity: Number(decl(selector, "opacity") ?? 1),
    timing: timingOf(decl(selector, "animation")),
    filters: filtersOf(decl(selector, "filter")),
    height: heightDecl ? length(heightDecl) : null,
    /* A masked fx (`mask-composite: exclude` with a padding) shows
       only a band at the edge, `insetPx` wide. */
    maskInsetPx:
      decl(selector, "mask") && padding ? Number(padding.replace("px", "")) : null,
  };
}

function animations() {
  const out = {};
  for (const slug of slugsOf("anim")) {
    const card = `.cfa-${slug}`;
    const edge = decl(card, "--cfa-edge");
    const edgePaint =
      edge && edge.includes("gradient(") ? paintLayer(edge, null) : null;
    const spreadDecl = decl(card, "background-size");
    const spread = spreadDecl
      ? (() => {
          const percents = [...spreadDecl.matchAll(/([0-9.]+)%/g)].map(
            (m) => Number(m[1]) / 100,
          );
          return percents.length >= 2 ? { x: percents[0], y: percents[1] } : null;
        })()
      : null;
    const glows = [];
    const shadow = decl(card, "box-shadow");
    if (shadow) {
      for (const layer of splitTop(shadow)) {
        const { glow } = shadows(layer);
        if (glow) glows.push(glow);
      }
    }
    out[slug] = {
      card: {
        timings: timingsOf(decl(card, "animation")),
        glows,
        edge: edgePaint,
        edgeSpread: spread,
      },
      fx: fxLayer(`${card} .cfx-card-fx`),
      sprites: spritesUnder(`${card} .cfx-card-fx`),
    };
  }
  return out;
}

function scenes() {
  const out = {};
  for (const slug of slugsOf("scene")) {
    const panel = `.cfa-${slug} .cfx-panel-fx`;
    const fx = fxLayer(panel);
    /* A scene that only animates the preview's mini avatar (the web's
       `.cfx-panel-profile::before`) draws nothing on a real profile. */
    const avatar = timingOf(
      decl(`.cfa-${slug} .cfx-panel-profile::before`, "animation"),
    );
    out[slug] = {
      fx,
      sprites: spritesUnder(panel),
      avatarTiming: avatar,
    };
  }
  return out;
}

const RING = rings();
const MOTION = motions();
const ANIMATION = animations();
const SCENE = scenes();
const PATTERN = patterns();
const BACKGROUND = backgrounds();
const TEXTURE = textures();
const AURA = auras();
const BORDER = borders();
const NAME = names();
const BADGE = badges();
const TITLE = titles();

/** JSON, but as the TypeScript literal prettier would have written. */
const literal = (value) =>
  JSON.stringify(value).replace(/"([a-zA-Z][a-zA-Z0-9]*)":/g, "$1:");

const banner = `/**
 * What a worn cosmetic is made of, as data a phone can draw.
 *
 * GENERATED by scripts/extract-cosmetic-art.mjs from
 * src/app/cosmetic-art.css. Do not edit by hand - run
 * \`npm run cosmetics:art\`. The stylesheet stays the source of truth,
 * because a ring that spins at 3.6s on a laptop and 5s on a phone is
 * two different products with one name.
 *
 * The website draws all of this in CSS: conic gradients spun by
 * keyframes, drop-shadow glows, tiled particle layers, stacked
 * background images. React Native has none of it, so the app redraws
 * the same descriptions with Skia. \`tests/unit/app-cosmetic-art.test.ts\`
 * reads the stylesheet independently and fails when the two drift.
 *
 * Particle counts for auras are TUNED, not derived, and live in the
 * generator - CSS tiles an image and cannot say how many discrete
 * specks a phone should draw.
 */`;

const body = `${banner}

export type AuraMotion = "rise" | "fall" | "drift" | "petalfall" | "twinkle" | "flicker";

/** The particle shapes, one Skia path each in \`cosmetic-worn.tsx\`. */
export type AuraShape =
  | "heart"
  | "petal"
  | "spark"
  | "star"
  | "flake"
  | "bubble"
  | "bolt"
  | "shard"
  | "ember"
  | "crystal";

/** One ring's art. \`spinSeconds\` null means it does not turn. */
export interface RingArt {
  colors: string[];
  /** Matching 0-1 positions around the sweep. Same length as \`colors\`. */
  positions: number[];
  spinSeconds: number | null;
  glow: { color: string; radius: number } | null;
}

export interface AuraArt {
  motion: AuraMotion;
  seconds: number;
  opacity: number;
  /** WHAT is drawn: the \`--cfa-p-*\` the stylesheet scatters. */
  shape: AuraShape;
  /** Drawn per particle. Two colours alternate, as the CSS layers two. */
  colors: [string, string];
  /** How many particles orbit the picture. */
  count: number;
  /** Particle radius as a fraction of the avatar's size. */
  scale: number;
}

/** How a border's edge is painted, under whatever texture it carries. */
export type BorderPaint =
  | {
      type: "linear";
      /** CSS degrees: 0 points up, 90 points right. */
      angle: number;
      colors: string[];
      positions: number[];
    }
  | {
      type: "repeat";
      angle: number;
      colors: string[];
      positions: number[];
      /** One full run of the stops, in points. */
      periodPx: number;
    }
  | {
      type: "radial";
      /** Centre as a fraction of the card. */
      cx: number;
      cy: number;
      /** Radius as a fraction of the card's longest side. */
      radius: number;
      colors: string[];
      positions: number[];
    };

/** What moves, and how fast. \`null\` for a border that holds still. */
export interface BorderMotion {
  kind: string;
  seconds: number;
  alternate: boolean;
}

export interface BorderArt {
  base: BorderPaint;
  /** The web's outer \`box-shadow\`, which Skia spells as a blur. */
  glow: { color: string; radius: number } | null;
  /** An \`inset\` box-shadow: a hairline on the edge, not a glow. */
  hairline: { color: string; width: number } | null;
  motion: BorderMotion | null;
  /** \`background-size\` when the edge is oversized so it can pan. */
  spread: { x: number; y: number } | null;
  /**
   * Particle textures layered over the base, which the app does not
   * draw yet. Named rather than dropped, so what is missing from a
   * border on a phone is a fact in the data instead of a surprise.
   */
  textures: string[];
  /**
   * The web's edge-only \`::after\` (glints, frost, molten seams),
   * bottom layer first, drawn masked to the edge band. Present only for
   * the borders the generator's BORDER_OVERLAYS lists.
   */
  overlay?: { layers: PaintLayer[]; motion: BorderMotion | null };
}

export const RING_ART: Record<string, RingArt> = ${literal(RING)};

export const AURA_ART: Record<string, AuraArt> = ${literal(AURA)};

export const BORDER_ART: Record<string, BorderArt> = ${literal(BORDER)};

/** One text-shadow layer. Zero-offset soft = glow; offset hard = depth. */
export interface TextShadow {
  x: number;
  y: number;
  blur: number;
  color: string;
}

/** How a username is drawn when a name style is worn. */
export interface NameArt {
  fill:
    | { type: "solid"; color: string }
    | {
        type: "gradient";
        angle: number;
        colors: string[];
        positions: number[];
        /** How many name-widths of paint there are; >1 means it pans. */
        spread: number;
      };
  shadows: TextShadow[];
  font: "sans" | "mono" | "serif";
  italic: boolean;
  letterSpacingEm: number | null;
  stroke: { width: number; color: string } | null;
  motion: BorderMotion | null;
}

/** A badge's pill: gradient, glow and ink. */
export interface BadgeArt {
  angle: number;
  colors: string[];
  positions: number[];
  glow: { color: string; radius: number } | null;
  /** Ink on the pill, or null for the scaffold's dark default. */
  textColor: string | null;
}

/** A title chip's recolouring of the scaffold. */
export interface TitleArt {
  borderColor: string | null;
  color: string | null;
  italic: boolean;
  shadows: TextShadow[];
  motion: BorderMotion | null;
}

export const NAME_ART: Record<string, NameArt> = ${literal(NAME)};

export const BADGE_ART: Record<string, BadgeArt> = ${literal(BADGE)};

export const TITLE_ART: Record<string, TitleArt> = ${literal(TITLE)};

/** A length the app resolves against the box it paints. */
export type Len = { px: number } | { frac: number } | "auto";

/**
 * Where one layer of a stack sits, from the CSS position / size /
 * repeat. Null means the layer fills the box once. Percent positions
 * follow CSS: the layer's p% point meets the box's p% point.
 */
export interface Placement {
  x: Len;
  y: Len;
  w: Len | null;
  h: Len | null;
  repeat: boolean;
}

/** One layer of a holo pattern or a showcase background. */
export type PaintLayer =
  | { type: "solid"; color: string }
  | {
      type: "linear";
      angle: number;
      colors: string[];
      positions: number[];
      /** Positions are pixels along the gradient line, not fractions. */
      positionsPx?: true;
      place: Placement | null;
    }
  | {
      type: "repeat";
      angle: number;
      colors: string[];
      positions: number[];
      periodPx: number;
      place: Placement | null;
    }
  | {
      type: "radial";
      cx: number;
      cy: number;
      /** Ellipse radii as fractions of the box's width and height. */
      rx: number;
      ry: number;
      colors: string[];
      positions: number[];
      place: Placement | null;
    }
  | {
      /** A hard-edged pixel-sized circle, usually tiled: confetti, flecks. */
      type: "speck";
      cx: number;
      cy: number;
      radiusPx: number;
      color: string;
      place: Placement | null;
    }
  | {
      type: "sweep";
      cx: number;
      cy: number;
      fromDeg: number;
      colors: string[];
      positions: number[];
      place: Placement | null;
    }
  | { type: "texture"; name: string; place: Placement | null }
  /** The brand mark, which the stylesheet tiles as a picture. */
  | { type: "image"; name: string; place: Placement | null };

export type PaintBlend = "normal" | "screen" | "overlay" | "colorDodge" | "multiply" | "luminosity";

export interface PatternArt {
  /** Bottom first. */
  layers: PaintLayer[];
  blend: PaintBlend;
  opacity: number;
  motion: BorderMotion | null;
  /** CSS filters the app does not apply, named so the gap is a fact. */
  filters: string[];
}

export interface BackgroundArt {
  layers: PaintLayer[];
  opacity: number;
  motion: BorderMotion | null;
  filters: string[];
  /** An inset box-shadow: a hairline inside the panel's edge. */
  inset: { color: string; width: number } | null;
  /** \`background-blend-mode\` per layer, top first, when the web sets one. */
  blends: PaintBlend[] | null;
  /** A whole-panel flash on a timer: the lightning storm. */
  flash: { color: string; seconds: number } | null;
}

/** One mark of a texture, in the icon's own viewBox. */
export interface TextureMark {
  d: string;
  fill: string | null;
  fillOpacity: number;
  stroke: string | null;
  strokeOpacity: number;
  strokeWidth: number;
  rotate: number | null;
}

export interface TextureArt {
  viewBox: { w: number; h: number };
  marks: TextureMark[];
}

export const PATTERN_ART: Record<string, PatternArt> = ${literal(PATTERN)};

export const BACKGROUND_ART: Record<string, BackgroundArt> = ${literal(BACKGROUND)};

export const TEXTURE_ART: Record<string, TextureArt> = ${literal(TEXTURE)};

/** One stop of a transform / opacity keyframe track. */
export interface MotionStop {
  at: number;
  opacity?: number;
  tx?: Len;
  ty?: Len;
  scale?: number;
  rotate?: number;
  skewX?: number;
  /** CSS rotate3d: the axis and the angle. */
  tilt?: { x: number; y: number; deg: number };
}

/** An animation shorthand, fully: what, how long, how it eases. */
export interface Timing {
  kind: string;
  seconds: number;
  alternate: boolean;
  easing: string;
  steps: number | null;
  delaySeconds: number;
}

/** A \`::before\` / \`::after\` drawn over a card or a panel. */
export interface SpriteArt {
  box: { top: Len; left: Len; width: Len; height: Len };
  /** A circle (or the card's own corners) rather than a rectangle. */
  round: boolean;
  layers: PaintLayer[];
  border: { width: number; color: string } | null;
  glow: { color: string; radius: number } | null;
  filters: string[];
  timing: Timing | null;
}

/** The fx layer over a card face or a profile panel. */
export interface FxArt {
  layers: PaintLayer[];
  opacity: number;
  timing: Timing | null;
  filters: string[];
  /** The layer covers only this much of the panel's height (the aurora). */
  height: Len | null;
  /** Only a band this wide at the edge shows (electric arcs). */
  maskInsetPx: number | null;
}

export interface AnimationArt {
  card: {
    /** Motion of the whole card: float, tilt, breathe, pulse, glitch. */
    timings: Timing[];
    glows: { color: string; radius: number }[];
    /** A moving edge in place of the border's (flame edge). */
    edge: PaintLayer | null;
    edgeSpread: { x: number; y: number } | null;
  };
  fx: FxArt | null;
  sprites: SpriteArt[];
}

export interface SceneArt {
  fx: FxArt | null;
  sprites: SpriteArt[];
  /** Plays on the Customize preview's mini avatar only; nothing on a real profile. */
  avatarTiming: Timing | null;
}

/** The transform and opacity keyframes, by name without the \`cfa-\` prefix. */
export const MOTION_ART: Record<string, MotionStop[]> = ${literal(MOTION)};

export const ANIMATION_ART: Record<string, AnimationArt> = ${literal(ANIMATION)};

export const SCENE_ART: Record<string, SceneArt> = ${literal(SCENE)};

/** Whether a phone can draw this slug rather than approximating it. */
export function hasRingArt(slug: string | null): boolean {
  return Boolean(slug && slug in RING_ART);
}

export function hasAuraArt(slug: string | null): boolean {
  return Boolean(slug && slug in AURA_ART);
}

export function hasBorderArt(slug: string | null): boolean {
  return Boolean(slug && slug in BORDER_ART);
}

export function hasNameArt(slug: string | null): boolean {
  return Boolean(slug && slug in NAME_ART);
}

export function hasBadgeArt(slug: string | null): boolean {
  return Boolean(slug && slug in BADGE_ART);
}

export function hasTitleArt(slug: string | null): boolean {
  return Boolean(slug && slug in TITLE_ART);
}

/**
 * Whether a stack has anything Skia can paint. A texture whose marks
 * could not be read (the matrix rain's text glyphs) paints nothing, so
 * a pattern made only of it is approximated rather than drawn blank.
 */
function paintable(layers: PaintLayer[]): boolean {
  return layers.some((layer) =>
    layer.type === "texture" ? (TEXTURE_ART[layer.name]?.marks.length ?? 0) > 0 : true,
  );
}

export function hasPatternArt(slug: string | null): boolean {
  return Boolean(slug && slug in PATTERN_ART && paintable(PATTERN_ART[slug].layers));
}

export function hasBackgroundArt(slug: string | null): boolean {
  return Boolean(
    slug && slug in BACKGROUND_ART && paintable(BACKGROUND_ART[slug].layers),
  );
}

/** An animation draws when anything about it moves or paints. "Still" is still. */
export function hasAnimationArt(slug: string | null): boolean {
  if (!slug || !(slug in ANIMATION_ART)) return false;
  const art = ANIMATION_ART[slug];
  return (
    art.card.timings.length > 0 ||
    art.card.glows.length > 0 ||
    art.card.edge !== null ||
    (art.fx !== null && paintable(art.fx.layers)) ||
    art.sprites.length > 0
  );
}

/** A scene draws on a real profile when its panel layer or a sprite paints. */
export function hasSceneArt(slug: string | null): boolean {
  if (!slug || !(slug in SCENE_ART)) return false;
  const art = SCENE_ART[slug];
  return (art.fx !== null && paintable(art.fx.layers)) || art.sprites.length > 0;
}
`;

writeFileSync(OUT_PATH, body);
console.log(
  `cosmetic art: ${Object.keys(RING).length} rings, ` +
    `${Object.keys(AURA).length} auras, ${Object.keys(BORDER).length} borders, ` +
    `${Object.keys(NAME).length} names, ${Object.keys(BADGE).length} badges, ` +
    `${Object.keys(TITLE).length} titles, ${Object.keys(PATTERN).length} patterns, ` +
    `${Object.keys(BACKGROUND).length} backgrounds, ${Object.keys(TEXTURE).length} textures, ` +
    `${Object.keys(ANIMATION).length} animations, ${Object.keys(SCENE).length} scenes, ` +
    `${Object.keys(MOTION).length} motions -> mobile/src/cosmetic-art-data.ts`,
);
