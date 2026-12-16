/**
 * Sapphire: the card set in a frame of cut blue stone (Five Mana Gems,
 * 2026-12-16). Epic: a step above a Rare's flat gradient, a step below
 * Ice and Lava Cracks. It is drawn OVER the CSS edge and the rim of the
 * card:
 *
 * - a band of cut sapphire, a crown row of facets catching the light
 *   from the top left and a pavilion row falling away from it, with a
 *   bright lip and a shadow along its inner edge so it stands up off
 *   the card;
 * - a brilliant-cut stone in a silver setting at each corner;
 * - light through deep water: caustics wavering on the card just
 *   inside the band, fading as they reach in;
 * - a slow shimmer crossing the stone and glints on the corners.
 *
 * The middle of the card is left alone.
 *
 * GEOMETRY: a 630x880 box (the card's own 63:88) with
 * preserveAspectRatio "none" and no width or height, so the film,
 * drawn with object-fit `fill`, lays it exactly over any card. It is
 * clipped to the card's corners by the layer it sits in.
 *
 * Built by `npm run cosmetics:svg` into public/cosmetics/border-sapphire.svg;
 * tests/unit/launch-art.test.ts rebuilds it and fails if the two drift.
 */
const W = 630,
  H = 880,
  /* The band's depth into the card. */
  B = 30;
/* Class and id prefix, so two drawings on one page never collide. */
const X = "sa";
/* The stone, darkest to brightest. */
const STONE = ["#020821", "#0a2470", "#1748b8", "#3d7bff", "#9cc4ff", "#eef5ff"];
const GLOW = "#3f7dff";
const SETTING = ["#5d6a7a", "#e9eef4"];
const CORNER: "cut" | "pearl" = "cut";

let seed = 21;
function rnd() {
  seed = (seed * 16807) % 2147483647;
  return (seed - 1) / 2147483646;
}
const between = (a: number, b: number) => a + rnd() * (b - a);
const f = (n: number) => Number(n.toFixed(1)).toString();
type P = [number, number];
const pt = ([x, y]: P) => `${f(x)},${f(y)}`;
const clamp = (n: number) => Math.min(1, Math.max(0, n));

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

/* ---- Colour: a point on the stone's ramp, darkest to brightest. ---- */

const hex = (c: string) => [1, 3, 5].map((k) => parseInt(c.slice(k, k + 2), 16));
function shade(t: number): string {
  const u = clamp(t) * (STONE.length - 1);
  const k = Math.min(STONE.length - 2, Math.floor(u));
  const a = hex(STONE[k]),
    b = hex(STONE[k + 1]);
  return (
    "#" +
    a
      .map((v, j) => Math.round(v + (b[j] - v) * (u - k)))
      .map((v) => v.toString(16).padStart(2, "0"))
      .join("")
  );
}

/* The light comes from the top left, as on every drawing in the set. */
const LIGHT: P = [-0.6, -0.8];
const lit = ([x, y]: P) => x * LIGHT[0] + y * LIGHT[1];

/* ---- The band: two rows of cut facets, crown outside, pavilion in. - */

const N = 60;
const ring = (d: number, rr: number, shift: number) =>
  Array.from({ length: N }, (_, i) =>
    perimeter(((i + shift) / N) * PERIM(d, rr), d, rr),
  );
const OUT = ring(-6, 24, 0),
  MID = ring(B * 0.45, 26, 0.5),
  IN = ring(B, 26, 0);
/** Which way is out from the frame at step i. */
function outward(i: number): P {
  const a = OUT[(i + N - 1) % N],
    b = OUT[(i + 1) % N];
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  return [(b[1] - a[1]) / len, -(b[0] - a[0]) / len];
}
const facets = Array.from({ length: N }, (_, i) => {
  const j = (i + 1) % N;
  const face = lit(outward(i));
  /* Now and then a facet catches the light outright: the stone's fire. */
  const tri = (p: P[], t: number) => ({
    d: `M${p.map(pt).join("L")}Z`,
    c: shade(rnd() < 0.08 ? between(0.78, 0.92) : t + between(-0.12, 0.12)),
  });
  /* The crown faces the light; the pavilion faces away from it, which
     is what makes the band read as a cut stone and not a stripe. */
  return [
    tri([OUT[i], OUT[j], MID[i]], 0.42 + face * 0.26),
    tri([MID[i], OUT[j], MID[j]], 0.3 + face * 0.24 + between(-0.1, 0.1)),
    tri([MID[i], MID[j], IN[j]], 0.34 - face * 0.18),
    tri([IN[i], MID[i], IN[j]], 0.24 - face * 0.14),
  ];
}).flat();
const innerEdge = `M${IN.map(pt).join("L")}Z`;
const midEdge = `M${MID.map(pt).join("L")}Z`;
const band = roundRect(-8, 24) + innerEdge;

/* ---- A cut stone set in each corner. ------------------------------- */

const GEM_R = 25,
  GEM_AT = 35;
function cutStone(cx: number, cy: number) {
  const at = (a: number, r: number): P => [
    cx + r * Math.cos((a * Math.PI) / 180),
    cy + r * Math.sin((a * Math.PI) / 180),
  ];
  const tris: { d: string; c: string }[] = [];
  const table: P[] = [];
  for (let k = 0; k < 8; k++) {
    const a = k * 45;
    const o0 = at(a, GEM_R),
      g = at(a + 22.5, GEM_R),
      o1 = at(a + 45, GEM_R),
      t0 = at(a - 22.5, GEM_R * 0.52),
      t1 = at(a + 22.5, GEM_R * 0.52);
    const dir = (b: number): P => [
      Math.cos((b * Math.PI) / 180),
      Math.sin((b * Math.PI) / 180),
    ];
    table.push(t1);
    tris.push({
      d: `M${pt([cx, cy])}L${pt(t0)}L${pt(t1)}Z`,
      c: shade(0.62 + lit(dir(a)) * 0.3),
    });
    const face = lit(dir(a + 22.5));
    tris.push(
      { d: `M${pt(o0)}L${pt(t1)}L${pt(t0)}Z`, c: shade(0.45 + lit(dir(a)) * 0.45) },
      { d: `M${pt(o0)}L${pt(g)}L${pt(t1)}Z`, c: shade(0.55 + face * 0.4) },
      { d: `M${pt(g)}L${pt(o1)}L${pt(t1)}Z`, c: shade(0.32 + face * 0.38) },
    );
  }
  return { tris, table: `M${table.map(pt).join("L")}Z`, cx, cy };
}
const CORNERS: P[] = [
  [GEM_AT, GEM_AT],
  [W - GEM_AT, GEM_AT],
  [W - GEM_AT, H - GEM_AT],
  [GEM_AT, H - GEM_AT],
];
const stones = CORNERS.map(([x, y]) => cutStone(x, y));

/* ---- Glints: on the corner stones and along the band. -------------- */

const GLINTS = [
  { x: GEM_AT - 6, y: GEM_AT - 7, s: 1.25 },
  { x: W - GEM_AT - 5, y: GEM_AT - 6, s: 0.9 },
  { x: W - GEM_AT - 6, y: H - GEM_AT - 7, s: 1.1 },
  { x: GEM_AT - 5, y: H - GEM_AT - 6, s: 1 },
  { x: W * 0.3, y: 6, s: 0.7 },
  { x: W - 7, y: H * 0.38, s: 0.75 },
  { x: W * 0.62, y: H - 7, s: 0.7 },
  { x: 7, y: H * 0.66, s: 0.75 },
].map((g, k) => ({ ...g, delay: `${(-k * 1.13).toFixed(2)}s` }));
const STAR = "M0,-10L1.4,-1.4L10,0L1.4,1.4L0,10L-1.4,1.4L-10,0L-1.4,-1.4Z";

/* ---- Caustics: light through deep water, just inside the band. ----- */

/**
 * A wavering line round the frame at depth `d`: two waves of different
 * length laid on each other, so where two lines cross they pinch the
 * way light does on the floor of a pool.
 */
function wave(d: number, amp: number, len: number, phase: number) {
  const steps = 170;
  const pts = Array.from({ length: steps }, (_, i) => {
    const u = i / steps;
    const s = u * PERIM(d, 30);
    const off =
      amp * Math.sin((s / len) * Math.PI * 2 + phase) +
      amp * 0.35 * Math.sin((s / (len * 2.3)) * Math.PI * 2 + phase * 1.7);
    return perimeter(u * PERIM(d + off, 30), d + off, 30);
  });
  return `M${pts.map(pt).join("L")}Z`;
}
const CAUSTICS = [
  { d: B + 10, amp: 7, len: 120, ph: 0, w: 3, o: 0.5, k: "a" },
  { d: B + 12, amp: 8, len: 150, ph: 2.1, w: 2.4, o: 0.42, k: "b" },
  { d: B + 24, amp: 9, len: 110, ph: 4.0, w: 2, o: 0.3, k: "a" },
  { d: B + 27, amp: 10, len: 170, ph: 1.2, w: 1.8, o: 0.24, k: "b" },
  { d: B + 40, amp: 10, len: 135, ph: 5.1, w: 1.5, o: 0.14, k: "a" },
].map((c) => ({ ...c, path: wave(c.d, c.amp, c.len, c.ph) }));

const EXTRA_CSS = `
.sa-ca{stroke-dasharray:46 12 20 9 31 14;animation:sa-ca 14s linear infinite,sa-cp 5s ease-in-out infinite}
.sa-cb{stroke-dasharray:28 10 52 16 18 8;animation:sa-cb 17s linear infinite,sa-cp 6.5s ease-in-out infinite}
@keyframes sa-ca{to{stroke-dashoffset:-1000}}
@keyframes sa-cb{to{stroke-dashoffset:1000}}
@keyframes sa-cp{0%,100%{opacity:.55}50%{opacity:1}}
`;
const DEFS = null;
const UNDER = (
  <g>
    {CAUSTICS.map((c, i) => (
      <path
        key={i}
        className={`sa-c${c.k}`}
        d={c.path}
        pathLength="1000"
        fill="none"
        stroke="#bfe0ff"
        strokeOpacity={c.o}
        strokeWidth={c.w}
        strokeLinecap="round"
        style={{ animationDelay: `${-i * 1.7}s` }}
      />
    ))}
  </g>
);
const OVER = null;
const ORIENT = null;

const CSS = `
.${X}-sh{animation:${X}-sh 9s ease-in-out infinite}
@keyframes ${X}-sh{0%{transform:translate(-380px,0)}60%,100%{transform:translate(${W + 260}px,0)}}
.${X}-gl{animation:${X}-gl 6s ease-in-out infinite;transform-box:fill-box;transform-origin:50% 50%}
@keyframes ${X}-gl{0%,64%,100%{opacity:0;transform:scale(.2) rotate(0deg)}74%{opacity:1;transform:scale(1) rotate(45deg)}88%{opacity:0;transform:scale(.3) rotate(90deg)}}
.${X}-glow{animation:${X}-glow 6s ease-in-out infinite}
@keyframes ${X}-glow{0%,100%{opacity:.6}50%{opacity:1}}
${EXTRA_CSS}
@media (prefers-reduced-motion:reduce){*{animation:none!important}}
`;

const glowStop = (o: number) => (
  <>
    <stop offset="0" stopColor={GLOW} stopOpacity={o} />
    <stop offset="1" stopColor={GLOW} stopOpacity="0" />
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
          {/* The stone's own light inside the band, falling off into the card. */}
          <linearGradient id={`${X}-gt`} x1="0" y1="0" x2="0" y2="1">
            {glowStop(0.3)}
          </linearGradient>
          <linearGradient id={`${X}-gb`} x1="0" y1="1" x2="0" y2="0">
            {glowStop(0.3)}
          </linearGradient>
          <linearGradient id={`${X}-gl`} x1="0" y1="0" x2="1" y2="0">
            {glowStop(0.26)}
          </linearGradient>
          <linearGradient id={`${X}-gr`} x1="1" y1="0" x2="0" y2="0">
            {glowStop(0.26)}
          </linearGradient>
          {/* Polish over the whole band: light from the top left. */}
          <linearGradient id={`${X}-sheen`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#ffffff" stopOpacity="0.32" />
            <stop offset="0.28" stopColor="#ffffff" stopOpacity="0" />
            <stop offset="0.52" stopColor="#ffffff" stopOpacity="0.12" />
            <stop offset="0.74" stopColor="#ffffff" stopOpacity="0" />
            <stop offset="1" stopColor="#ffffff" stopOpacity="0.22" />
          </linearGradient>
          <linearGradient id={`${X}-sweep`} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#ffffff" stopOpacity="0" />
            <stop offset="0.5" stopColor="#ffffff" stopOpacity="0.7" />
            <stop offset="1" stopColor="#ffffff" stopOpacity="0" />
          </linearGradient>
          <radialGradient id={`${X}-table`} cx="0.35" cy="0.3" r="0.8">
            <stop offset="0" stopColor="#ffffff" stopOpacity="0.8" />
            <stop offset="0.5" stopColor="#ffffff" stopOpacity="0" />
          </radialGradient>
          <linearGradient id={`${X}-set`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor={SETTING[1]} />
            <stop offset="0.5" stopColor={SETTING[0]} />
            <stop offset="1" stopColor={SETTING[1]} />
          </linearGradient>
          <clipPath id={`${X}-clip`}>
            <path d={band} clipRule="evenodd" />
            {CORNERS.map(([x, y], i) => (
              <circle key={i} cx={x} cy={y} r={GEM_R + 3} />
            ))}
          </clipPath>
          {DEFS}
        </defs>

        {/* The stone's light inside the band. */}
        <g className={`${X}-glow`}>
          <rect x="0" y={B} width={W} height="56" fill={`url(#${X}-gt)`} />
          <rect x="0" y={H - B - 56} width={W} height="56" fill={`url(#${X}-gb)`} />
          <rect x={B} y="0" width="46" height={H} fill={`url(#${X}-gl)`} />
          <rect x={W - B - 46} y="0" width="46" height={H} fill={`url(#${X}-gr)`} />
        </g>

        {UNDER}

        {/* The cut band, on a bed of its own darkest colour so no chord
            of a facet ever leaves the card's corner bare. */}
        <path d={band} fillRule="evenodd" fill={STONE[1]} />
        {facets.map((facet, i) => (
          <path key={i} d={facet.d} fill={facet.c} />
        ))}
        <path d={band} fillRule="evenodd" fill={`url(#${X}-sheen)`} />
        {/* The ridge between crown and pavilion, and the inner bevel: a
            shadow just inside it and a bright line on its lip, so the
            band stands up off the card. */}
        <path d={midEdge} fill="none" stroke="#ffffff" strokeOpacity="0.28" />
        <path
          d={innerEdge}
          fill="none"
          stroke={STONE[0]}
          strokeOpacity="0.6"
          strokeWidth="5"
        />
        {/* The metal rail the stones are set in, along the inner edge. */}
        <path
          d={innerEdge}
          fill="none"
          stroke={`url(#${X}-set)`}
          strokeWidth="2.6"
          strokeLinejoin="round"
        />

        {OVER}

        {/* The corner stones, each in its setting. */}
        {stones.map((s, i) => (
          <g key={i}>
            <circle cx={f(s.cx)} cy={f(s.cy)} r={GEM_R + 3.5} fill={`url(#${X}-set)`} />
            {CORNER === "pearl" ? (
              <>
                <circle
                  cx={f(s.cx + 1.5)}
                  cy={f(s.cy + 2.5)}
                  r={GEM_R}
                  fill={STONE[0]}
                  opacity="0.6"
                />
                <circle cx={f(s.cx)} cy={f(s.cy)} r={GEM_R} fill={`url(#${X}-pearl)`} />
              </>
            ) : (
              <>
                {s.tris.map((t, k) => (
                  <path key={k} d={t.d} fill={t.c} />
                ))}
                <path d={s.table} fill={`url(#${X}-table)`} />
                <path
                  d={s.table}
                  fill="none"
                  stroke="#ffffff"
                  strokeOpacity="0.35"
                  strokeWidth="0.8"
                />
              </>
            )}
            {[45, 135, 225, 315].map((a) => (
              <circle
                key={a}
                cx={f(s.cx + (GEM_R + 1) * Math.cos((a * Math.PI) / 180))}
                cy={f(s.cy + (GEM_R + 1) * Math.sin((a * Math.PI) / 180))}
                r="3.2"
                fill={SETTING[1]}
              />
            ))}
          </g>
        ))}

        {ORIENT}

        {/* A slow shimmer of light crossing the stone. */}
        <g clipPath={`url(#${X}-clip)`}>
          <g transform="skewX(-20)">
            <rect
              className={`${X}-sh`}
              x="0"
              y="-200"
              width="150"
              height={H + 400}
              fill={`url(#${X}-sweep)`}
            />
          </g>
        </g>

        {GLINTS.map((g, i) => (
          <g key={i} transform={`translate(${f(g.x)} ${f(g.y)}) scale(${g.s})`}>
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
