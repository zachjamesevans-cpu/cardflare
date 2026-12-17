/**
 * Starfield: the card framed in a band of night sky (Starfall,
 * 2026-12-17). Epic: a step above a Rare's flat gradient, a step below
 * Ice and Lava Cracks. It is drawn OVER the CSS edge and the rim of the
 * card:
 *
 * - a band of deep night, indigo to violet, with nebula clouds drifting
 *   through it and hundreds of stars at every brightness, twinkling in
 *   turn, a few joined into small constellations;
 * - a silver-gold rail along its inner edge so it stands up off the
 *   card, and an eight-point compass star in each corner, cut into
 *   facets that catch the light from the top left;
 * - a comet lapping the frame with its tail behind it, a slow shimmer
 *   crossing the band, and stars spilling off the inner edge over the
 *   card before they fade.
 *
 * The middle of the card is left alone.
 *
 * GEOMETRY: a 630x880 box (the card's own 63:88) with
 * preserveAspectRatio "none" and no width or height, so the film,
 * drawn with object-fit `fill`, lays it exactly over any card. It is
 * clipped to the card's corners by the layer it sits in.
 *
 * Built by `npm run cosmetics:svg` into public/cosmetics/border-starfield.svg;
 * tests/unit/launch-art.test.ts rebuilds it and fails if the two drift.
 * Transform, opacity and dash offset only, no filters.
 */
const W = 630,
  H = 880,
  /* The band's depth into the card. */
  B = 32;

let seed = 41;
function rnd() {
  seed = (seed * 16807) % 2147483647;
  return (seed - 1) / 2147483646;
}
const between = (a: number, b: number) => a + rnd() * (b - a);
const f = (n: number) => Number(n.toFixed(1)).toString();
type P = [number, number];
const pt = ([x, y]: P) => `${f(x)},${f(y)}`;

/**
 * A point `s` along the perimeter of a rounded rectangle inset by `d`
 * with corner radius `rr`, clockwise from the top-left corner's end.
 */
function perimeter(s: number, d: number, rr: number): P {
  const w = W - 2 * d - 2 * rr,
    h = H - 2 * d - 2 * rr,
    arc = (Math.PI / 2) * rr;
  const total = 2 * w + 2 * h + 4 * arc;
  let t = ((s % total) + total) % total;
  const corner = (cx: number, cy: number, from: number, u: number): P => {
    const a = from + (u / arc) * (Math.PI / 2);
    return [cx + rr * Math.cos(a), cy + rr * Math.sin(a)];
  };
  if (t < w) return [d + rr + t, d];
  t -= w;
  if (t < arc) return corner(W - d - rr, d + rr, -Math.PI / 2, t);
  t -= arc;
  if (t < h) return [W - d, d + rr + t];
  t -= h;
  if (t < arc) return corner(W - d - rr, H - d - rr, 0, t);
  t -= arc;
  if (t < w) return [W - d - rr - t, H - d];
  t -= w;
  if (t < arc) return corner(d + rr, H - d - rr, Math.PI / 2, t);
  t -= arc;
  if (t < h) return [d, H - d - rr - t];
  t -= h;
  return corner(d + rr, d + rr, Math.PI, t);
}
const PERIM = (d: number, rr: number) =>
  2 * (W - 2 * d - 2 * rr) + 2 * (H - 2 * d - 2 * rr) + 2 * Math.PI * rr;
/** A closed rounded rectangle inset by `d`, as a path. */
const roundRect = (d: number, rr: number) =>
  `M${d + rr},${d}H${W - d - rr}A${rr},${rr} 0 0 1 ${W - d},${d + rr}V${H - d - rr}` +
  `A${rr},${rr} 0 0 1 ${W - d - rr},${H - d}H${d + rr}A${rr},${rr} 0 0 1 ${d},${H - d - rr}` +
  `V${d + rr}A${rr},${rr} 0 0 1 ${d + rr},${d}Z`;

const band = roundRect(-8, 24) + roundRect(B, 26);
const innerEdge = roundRect(B, 26);
/** A random point inside the band, `u` of the way round. */
const inBand = (u: number, lo = 2, hi = B - 3): P =>
  perimeter(u * PERIM(B / 2, 25), between(lo, hi), 25);

/* ---- The sky inside the band. -------------------------------------- */

/* Nebula clouds: soft colour pooled at points round the frame. */
const NEB = ["#6a3cff", "#2f6bff", "#c44bd8", "#25b6d0", "#8a4dff"];
const CLOUDS = Array.from({ length: 22 }, (_, i) => {
  const [x, y] = perimeter(((i + between(0, 0.6)) / 22) * PERIM(B / 2, 25), B / 2, 25);
  return {
    x,
    y,
    rx: between(34, 70),
    ry: between(18, 30),
    rot: between(0, 180),
    c: Math.floor(rnd() * NEB.length),
    o: between(0.35, 0.7),
    g: i % 2,
  };
});

/* Star dust: many tiny stars, five groups twinkling in turn. */
const DUST = Array.from({ length: 300 }, () => {
  const [x, y] = inBand(rnd(), 1, B - 2);
  return {
    x,
    y,
    r: rnd() < 0.85 ? between(0.5, 1.1) : between(1.2, 1.8),
    g: Math.floor(rnd() * 5),
  };
});

/* Bright stars: sparkles with a halo, each on its own clock. */
const SPARKLE = "M0,-1Q.14,-.14 1,0Q.14,.14 0,1Q-.14,.14 -1,0Q-.14,-.14 0,-1Z";
const BRIGHT = Array.from({ length: 30 }, (_, i) => {
  const [x, y] = inBand((i + between(0.2, 0.8)) / 30, 7, B - 8);
  return {
    x,
    y,
    r: between(3.5, 7),
    hue: Math.floor(rnd() * 3),
    dur: f(between(2.2, 4.4)),
    delay: f(-between(0, 4.4)),
  };
});
const HUES = ["#ffffff", "#ffe6a8", "#cfe0ff"];

/* Constellations: a few small figures, one along each side. */
function figure(u: number, n: number) {
  const pts: P[] = [];
  for (let k = 0; k < n; k++)
    pts.push(inBand(u + k * 0.012 + between(-0.003, 0.003), 6, B - 7));
  return pts;
}
const FIGURES = [figure(0.08, 5), figure(0.3, 4), figure(0.55, 5), figure(0.8, 4)];

/* ---- The comet, lapping the frame. --------------------------------- */

const LAP = roundRect(B / 2, 25);
const TAILS = [
  { l: 150, w: 1.4, o: 0.22 },
  { l: 70, w: 2.6, o: 0.4 },
  { l: 24, w: 4, o: 0.75 },
  { l: 3, w: 6, o: 1 },
];

/* ---- Compass stars in the corners. --------------------------------- */

/* The light comes from the top left, as on every drawing in the set. */
const lit = (a: number) =>
  Math.cos((a * Math.PI) / 180) * -0.6 + Math.sin((a * Math.PI) / 180) * -0.8;
/** A faceted star of n points, radius 1, as lit and shaded triangles. */
function compass(n: number, inner: number, rot: number) {
  const tris: { d: string; t: number }[] = [];
  for (let k = 0; k < n; k++) {
    const a = rot + (360 / n) * k;
    const P_ = (deg: number, r: number): P => [
      r * Math.cos((deg * Math.PI) / 180),
      r * Math.sin((deg * Math.PI) / 180),
    ];
    const tip = P_(a, 1),
      l = P_(a - 180 / n, inner),
      r = P_(a + 180 / n, inner);
    /* Each point has a ridge down its middle: one side toward the
       light, the other away from it. */
    tris.push({ d: `M0,0L${pt(l)}L${pt(tip)}Z`, t: lit(a - 70) });
    tris.push({ d: `M0,0L${pt(tip)}L${pt(r)}Z`, t: lit(a + 70) - 0.45 });
  }
  return tris;
}
const MAIN = compass(4, 0.26, -90);
const DIAG = compass(4, 0.3, -45);
/* Silver for the main star, pale gold for the one behind it. */
const SILVER = ["#5d6688", "#9aa4c8", "#dfe5f6", "#ffffff"];
const GOLD = ["#6e5520", "#b08b3a", "#e8cf86", "#fff3c8"];
const tone = (ramp: string[], t: number) =>
  ramp[Math.max(0, Math.min(3, Math.floor((t + 1.2) * 1.7)))];
const C_AT = 34,
  C_R = 30;
const CORNERS: P[] = [
  [C_AT, C_AT],
  [W - C_AT, C_AT],
  [W - C_AT, H - C_AT],
  [C_AT, H - C_AT],
];

/* ---- Stars spilling off the inner edge over the card. -------------- */

const SPILL = Array.from({ length: 22 }, (_, i) => {
  const u = (i + between(0.1, 0.9)) / 22;
  const [x, y] = perimeter(u * PERIM(B + 4, 26), B + between(3, 10), 26);
  /* Inward: toward the middle of the card. */
  const dx = W / 2 - x,
    dy = H / 2 - y,
    len = Math.hypot(dx, dy);
  return {
    x,
    y,
    r: between(1.6, 3.2),
    path: i % 3,
    nx: dx / len,
    ny: dy / len,
    dur: f(between(4, 7)),
    delay: f(-between(0, 7)),
  };
});
/* Three drift lengths; each star is turned to face the middle. */
const DRIFT = [26, 38, 52];

const CSS = `
.sf-tw{animation:sf-tw 3.2s ease-in-out infinite}
@keyframes sf-tw{0%,100%{opacity:.25}50%{opacity:1}}
.sf-br{animation:sf-br ease-in-out infinite;transform-box:fill-box;transform-origin:50% 50%}
@keyframes sf-br{0%,100%{opacity:.5;transform:scale(.6)}50%{opacity:1;transform:scale(1.15)}}
.sf-neb{animation:sf-neb 9s ease-in-out infinite}
@keyframes sf-neb{0%,100%{opacity:.55}50%{opacity:1}}
${TAILS.map(
  (t, i) =>
    `.sf-c${i}{animation:sf-c${i} 12s linear infinite}@keyframes sf-c${i}{from{stroke-dashoffset:${t.l}}to{stroke-dashoffset:${t.l - 1000}}}`,
).join("\n")}
.sf-sh{animation:sf-sh 10s ease-in-out infinite}
@keyframes sf-sh{0%{transform:translate(-380px,0)}60%,100%{transform:translate(${W + 260}px,0)}}
.sf-gl{animation:sf-gl 6s ease-in-out infinite;transform-box:fill-box;transform-origin:50% 50%}
@keyframes sf-gl{0%,64%,100%{opacity:0;transform:scale(.2) rotate(0deg)}74%{opacity:1;transform:scale(1) rotate(45deg)}88%{opacity:0;transform:scale(.3) rotate(90deg)}}
.sf-spin{animation:sf-spin 40s linear infinite;transform-box:fill-box;transform-origin:50% 50%}
@keyframes sf-spin{to{transform:rotate(360deg)}}
.sf-glow{animation:sf-glow 6s ease-in-out infinite}
@keyframes sf-glow{0%,100%{opacity:.55}50%{opacity:1}}
${DRIFT.map(
  (d, i) =>
    `.sf-s${i}{animation:sf-s${i} ease-out infinite}@keyframes sf-s${i}{0%{transform:translate(0,0);opacity:0}20%{opacity:1}100%{transform:translate(${d}px,0);opacity:0}}`,
).join("\n")}
@media (prefers-reduced-motion:reduce){*{animation:none!important}}
`;

const glowStop = (o: number) => (
  <>
    <stop offset="0" stopColor="#8a7cff" stopOpacity={o} />
    <stop offset="1" stopColor="#8a7cff" stopOpacity="0" />
  </>
);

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
          <linearGradient id="sf-sky" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#0d1030" />
            <stop offset="0.35" stopColor="#070a1f" />
            <stop offset="0.65" stopColor="#120c33" />
            <stop offset="1" stopColor="#060818" />
          </linearGradient>
          {NEB.map((c, i) => (
            <radialGradient key={i} id={`sf-n${i}`}>
              <stop offset="0" stopColor={c} stopOpacity="0.75" />
              <stop offset="0.5" stopColor={c} stopOpacity="0.25" />
              <stop offset="1" stopColor={c} stopOpacity="0" />
            </radialGradient>
          ))}
          {HUES.map((c, i) => (
            <radialGradient key={i} id={`sf-h${i}`}>
              <stop offset="0" stopColor={c} stopOpacity="0.8" />
              <stop offset="0.3" stopColor={c} stopOpacity="0.25" />
              <stop offset="1" stopColor={c} stopOpacity="0" />
            </radialGradient>
          ))}
          {/* Starlight falling off the band into the card. */}
          <linearGradient id="sf-gt" x1="0" y1="0" x2="0" y2="1">
            {glowStop(0.32)}
          </linearGradient>
          <linearGradient id="sf-gb" x1="0" y1="1" x2="0" y2="0">
            {glowStop(0.32)}
          </linearGradient>
          <linearGradient id="sf-gl" x1="0" y1="0" x2="1" y2="0">
            {glowStop(0.28)}
          </linearGradient>
          <linearGradient id="sf-gr" x1="1" y1="0" x2="0" y2="0">
            {glowStop(0.28)}
          </linearGradient>
          <linearGradient id="sf-rail" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#fff4cf" />
            <stop offset="0.3" stopColor="#c9d2ea" />
            <stop offset="0.55" stopColor="#7f88a8" />
            <stop offset="0.8" stopColor="#e9d9a6" />
            <stop offset="1" stopColor="#ffffff" />
          </linearGradient>
          <linearGradient id="sf-sweep" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#d8d0ff" stopOpacity="0" />
            <stop offset="0.5" stopColor="#ffffff" stopOpacity="0.45" />
            <stop offset="1" stopColor="#d8d0ff" stopOpacity="0" />
          </linearGradient>
          <radialGradient id="sf-halo">
            <stop offset="0" stopColor="#fff6dc" stopOpacity="0.9" />
            <stop offset="0.3" stopColor="#b8a8ff" stopOpacity="0.35" />
            <stop offset="1" stopColor="#6a5cff" stopOpacity="0" />
          </radialGradient>
          <radialGradient id="sf-spark">
            <stop offset="0" stopColor="#ffffff" />
            <stop offset="0.4" stopColor="#dcd6ff" stopOpacity="0.8" />
            <stop offset="1" stopColor="#8a7cff" stopOpacity="0" />
          </radialGradient>
          <clipPath id="sf-clip">
            <path d={band} clipRule="evenodd" />
          </clipPath>
        </defs>

        {/* Starlight inside the card's edge. */}
        <g className="sf-glow">
          <rect x="0" y={B} width={W} height="60" fill="url(#sf-gt)" />
          <rect x="0" y={H - B - 60} width={W} height="60" fill="url(#sf-gb)" />
          <rect x={B} y="0" width="50" height={H} fill="url(#sf-gl)" />
          <rect x={W - B - 50} y="0" width="50" height={H} fill="url(#sf-gr)" />
        </g>

        {/* The band of night. */}
        <path d={band} fillRule="evenodd" fill="url(#sf-sky)" />
        <g clipPath="url(#sf-clip)">
          {[0, 1].map((g) => (
            <g key={g} className="sf-neb" style={{ animationDelay: `${-g * 4.5}s` }}>
              {CLOUDS.filter((c) => c.g === g).map((c, i) => (
                <ellipse
                  key={i}
                  cx="0"
                  cy="0"
                  rx={f(c.rx)}
                  ry={f(c.ry)}
                  transform={`translate(${f(c.x)} ${f(c.y)}) rotate(${f(c.rot)})`}
                  fill={`url(#sf-n${c.c})`}
                  opacity={f(c.o)}
                />
              ))}
            </g>
          ))}

          {[0, 1, 2, 3, 4].map((g) => (
            <g
              key={g}
              className="sf-tw"
              fill={g === 1 ? "#ffeec2" : g === 3 ? "#d6e4ff" : "#ffffff"}
              style={{ animationDelay: `${f(-g * 0.64)}s` }}
            >
              {DUST.filter((s) => s.g === g).map((s, i) => (
                <circle key={i} cx={f(s.x)} cy={f(s.y)} r={f(s.r)} />
              ))}
            </g>
          ))}

          {/* Constellations: fine lines between their stars. */}
          <g stroke="#cfd6ff" strokeOpacity="0.4" strokeWidth="0.7" fill="none">
            {FIGURES.map((pts, i) => (
              <path key={i} d={`M${pts.map(pt).join("L")}`} />
            ))}
          </g>
          <g fill="#ffffff">
            {FIGURES.flat().map((p, i) => (
              <circle key={i} cx={f(p[0])} cy={f(p[1])} r="1.7" />
            ))}
          </g>

          {BRIGHT.map((s, i) => (
            <g key={i} transform={`translate(${f(s.x)} ${f(s.y)})`}>
              <circle r={f(s.r * 1.8)} fill={`url(#sf-h${s.hue})`} />
              <g
                className="sf-br"
                style={{
                  animationDuration: `${s.dur}s`,
                  animationDelay: `${s.delay}s`,
                }}
              >
                <path d={SPARKLE} transform={`scale(${f(s.r)})`} fill={HUES[s.hue]} />
              </g>
            </g>
          ))}

          {/* The comet: a bright head and a tail drawn as nested dashes. */}
          <g fill="none" strokeLinecap="round">
            {TAILS.map((t, i) => (
              <path
                key={i}
                className={`sf-c${i}`}
                d={LAP}
                pathLength="1000"
                stroke={i === TAILS.length - 1 ? "#ffffff" : "#dcd6ff"}
                strokeOpacity={t.o}
                strokeWidth={t.w}
                strokeDasharray={`${t.l} ${1000 - t.l}`}
              />
            ))}
          </g>

          {/* A slow shimmer of light crossing the band. */}
          <g transform="skewX(-20)">
            <rect
              className="sf-sh"
              x="0"
              y="-200"
              width="150"
              height={H + 400}
              fill="url(#sf-sweep)"
            />
          </g>
        </g>

        {/* The inner bevel and the rail the night is set in. */}
        <path
          d={innerEdge}
          fill="none"
          stroke="#02030a"
          strokeOpacity="0.6"
          strokeWidth="5"
        />
        <path
          d={roundRect(B - 5, 26)}
          fill="none"
          stroke="#c9d2ea"
          strokeOpacity="0.28"
          strokeWidth="0.8"
        />
        <path
          d={innerEdge}
          fill="none"
          stroke="url(#sf-rail)"
          strokeWidth="2.6"
          strokeLinejoin="round"
        />

        {/* Stars spilling off the inner edge over the card. */}
        {SPILL.map((s, i) => (
          <g
            key={i}
            transform={`translate(${f(s.x)} ${f(s.y)}) rotate(${f((Math.atan2(s.ny, s.nx) * 180) / Math.PI)})`}
          >
            <circle
              className={`sf-s${s.path}`}
              r={f(s.r * 2)}
              fill="url(#sf-spark)"
              style={{ animationDuration: `${s.dur}s`, animationDelay: `${s.delay}s` }}
            />
          </g>
        ))}

        {/* The compass stars in the corners. */}
        {CORNERS.map(([x, y], i) => (
          <g key={i} transform={`translate(${x} ${y})`}>
            <circle r={f(C_R * 1.5)} fill="url(#sf-halo)" className="sf-glow" />
            {/* A fine orbit behind the star, the setting it sits in. */}
            <circle
              r={f(C_R * 0.5)}
              fill="#0a0c24"
              fillOpacity="0.7"
              stroke="url(#sf-rail)"
              strokeWidth="1.6"
            />
            <g
              className="sf-spin"
              style={{ animationDirection: i % 2 ? "reverse" : "normal" }}
            >
              <g transform={`scale(${f(C_R * 0.72)})`}>
                {DIAG.map((t, k) => (
                  <path key={k} d={t.d} fill={tone(GOLD, t.t)} />
                ))}
              </g>
            </g>
            <g transform={`scale(${C_R})`}>
              {MAIN.map((t, k) => (
                <path key={k} d={t.d} fill={tone(SILVER, t.t)} />
              ))}
            </g>
            <circle r="2.6" fill="#ffffff" />
          </g>
        ))}

        {/* Glints on the compass stars. */}
        {CORNERS.map(([x, y], i) => (
          <g key={i} transform={`translate(${f(x - 8)} ${f(y - 9)}) scale(9)`}>
            <path
              className="sf-gl"
              d={SPARKLE}
              fill="#ffffff"
              style={{ animationDelay: `${f(-i * 1.4)}s` }}
            />
          </g>
        ))}
      </svg>
    </div>
  );
}
