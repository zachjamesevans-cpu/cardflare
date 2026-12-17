/**
 * Star Shapes: foil-stamped stars laid over the card face (Starfall,
 * 2026-12-17). Rare: a step above the tiled glyph it replaces, a step
 * below the Epic frames of the same family.
 *
 * A holo pattern is laid OVER the card's art, so this is mostly air:
 *
 * - a handful of larger stamped stars, five and four points, each cut
 *   into facets that catch the light from the top left, in a silver to
 *   pale gold foil with an iridescent wash, kept to the card's margins
 *   so the art in the middle stays clear;
 * - fine engraved star outlines and a scatter of tiny foil specks,
 *   twinkling in turn;
 * - a slow band of light that sweeps the card and flares across the
 *   stamped stars as it passes, the way foil does when the card tilts.
 *
 * GEOMETRY: a 630x880 box (the card's own 63:88) with
 * preserveAspectRatio "none" and no width or height, so the film,
 * drawn with object-fit `fill`, lays it exactly over any card.
 *
 * Built by `npm run cosmetics:svg` into
 * public/cosmetics/pattern-star-shapes.svg; tests/unit/launch-art.test.ts
 * rebuilds it and fails if the two drift. Transform and opacity only,
 * no filters.
 */
const W = 630,
  H = 880;

let seed = 23;
function rnd() {
  seed = (seed * 16807) % 2147483647;
  return (seed - 1) / 2147483646;
}
const between = (a: number, b: number) => a + rnd() * (b - a);
const f = (n: number) => Number(n.toFixed(1)).toString();
type P = [number, number];
const pt = ([x, y]: P) => `${f(x)},${f(y)}`;
const polar = (a: number, r: number): P => [
  r * Math.cos((a * Math.PI) / 180),
  r * Math.sin((a * Math.PI) / 180),
];

/* The light comes from the top left, as on every drawing in the set. */
const lit = (a: number) => {
  const [x, y] = polar(a, 1);
  return x * -0.6 + y * -0.8;
};

/** A star of `n` points cut into 2n facets, each lit by its own angle. */
function facetedStar(n: number, inner: number) {
  const tris: { d: string; t: number }[] = [];
  const outline: P[] = [];
  for (let k = 0; k < n; k++) {
    const a = -90 + (360 / n) * k;
    const tip = polar(a, 1),
      l = polar(a - 180 / n, inner),
      r = polar(a + 180 / n, inner);
    outline.push(l, tip);
    /* Each point has a ridge down its middle: one side faces the
       light, the other falls away from it. */
    tris.push({ d: `M0,0L${pt(l)}L${pt(tip)}Z`, t: lit(a - 90 / n) });
    tris.push({ d: `M0,0L${pt(tip)}L${pt(r)}Z`, t: lit(a + 90 / n) - 0.5 });
  }
  return { tris, outline: `M${outline.map(pt).join("L")}Z` };
}
const FIVE = facetedStar(5, 0.42);
const FOUR = facetedStar(4, 0.3);

/* The stamped stars: in the margins and corners, never the middle. */
const STAMPS = [
  { x: 96, y: 124, r: 44, n: 5, rot: -8 },
  { x: 546, y: 100, r: 30, n: 4, rot: 0 },
  { x: 534, y: 318, r: 19, n: 5, rot: 12 },
  { x: 70, y: 436, r: 22, n: 4, rot: 0 },
  { x: 556, y: 612, r: 38, n: 5, rot: 6 },
  { x: 104, y: 748, r: 30, n: 5, rot: -14 },
  { x: 462, y: 800, r: 18, n: 4, rot: 0 },
  { x: 250, y: 60, r: 15, n: 4, rot: 0 },
  { x: 380, y: 842, r: 13, n: 5, rot: 20 },
  { x: 590, y: 470, r: 12, n: 4, rot: 0 },
  { x: 40, y: 600, r: 13, n: 5, rot: -20 },
];

/* Foil, three stamps of it: silver, pale gold, and a rose-violet. */
const FOILS = [
  { bright: "#ffffff", mid: "#dfe6f6", shadow: "#8e9ab8" },
  { bright: "#fff6d6", mid: "#f2d48a", shadow: "#a7823a" },
  { bright: "#fff0fb", mid: "#e6c8f0", shadow: "#9a7fb8" },
];
const facetColour = (t: number, i: number) => {
  const foil = FOILS[i % FOILS.length];
  return t > 0.35 ? foil.bright : t > -0.2 ? foil.mid : foil.shadow;
};
const facetOpacity = (t: number) => f(Math.min(1, Math.max(0.5, 0.78 + t * 0.3)));

/* Engraved outlines: fine, faint, scattered. */
const ENGRAVED = Array.from({ length: 26 }, () => {
  const edge = rnd() < 0.7;
  /* Mostly toward the edges, where foil reads without hiding the art. */
  const x = edge
    ? rnd() < 0.5
      ? between(24, 150)
      : between(480, 606)
    : between(40, 590);
  return {
    x,
    y: between(30, H - 30),
    r: between(5, 11),
    n: rnd() < 0.5 ? 5 : 4,
    rot: between(-30, 30),
    g: Math.floor(rnd() * 4),
  };
});

/* Tiny foil specks, in six groups that twinkle in turn. */
const SPECKS = Array.from({ length: 150 }, () => ({
  x: between(10, W - 10),
  y: between(10, H - 10),
  r: between(0.7, 1.9),
  g: Math.floor(rnd() * 6),
}));

/* Four-point glints that bloom now and then on the stamps and between them. */
const GLINTS = [
  ...STAMPS.slice(0, 6).map((s) => ({
    x: s.x - s.r * 0.35,
    y: s.y - s.r * 0.45,
    s: s.r / 18,
  })),
  { x: 300, y: 150, s: 0.7 },
  { x: 180, y: 600, s: 0.6 },
  { x: 430, y: 470, s: 0.55 },
  { x: 330, y: 720, s: 0.65 },
].map((g, k) => ({ ...g, delay: f(-k * 0.83) }));
const GLINT = "M0,-12Q1.3,-1.3 12,0Q1.3,1.3 0,12Q-1.3,1.3 -12,0Q-1.3,-1.3 0,-12Z";

const CSS = `
.ss-tw{animation:ss-tw 3.6s ease-in-out infinite}
@keyframes ss-tw{0%,100%{opacity:.15}50%{opacity:1}}
.ss-sh{animation:ss-sh 8s ease-in-out infinite}
@keyframes ss-sh{0%{transform:translate(-520px,0)}70%,100%{transform:translate(${W + 380}px,0)}}
.ss-wash{animation:ss-wash 8s ease-in-out infinite}
@keyframes ss-wash{0%{transform:translate(-700px,0)}70%,100%{transform:translate(${W + 300}px,0)}}
.ss-gl{animation:ss-gl 6.5s ease-in-out infinite;transform-box:fill-box;transform-origin:50% 50%}
@keyframes ss-gl{0%,62%,100%{opacity:0;transform:scale(.2) rotate(0deg)}74%{opacity:1;transform:scale(1) rotate(45deg)}88%{opacity:0;transform:scale(.3) rotate(90deg)}}
.ss-st{animation:ss-st 5s ease-in-out infinite}
@keyframes ss-st{0%,100%{opacity:.78}50%{opacity:1}}
@media (prefers-reduced-motion:reduce){*{animation:none!important}}
`;

const stampTransform = (s: { x: number; y: number; r: number; rot: number }) =>
  `translate(${f(s.x)} ${f(s.y)}) rotate(${f(s.rot)}) scale(${f(s.r)})`;

export default function App() {
  return (
    <div>
      <style>{CSS}</style>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          {/* The iridescent wash foil throws: pale gold, rose, violet, ice. */}
          <linearGradient id="ss-iri" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#ffe9a8" />
            <stop offset="0.3" stopColor="#ffc2e0" />
            <stop offset="0.55" stopColor="#c8b8ff" />
            <stop offset="0.8" stopColor="#a8e6ff" />
            <stop offset="1" stopColor="#fff4c8" />
          </linearGradient>
          <linearGradient id="ss-band" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#ffffff" stopOpacity="0" />
            <stop offset="0.5" stopColor="#ffffff" stopOpacity="0.95" />
            <stop offset="1" stopColor="#ffffff" stopOpacity="0" />
          </linearGradient>
          {/* A faint rainbow sheen over the whole face, very low. */}
          <linearGradient id="ss-sheen" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#ffd98a" stopOpacity="0" />
            <stop offset="0.3" stopColor="#ffb0d8" stopOpacity="0.16" />
            <stop offset="0.5" stopColor="#ffffff" stopOpacity="0.22" />
            <stop offset="0.7" stopColor="#9ee0ff" stopOpacity="0.16" />
            <stop offset="1" stopColor="#c8b8ff" stopOpacity="0" />
          </linearGradient>
          <radialGradient id="ss-halo">
            <stop offset="0" stopColor="#fff8e0" stopOpacity="0.55" />
            <stop offset="0.4" stopColor="#e8e0ff" stopOpacity="0.16" />
            <stop offset="1" stopColor="#e8e0ff" stopOpacity="0" />
          </radialGradient>
          <path id="ss-o5" d={FIVE.outline} />
          <path id="ss-o4" d={FOUR.outline} />
          <clipPath id="ss-clip">
            {STAMPS.map((s, i) => (
              <use key={i} href={`#ss-o${s.n}`} transform={stampTransform(s)} />
            ))}
          </clipPath>
        </defs>

        {/* The sheen crossing the whole face, faint as a tilt. */}
        <g transform="skewX(-24)">
          <rect
            className="ss-wash"
            x="0"
            y="-100"
            width="420"
            height={H + 200}
            fill="url(#ss-sheen)"
          />
        </g>

        {/* Engraved outlines. */}
        {[0, 1, 2, 3].map((g) => (
          <g
            key={g}
            className="ss-tw"
            style={{ animationDelay: `${f(-g * 0.9)}s`, animationDuration: "5.2s" }}
            fill="none"
            stroke="#f4ecff"
            strokeOpacity="0.55"
          >
            {ENGRAVED.filter((e) => e.g === g).map((e, i) => (
              <use
                key={i}
                href={`#ss-o${e.n}`}
                transform={`translate(${f(e.x)} ${f(e.y)}) rotate(${f(e.rot)}) scale(${f(e.r)})`}
                strokeWidth={f(0.9 / e.r)}
              />
            ))}
          </g>
        ))}

        {/* Foil specks. */}
        {[0, 1, 2, 3, 4, 5].map((g) => (
          <g
            key={g}
            className="ss-tw"
            style={{ animationDelay: `${f(-g * 0.6)}s` }}
            fill={g % 2 ? "#fff2cc" : "#eef2ff"}
          >
            {SPECKS.filter((s) => s.g === g).map((s, i) => (
              <circle key={i} cx={f(s.x)} cy={f(s.y)} r={f(s.r)} />
            ))}
          </g>
        ))}

        {/* The stamped stars: a soft halo, the cut foil, the wash, a lip. */}
        <g className="ss-st">
          {STAMPS.map((s, i) => (
            <g key={i}>
              <circle cx={f(s.x)} cy={f(s.y)} r={f(s.r * 1.9)} fill="url(#ss-halo)" />
              {/* The stamp's pressed edge: a fine shadow down and right. */}
              <use
                href={`#ss-o${s.n}`}
                transform={`translate(1.6 2) ${stampTransform(s)}`}
                fill="#1a1430"
                fillOpacity="0.32"
              />
              <g transform={stampTransform(s)}>
                {(s.n === 5 ? FIVE : FOUR).tris.map((t, k) => (
                  <path
                    key={k}
                    d={t.d}
                    fill={facetColour(t.t, i)}
                    fillOpacity={facetOpacity(t.t)}
                  />
                ))}
                <use href={`#ss-o${s.n}`} fill="url(#ss-iri)" fillOpacity="0.3" />
                <use
                  href={`#ss-o${s.n}`}
                  fill="none"
                  stroke="#ffffff"
                  strokeOpacity="0.85"
                  strokeWidth={f(1.1 / s.r)}
                  strokeLinejoin="round"
                />
              </g>
            </g>
          ))}
        </g>

        {/* The band of light flaring across the stamped foil. */}
        <g clipPath="url(#ss-clip)">
          <g transform="skewX(-24)">
            <rect
              className="ss-sh"
              x="0"
              y="-100"
              width="180"
              height={H + 200}
              fill="url(#ss-band)"
            />
          </g>
        </g>

        {GLINTS.map((g, i) => (
          <g key={i} transform={`translate(${f(g.x)} ${f(g.y)}) scale(${f(g.s)})`}>
            <path
              className="ss-gl"
              d={GLINT}
              fill="#ffffff"
              style={{ animationDelay: `${g.delay}s` }}
            />
          </g>
        ))}
      </svg>
    </div>
  );
}
