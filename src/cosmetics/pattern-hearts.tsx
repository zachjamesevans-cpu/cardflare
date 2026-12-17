/**
 * Hearts: a foil-stamped holo of hearts over the card face (Heartbeat,
 * 2026-12-17). Rare: a step above a Common's flat tile, with depth and
 * motion, and a step below an Epic's layered set piece.
 *
 * It is laid OVER the card art, so it is mostly air. What it adds is
 * light, the way a foil stamp catches it when the card is tilted:
 *
 * - a lattice of fine heart outlines, barely there, in a pink to lilac
 *   to ice foil that only lights up where the sheen is passing;
 * - a slow iridescent sheen drifting across the face;
 * - a few larger heart-cut stones, crown and pavilion facets in clear
 *   rose and lilac, each bobbing gently with a glint on its shoulder;
 * - dozens of tiny sparkle hearts and four-point glints twinkling in
 *   turn.
 *
 * The middle of the card, where the art is, gets only the lattice and
 * sparkles; the stones keep to the edges.
 *
 * GEOMETRY: a 630x880 box (the card's own 63:88) with no width or
 * height. preserveAspectRatio "xMidYMid slice" so a heart is never
 * squashed on a box that is not quite a card.
 *
 * Built by `npm run cosmetics:svg` into public/cosmetics/pattern-hearts.svg;
 * tests/unit/launch-art.test.ts rebuilds it and fails if the two drift.
 */
const W = 630,
  H = 880;
/* Class and id prefix, so two drawings on one page never collide. */
const X = "hp";

let seed = 41;
function rnd() {
  seed = (seed * 16807) % 2147483647;
  return (seed - 1) / 2147483646;
}
const between = (a: number, b: number) => a + rnd() * (b - a);
const f = (n: number) => Number(n.toFixed(2)).toString();
type P = [number, number];
const pt = ([x, y]: P) => `${f(x)},${f(y)}`;

/* ---- The heart itself, in a unit box: 2 wide, tip at y=1. --------- */

const HEART =
  "M0,.95C-.35,.66 -1,.24 -1,-.3C-1,-.66 -.74,-.88 -.46,-.88C-.24,-.88 -.08,-.76 0,-.56" +
  "C.08,-.76 .24,-.88 .46,-.88C.74,-.88 1,-.66 1,-.3C1,.24 .35,.66 0,.95Z";

/** The classic heart curve, scaled to the same unit box. */
function heartAt(t: number, k = 1): P {
  const x = 16 * Math.sin(t) ** 3;
  const y = -(
    13 * Math.cos(t) -
    5 * Math.cos(2 * t) -
    2 * Math.cos(3 * t) -
    Math.cos(4 * t)
  );
  return [(x / 16) * k, ((y + 2.6) / 16) * k];
}

/* ---- A heart-cut stone: crown facets out, pavilion in, a table. ---- */

const IRIS = [
  "#ff4f92",
  "#ff8fb3",
  "#e07bff",
  "#b58cff",
  "#7fb4ff",
  "#ffc2dc",
  "#ffffff",
];
const LIGHT: P = [-0.6, -0.8];
const N = 22;
const outer = Array.from({ length: N }, (_, i) => heartAt((2 * Math.PI * i) / N));
const inner = Array.from({ length: N }, (_, i) =>
  heartAt((2 * Math.PI * (i + 0.5)) / N, 0.56),
).map(([x, y]): P => [x - 0.04, y - 0.05]);
function facing(a: P, b: P) {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const n: P = [(b[1] - a[1]) / len, -(b[0] - a[0]) / len];
  return n[0] * LIGHT[0] + n[1] * LIGHT[1];
}
const facets = Array.from({ length: N }, (_, i) => {
  const j = (i + 1) % N;
  const face = facing(outer[i], outer[j]);
  /* Iridescence: the hue walks round the stone, the light decides how
     much of it shows. */
  const hue = IRIS[Math.floor(((i / N) * 5 + face * 1.5 + 2) % 6)];
  return [
    { d: [outer[i], outer[j], inner[i]], c: hue, o: 0.62 + face * 0.3 },
    {
      d: [inner[i], outer[j], inner[j]],
      c: IRIS[(i + 3) % 6],
      o: 0.48 + face * 0.25,
    },
  ];
}).flat();
const table = `M${inner.map(pt).join("L")}Z`;

/* ---- Where things go. ---------------------------------------------- */

/* The lattice: staggered rows, foil outlines with a tiny solid heart in
   each gap, like a stamped repeat. */
const LATTICE: { x: number; y: number; s: number; solid: boolean }[] = [];
for (let row = 0; row < 14; row++) {
  for (let col = 0; col < 10; col++) {
    const x = col * 70 + (row % 2 ? 35 : 0) - 10;
    const y = row * 66 + 8;
    LATTICE.push({ x, y, s: 11, solid: false });
    LATTICE.push({ x: x + 35, y: y + 33, s: 3.2, solid: true });
  }
}

/* The stones, kept to the edges so the art in the middle stays clear. */
const STONES = [
  { x: 92, y: 118, s: 44, r: -14 },
  { x: 548, y: 196, s: 30, r: 12 },
  { x: 74, y: 452, s: 26, r: -6 },
  { x: 566, y: 590, s: 40, r: 10 },
  { x: 118, y: 770, s: 34, r: -10 },
  { x: 470, y: 804, s: 24, r: 16 },
  { x: 338, y: 70, s: 20, r: 4 },
].map((s, i) => ({
  ...s,
  dur: between(6.5, 9.5).toFixed(1),
  delay: (-between(0, 8)).toFixed(2),
  glint: `${(-i * 1.7).toFixed(2)}s`,
}));

/* Sparkle hearts, scattered but never on top of each other. */
const SPARKLES: {
  x: number;
  y: number;
  s: number;
  c: string;
  dur: string;
  delay: string;
}[] = [];
while (SPARKLES.length < 64) {
  const x = between(14, W - 14),
    y = between(14, H - 14);
  if (SPARKLES.some((p) => Math.hypot(p.x - x, p.y - y) < 40)) continue;
  if (STONES.some((s) => Math.hypot(s.x - x, s.y - y) < s.s + 12)) continue;
  SPARKLES.push({
    x,
    y,
    s: between(3, 7.5),
    c: ["#ffffff", "#ffd3e6", "#e9d6ff", "#d8f6ff"][SPARKLES.length % 4],
    dur: between(2.6, 4.8).toFixed(1),
    delay: (-between(0, 5)).toFixed(2),
  });
}
const STAR = "M0,-1L.16,-.16L1,0L.16,.16L0,1L-.16,.16L-1,0L-.16,-.16Z";
const GLINTS = Array.from({ length: 14 }, (_, i) => ({
  x: between(30, W - 30),
  y: between(30, H - 30),
  s: between(6, 12),
  delay: `${(-i * 0.61).toFixed(2)}s`,
}));

const CSS = `
.${X}-sh{animation:${X}-sh 11s ease-in-out infinite}
@keyframes ${X}-sh{0%{transform:translate(-900px,-300px)}70%,100%{transform:translate(700px,260px)}}
.${X}-dr{animation:${X}-dr 18s ease-in-out infinite alternate}
@keyframes ${X}-dr{0%{transform:translate(0,0)}100%{transform:translate(-35px,-24px)}}
.${X}-bob{animation:${X}-bob ease-in-out infinite;transform-box:fill-box;transform-origin:50% 50%}
@keyframes ${X}-bob{0%,100%{transform:translate(0,0) rotate(0)}50%{transform:translate(0,-7px) rotate(4deg)}}
.${X}-ir{animation:${X}-ir 7s ease-in-out infinite}
@keyframes ${X}-ir{0%,100%{opacity:.82}50%{opacity:1}}
.${X}-tw{animation:${X}-tw ease-in-out infinite;transform-box:fill-box;transform-origin:50% 50%}
@keyframes ${X}-tw{0%,100%{opacity:.15;transform:scale(.6)}50%{opacity:.95;transform:scale(1.1)}}
.${X}-gl{animation:${X}-gl 8.5s ease-in-out infinite;transform-box:fill-box;transform-origin:50% 50%}
@keyframes ${X}-gl{0%,70%,100%{opacity:0;transform:scale(.2) rotate(0)}80%{opacity:1;transform:scale(1) rotate(45deg)}92%{opacity:0;transform:scale(.3) rotate(90deg)}}
@media (prefers-reduced-motion:reduce){*{animation:none!important}}
`;

export default function App() {
  return (
    <div>
      <style>{CSS}</style>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio="xMidYMid slice"
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          <path id={`${X}-h`} d={HEART} />
          {/* Foil: pink to lilac to ice, across the whole card. */}
          <linearGradient
            id={`${X}-foil`}
            gradientUnits="userSpaceOnUse"
            x1="0"
            y1="0"
            x2={W}
            y2={H}
          >
            <stop offset="0" stopColor="#ff7fb2" />
            <stop offset="0.3" stopColor="#d59cff" />
            <stop offset="0.55" stopColor="#9fcfff" />
            <stop offset="0.8" stopColor="#ff9cc6" />
            <stop offset="1" stopColor="#d9b8ff" />
          </linearGradient>
          {/* The sheen: a soft iridescent band, mostly clear. */}
          <linearGradient id={`${X}-sheen`} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#ff8fb3" stopOpacity="0" />
            <stop offset="0.3" stopColor="#ff8fb3" stopOpacity="0.22" />
            <stop offset="0.45" stopColor="#d7b4ff" stopOpacity="0.3" />
            <stop offset="0.52" stopColor="#ffffff" stopOpacity="0.38" />
            <stop offset="0.6" stopColor="#a9e4ff" stopOpacity="0.24" />
            <stop offset="1" stopColor="#a9e4ff" stopOpacity="0" />
          </linearGradient>
          {/* Where the sheen is, the foil catches the light. */}
          <linearGradient id={`${X}-catch`} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#fff" stopOpacity="0" />
            <stop offset="0.5" stopColor="#fff" />
            <stop offset="1" stopColor="#fff" stopOpacity="0" />
          </linearGradient>
          <mask
            id={`${X}-m`}
            maskUnits="userSpaceOnUse"
            x="0"
            y="0"
            width={W}
            height={H}
          >
            <g transform="rotate(28 315 440)">
              <rect
                className={`${X}-sh`}
                x="0"
                y="-700"
                width="560"
                height="2300"
                fill={`url(#${X}-catch)`}
              />
            </g>
          </mask>
          <radialGradient id={`${X}-table`} cx="0.35" cy="0.3" r="0.8">
            <stop offset="0" stopColor="#ffffff" stopOpacity="0.85" />
            <stop offset="0.6" stopColor="#ffe3f0" stopOpacity="0.15" />
          </radialGradient>
          <radialGradient id={`${X}-halo`}>
            <stop offset="0" stopColor="#ff9cc6" stopOpacity="0.45" />
            <stop offset="1" stopColor="#ffb3d1" stopOpacity="0" />
          </radialGradient>
          {/* One heart-cut stone, drawn once and set seven times. */}
          <g id={`${X}-stone`}>
            {facets.map((t, i) => (
              <path
                key={i}
                d={`M${t.d.map(pt).join("L")}Z`}
                fill={t.c}
                fillOpacity={f(Math.min(0.92, Math.max(0.3, t.o)))}
                stroke="#ffffff"
                strokeOpacity="0.35"
                strokeWidth="0.015"
              />
            ))}
            <path d={table} fill={`url(#${X}-table)`} fillOpacity="0.55" />
            <path
              d={table}
              fill="none"
              stroke="#ffffff"
              strokeOpacity="0.55"
              strokeWidth="0.025"
            />
            <use
              href={`#${X}-h`}
              fill="none"
              stroke="#9a1f5c"
              strokeOpacity="0.45"
              strokeWidth="0.14"
            />
            <use
              href={`#${X}-h`}
              fill="none"
              stroke="#ffffff"
              strokeOpacity="0.95"
              strokeWidth="0.05"
            />
          </g>
          {/* The stamped repeat. */}
          <g id={`${X}-lat`}>
            {LATTICE.map((h, i) => (
              <use
                key={i}
                href={`#${X}-h`}
                transform={`translate(${f(h.x)} ${f(h.y)}) scale(${h.s})`}
                fill={h.solid ? `url(#${X}-foil)` : "none"}
                stroke={h.solid ? "none" : `url(#${X}-foil)`}
                strokeWidth={h.solid ? undefined : f(1.8 / h.s)}
              />
            ))}
          </g>
        </defs>

        {/* The lattice, faint everywhere, bright where the light is. */}
        <g className={`${X}-dr`}>
          <use href={`#${X}-lat`} opacity="0.22" />
          <use href={`#${X}-lat`} opacity="1" mask={`url(#${X}-m)`} />
        </g>

        {/* The sheen drifting across the face. */}
        <g transform="rotate(28 315 440)">
          <rect
            className={`${X}-sh`}
            x="0"
            y="-700"
            width="560"
            height="2300"
            fill={`url(#${X}-sheen)`}
          />
        </g>

        {/* The stones, each bobbing on its own clock. */}
        {STONES.map((s, i) => (
          <g key={i} transform={`translate(${s.x} ${s.y})`}>
            <circle r={s.s * 1.5} fill={`url(#${X}-halo)`} />
            <g
              className={`${X}-bob`}
              style={{ animationDuration: `${s.dur}s`, animationDelay: `${s.delay}s` }}
            >
              <g
                className={`${X}-ir`}
                transform={`rotate(${s.r}) scale(${s.s})`}
                style={{ animationDelay: s.delay + "s" }}
              >
                <use href={`#${X}-stone`} />
              </g>
            </g>
            <g
              transform={`translate(${f(-s.s * 0.5)} ${f(-s.s * 0.62)}) scale(${f(s.s * 0.5)})`}
            >
              <path
                className={`${X}-gl`}
                d={STAR}
                fill="#ffffff"
                style={{ animationDelay: s.glint }}
              />
            </g>
          </g>
        ))}

        {/* Sparkle hearts and glints. */}
        {SPARKLES.map((p, i) => (
          <g key={i} transform={`translate(${f(p.x)} ${f(p.y)}) scale(${f(p.s)})`}>
            <use
              className={`${X}-tw`}
              href={`#${X}-h`}
              fill={p.c}
              style={{ animationDuration: `${p.dur}s`, animationDelay: `${p.delay}s` }}
            />
          </g>
        ))}
        {GLINTS.map((g, i) => (
          <g key={i} transform={`translate(${f(g.x)} ${f(g.y)}) scale(${f(g.s)})`}>
            <path
              className={`${X}-gl`}
              d={STAR}
              fill="#ffffff"
              style={{ animationDelay: g.delay }}
            />
          </g>
        ))}
      </svg>
    </div>
  );
}
