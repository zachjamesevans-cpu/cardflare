/**
 * Ice: the card frozen into a slab of glacier (launch, 2026-12-03).
 *
 * The founder: "make the card border more icy". The CSS border it sits
 * on is a pale blue gradient frame, four pixels wide; this is drawn
 * OVER that edge and the rim of the card:
 *
 * - a thick, translucent band of faceted glacial ice, every facet its
 *   own blue, with a bright refraction line along its inner edge and
 *   a crust of rime along the top;
 * - icicles hanging from the top edge, light on one face and shadowed
 *   on the other, a drop of meltwater gathering on the longest;
 * - frost crystals growing in from all four corners as branching
 *   dendrites over a milky rime, heaviest at the bottom;
 * - a cold blue glow inside the band, falling off into the card;
 * - a slow shimmer of light travelling across the ice, and sharp white
 *   glints catching on the corners and icicle tips.
 *
 * The middle of the card is left alone: everything here lives in the
 * band, the corners and the top edge.
 *
 * GEOMETRY: a 630x880 box (the card's own 63:88) with
 * preserveAspectRatio "none" and no width or height, so the film,
 * drawn with object-fit `fill`, lays it exactly over any card. It is
 * clipped to the card's corners by the layer it sits in.
 *
 * Built by `npm run cosmetics:svg` into public/cosmetics/border-ice.svg;
 * tests/unit/launch-art.test.ts rebuilds it and fails if the two drift.
 */
const W = 630,
  H = 880,
  /* The band's depth into the card. */
  B = 26;

let seed = 5;
function rnd() {
  seed = (seed * 16807) % 2147483647;
  return (seed - 1) / 2147483646;
}
const between = (a: number, b: number) => a + rnd() * (b - a);
const f = (n: number) => Number(n.toFixed(1)).toString();
const pt = ([x, y]: [number, number]) => `${f(x)},${f(y)}`;

/**
 * A point `s` along the perimeter of a rounded rectangle inset by `d`
 * with corner radius `rr`, clockwise from the top-left corner's end.
 */
function perimeter(s: number, d: number, rr: number): [number, number] {
  const w = W - 2 * d - 2 * rr,
    h = H - 2 * d - 2 * rr,
    arc = (Math.PI / 2) * rr;
  const total = 2 * w + 2 * h + 4 * arc;
  let t = ((s % total) + total) % total;
  const corner = (
    cx: number,
    cy: number,
    from: number,
    u: number,
  ): [number, number] => {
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

/* ---- The band: hard facets between a straight outside and a jagged inside. */

const STEPS = 112;
const outerLen = PERIM(-6, 50);
const innerLen = PERIM(B, 30);
const outer = Array.from({ length: STEPS }, (_, i) =>
  perimeter(((i + 0.5) / STEPS) * outerLen, -6, 50),
);
const inner = Array.from({ length: STEPS }, (_, i) => {
  /* Every few steps a crystal juts in; the rest wander a little. */
  const jut = i % 3 === 0 ? between(4, 11) : between(-4, 3);
  return perimeter((i / STEPS) * innerLen, B + jut, 30);
});
const ICE = [
  "#eaf8ff",
  "#b9e2fb",
  "#8ccdf3",
  "#ffffff",
  "#6db7e8",
  "#cdeeff",
  "#3f8fcf",
  "#5aa7de",
  "#a7dbf8",
];
const facets = Array.from({ length: STEPS }, (_, i) => {
  const next = (i + 1) % STEPS;
  return [
    {
      d: `M${pt(inner[i])}L${pt(outer[i])}L${pt(inner[next])}Z`,
      c: ICE[Math.floor(rnd() * ICE.length)],
      o: between(0.62, 0.9),
    },
    {
      d: `M${pt(outer[i])}L${pt(outer[next])}L${pt(inner[next])}Z`,
      c: ICE[Math.floor(rnd() * ICE.length)],
      o: between(0.62, 0.9),
    },
  ];
}).flat();
const innerEdge = `M${inner.map(pt).join("L")}Z`;
const band =
  `M${pt(perimeter(0, -8, 50))}` +
  Array.from(
    { length: 160 },
    (_, i) => `L${pt(perimeter((i / 160) * PERIM(-8, 50), -8, 50))}`,
  ).join("") +
  `Z${innerEdge}`;

/* ---- Rime along the top: a lumpy white crust on the band. ---------- */

const RIME_STEP = 18;
const rime =
  `M-10,0L-10,${B - 4}` +
  Array.from({ length: Math.ceil((W + 20) / RIME_STEP) }, (_, i) => {
    const x = -10 + (i + 1) * RIME_STEP;
    return `Q${f(x - RIME_STEP / 2)},${f(B + between(3, 10))} ${f(x)},${f(B - between(0, 5))}`;
  }).join("") +
  `L${W + 10},0Z`;

/* ---- Icicles hanging from the top edge. ---------------------------- */

const ICICLES = [
  { x: 62, len: 44, w: 13 },
  { x: 84, len: 70, w: 17 },
  { x: 104, len: 30, w: 10 },
  { x: 150, len: 22, w: 9 },
  { x: 196, len: 52, w: 14 },
  { x: 214, len: 96, w: 20 },
  { x: 236, len: 40, w: 12 },
  { x: 292, len: 26, w: 10 },
  { x: 350, len: 34, w: 11 },
  { x: 398, len: 64, w: 16 },
  { x: 418, len: 28, w: 10 },
  { x: 470, len: 18, w: 8 },
  { x: 520, len: 48, w: 14 },
  { x: 544, len: 80, w: 18 },
  { x: 566, len: 36, w: 11 },
];
const icicles = ICICLES.map(({ x, len, w }) => {
  const top = B - 6,
    tip = top + len,
    lean = between(-3, 3),
    hw = w / 2;
  /* Slightly bellied, tapering to a sharp tip. */
  return {
    light: `M${f(x - hw)},${f(top)}Q${f(x - hw * 0.8 + lean * 0.3)},${f(top + len * 0.45)} ${f(x + lean)},${f(tip)}L${f(x + lean * 0.2)},${f(top)}Z`,
    dark: `M${f(x + lean * 0.2)},${f(top)}L${f(x + lean)},${f(tip)}Q${f(x + hw * 0.75 + lean * 0.3)},${f(top + len * 0.4)} ${f(x + hw)},${f(top)}Z`,
    shine: `M${f(x - hw * 0.45)},${f(top + 4)}Q${f(x - hw * 0.35 + lean * 0.3)},${f(top + len * 0.4)} ${f(x + lean * 0.8)},${f(tip - 3)}`,
    tip: [x + lean, tip] as [number, number],
  };
});
const icicleShape = icicles.map((icicle) => icicle.light + icicle.dark).join("");

/* ---- Frost dendrites growing in from the corners. ------------------ */

function dendrite(
  x: number,
  y: number,
  angle: number,
  len: number,
  depth: number,
  out: string[],
) {
  const a = (angle * Math.PI) / 180;
  const ex = x + Math.cos(a) * len,
    ey = y + Math.sin(a) * len;
  out.push(`M${f(x)},${f(y)}L${f(ex)},${f(ey)}`);
  if (depth === 0) return;
  const branches = depth > 1 ? 4 : 3;
  for (let k = 1; k <= branches; k++) {
    const at = k / (branches + 1);
    const bx = x + Math.cos(a) * len * at,
      by = y + Math.sin(a) * len * at;
    const blen = len * (0.5 - at * 0.32) * between(0.8, 1.15);
    for (const side of [-1, 1]) {
      dendrite(bx, by, angle + side * 60, blen, depth - 1, out);
    }
  }
}

/** One corner's frost: spines along both edges and one into the card. */
function corner(cx: number, cy: number, dx: number, dy: number, size: number) {
  const out: string[] = [];
  const x = cx + dx * (B - 2),
    y = cy + dy * (B - 2);
  const along = dx > 0 ? 0 : 180;
  const down = dy > 0 ? 90 : -90;
  const diagonal = Math.atan2(dy, dx) * (180 / Math.PI);
  dendrite(x, y, diagonal + between(-6, 6), size * 0.75, 2, out);
  dendrite(x + dx * 6, y, along + dy * dx * 8, size, 2, out);
  dendrite(x, y + dy * 6, down - dy * dx * 8, size * 1.05, 2, out);
  return out.join("");
}
const FROST = [
  { cx: 0, cy: 0, dx: 1, dy: 1, size: 96, o: 0.7 },
  { cx: W, cy: 0, dx: -1, dy: 1, size: 84, o: 0.65 },
  { cx: W, cy: H, dx: -1, dy: -1, size: 128, o: 0.85 },
  { cx: 0, cy: H, dx: 1, dy: -1, size: 140, o: 0.9 },
].map((c) => ({ ...c, d: corner(c.cx, c.cy, c.dx, c.dy, c.size) }));

/* ---- Glints: on the corners of the band and the icicle tips. ------- */

const GLINTS = [
  { x: 40, y: 34, s: 1.3 },
  { x: W - 34, y: 30, s: 1 },
  { x: W - 40, y: H - 36, s: 1.4 },
  { x: 36, y: H - 42, s: 1.1 },
  { x: icicles[5].tip[0], y: icicles[5].tip[1] - 2, s: 0.9 },
  { x: icicles[13].tip[0], y: icicles[13].tip[1] - 2, s: 0.8 },
  { x: 8, y: H * 0.42, s: 0.8 },
  { x: W - 10, y: H * 0.62, s: 0.9 },
  { x: W * 0.46, y: H - 10, s: 0.8 },
].map((g, k) => ({ ...g, delay: `${(-k * 1.37).toFixed(2)}s` }));

const CSS = `
.sh{animation:sh 7s ease-in-out infinite}
@keyframes sh{0%{transform:translate(-420px,0)}55%,100%{transform:translate(${W + 220}px,0)}}
.gl{animation:gl 5.5s ease-in-out infinite;transform-box:fill-box;transform-origin:50% 50%}
@keyframes gl{0%,62%,100%{opacity:0;transform:scale(.2) rotate(0deg)}72%{opacity:1;transform:scale(1) rotate(45deg)}86%{opacity:0;transform:scale(.3) rotate(90deg)}}
.cold{animation:cold 6s ease-in-out infinite}
@keyframes cold{0%,100%{opacity:.75}50%{opacity:1}}
.fr{animation:fr 9s ease-in-out infinite}
@keyframes fr{0%,100%{opacity:.8}50%{opacity:1}}
.dr{animation:dr 6.5s ease-in infinite}
@keyframes dr{0%{transform:translateY(0) scale(.2);opacity:0}45%{transform:translateY(0) scale(1);opacity:1}80%{transform:translateY(0) scale(1.1);opacity:1}100%{transform:translateY(70px) scale(.9);opacity:0}}
.dr{transform-box:fill-box;transform-origin:50% 0}
@media (prefers-reduced-motion:reduce){*{animation:none!important}}
`;

const STAR = "M0,-10L1.5,-1.5L10,0L1.5,1.5L0,10L-1.5,1.5L-10,0L-1.5,-1.5Z";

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
          {/* Cold light inside the band, falling off into the card. */}
          <linearGradient id="ib-gt" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#8fd3ff" stopOpacity="0.5" />
            <stop offset="1" stopColor="#8fd3ff" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="ib-gb" x1="0" y1="1" x2="0" y2="0">
            <stop offset="0" stopColor="#8fd3ff" stopOpacity="0.5" />
            <stop offset="1" stopColor="#8fd3ff" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="ib-gl" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#8fd3ff" stopOpacity="0.45" />
            <stop offset="1" stopColor="#8fd3ff" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="ib-gr" x1="1" y1="0" x2="0" y2="0">
            <stop offset="0" stopColor="#8fd3ff" stopOpacity="0.45" />
            <stop offset="1" stopColor="#8fd3ff" stopOpacity="0" />
          </linearGradient>
          {/* Glassy sheen over the whole band: light from the top left. */}
          <linearGradient id="ib-sheen" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#ffffff" stopOpacity="0.55" />
            <stop offset="0.3" stopColor="#ffffff" stopOpacity="0.05" />
            <stop offset="0.55" stopColor="#ffffff" stopOpacity="0.3" />
            <stop offset="0.75" stopColor="#ffffff" stopOpacity="0" />
            <stop offset="1" stopColor="#ffffff" stopOpacity="0.4" />
          </linearGradient>
          <linearGradient id="ib-rime" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#ffffff" stopOpacity="0.95" />
            <stop offset="1" stopColor="#dff3ff" stopOpacity="0.75" />
          </linearGradient>
          <linearGradient id="ib-light" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#ffffff" stopOpacity="0.95" />
            <stop offset="0.6" stopColor="#cdeeff" stopOpacity="0.8" />
            <stop offset="1" stopColor="#a7dbf8" stopOpacity="0.55" />
          </linearGradient>
          <linearGradient id="ib-dark" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#8ccdf3" stopOpacity="0.95" />
            <stop offset="1" stopColor="#3f8fcf" stopOpacity="0.6" />
          </linearGradient>
          <radialGradient id="ib-milk">
            <stop offset="0" stopColor="#f2faff" stopOpacity="0.6" />
            <stop offset="0.5" stopColor="#dff3ff" stopOpacity="0.22" />
            <stop offset="1" stopColor="#dff3ff" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="ib-sweep" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#ffffff" stopOpacity="0" />
            <stop offset="0.5" stopColor="#ffffff" stopOpacity="0.85" />
            <stop offset="1" stopColor="#ffffff" stopOpacity="0" />
          </linearGradient>
          <clipPath id="ib-clip">
            <path d={band} clipRule="evenodd" />
            <path d={icicleShape} />
          </clipPath>
        </defs>

        {/* Cold glow inside the band. */}
        <g className="cold">
          <rect x="0" y={B} width={W} height="80" fill="url(#ib-gt)" />
          <rect x="0" y={H - B - 80} width={W} height="80" fill="url(#ib-gb)" />
          <rect x={B} y="0" width="64" height={H} fill="url(#ib-gl)" />
          <rect x={W - B - 64} y="0" width="64" height={H} fill="url(#ib-gr)" />
        </g>

        {/* Milky rime where the frost is thickest. */}
        <g className="fr">
          {FROST.map((c, i) => (
            <ellipse
              key={i}
              cx={c.cx + c.dx * 30}
              cy={c.cy + c.dy * 30}
              rx={c.size * 1.25}
              ry={c.size * 1.25}
              fill="url(#ib-milk)"
            />
          ))}
        </g>

        {/* The band of faceted ice. */}
        {facets.map((facet, i) => (
          <path key={i} d={facet.d} fill={facet.c} opacity={f(facet.o)} />
        ))}
        <path d={band} fillRule="evenodd" fill="url(#ib-sheen)" />
        <path d={rime} fill="url(#ib-rime)" />
        {/* The refraction line along the inner edge, and a darker
            shadow just inside it so the band reads as thick. */}
        <path
          d={innerEdge}
          fill="none"
          stroke="#1d5f99"
          strokeOpacity="0.45"
          strokeWidth="5"
        />
        <path
          d={innerEdge}
          fill="none"
          stroke="#ffffff"
          strokeWidth="2"
          strokeLinejoin="round"
        />

        {/* Icicles. */}
        {icicles.map((icicle, i) => (
          <g key={i}>
            <path d={icicle.light} fill="url(#ib-light)" />
            <path d={icicle.dark} fill="url(#ib-dark)" />
            <path
              d={icicle.shine}
              fill="none"
              stroke="#ffffff"
              strokeWidth="1.6"
              strokeLinecap="round"
              opacity="0.9"
            />
          </g>
        ))}
        {/* Meltwater gathering on the longest two, and letting go. */}
        {[5, 13].map((k, i) => (
          <ellipse
            key={k}
            className="dr"
            style={{ animationDelay: `${-i * 3.1}s` }}
            cx={f(icicles[k].tip[0])}
            cy={f(icicles[k].tip[1] + 2)}
            rx="3"
            ry="4.2"
            fill="#e8f7ff"
            opacity="0.9"
          />
        ))}

        {/* Frost growing in from the corners. */}
        <g className="fr">
          {FROST.map((c, i) => (
            <path
              key={i}
              d={c.d}
              fill="none"
              stroke="#f4fbff"
              strokeWidth="1.15"
              strokeLinecap="round"
              opacity={f(c.o * 0.85)}
            />
          ))}
        </g>

        {/* Light travelling across the ice. */}
        <g clipPath="url(#ib-clip)">
          <g transform="skewX(-20)">
            <rect
              className="sh"
              x="0"
              y="-200"
              width="180"
              height={H + 400}
              fill="url(#ib-sweep)"
            />
          </g>
        </g>

        {GLINTS.map((g, i) => (
          <g key={i} transform={`translate(${f(g.x)} ${f(g.y)}) scale(${g.s})`}>
            <path
              className="gl"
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
