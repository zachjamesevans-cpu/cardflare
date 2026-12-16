/**
 * Ruby: the card set in a frame of cut red stone (Five Mana Gems,
 * 2026-12-16). Epic: a step above a Rare's flat gradient, a step below
 * Ice and Lava Cracks. It is drawn OVER the CSS edge and the rim of the
 * card:
 *
 * - a band of cut ruby, a crown row of facets catching the light from
 *   the top left and a pavilion row falling away from it, with a gold
 *   rail along its inner edge so it stands up off the card;
 * - a brilliant-cut stone in a gold setting at each corner;
 * - an ember-warm pulse: heat breathing through the stone, single
 *   facets glowing like coals in turn, warmth falling into the card and
 *   sparks lifting off the sides and foot of the frame over its edge;
 * - a slow shimmer crossing the stone and glints on the corners.
 *
 * The middle of the card is left alone.
 *
 * GEOMETRY: a 630x880 box (the card's own 63:88) with
 * preserveAspectRatio "none" and no width or height, so the film,
 * drawn with object-fit `fill`, lays it exactly over any card. It is
 * clipped to the card's corners by the layer it sits in.
 *
 * Built by `npm run cosmetics:svg` into public/cosmetics/border-ruby.svg;
 * tests/unit/launch-art.test.ts rebuilds it and fails if the two drift.
 */
const W = 630,
  H = 880,
  /* The band's depth into the card. */
  B = 30;
/* Class and id prefix, so two drawings on one page never collide. */
const X = "rb";
/* The stone, darkest to brightest. */
const STONE = ["#120004", "#3a0410", "#6e0a1d", "#a8122b", "#e0283f", "#ff9aa6"];
const GLOW = "#ff4a2e";
const SETTING = ["#8a6414", "#ffe08a"];
const CORNER: "cut" | "pearl" = "cut";

let seed = 17;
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

/* ---- Coals: crown facets that glow in turn, as if heat moves inside. */

const COALS = facets
  .filter((_, i) => i % 4 === 0 && rnd() < 0.42)
  .map((facet, i) => ({ d: facet.d, delay: `${(-between(0, 7)).toFixed(2)}s`, k: i }));

/* ---- Sparks lifting off the stone and over the card, then gone. ---- */

/* Heat rises, so they come off the sides and the foot of the frame. */
const SPARKS = Array.from({ length: 22 }, (_, i) => {
  const side = i % 3;
  const x =
    side === 0
      ? between(B + 2, B + 16)
      : side === 1
        ? between(W - B - 16, W - B - 2)
        : between(70, W - 70);
  const y = side === 2 ? between(H - B - 14, H - B - 2) : between(H * 0.35, H - 60);
  return {
    x,
    y,
    r: between(1.4, 2.8),
    path: i % 4,
    dur: between(3.2, 5.6).toFixed(1),
    delay: (-between(0, 6)).toFixed(2),
  };
});

const EXTRA_CSS = `
.rb-coal{animation:rb-coal 7s ease-in-out infinite}
@keyframes rb-coal{0%,100%{opacity:0}40%{opacity:.8}60%{opacity:.55}}
.rb-heat{animation:rb-heat 3.6s ease-in-out infinite}
@keyframes rb-heat{0%,100%{opacity:.25}50%{opacity:.9}}
.rb-s0,.rb-s1,.rb-s2,.rb-s3{animation-timing-function:ease-out;animation-iteration-count:infinite}
.rb-s0{animation-name:rb-s0}.rb-s1{animation-name:rb-s1}.rb-s2{animation-name:rb-s2}.rb-s3{animation-name:rb-s3}
@keyframes rb-s0{0%{transform:translate(0,0);opacity:0}15%{opacity:1}100%{transform:translate(-8px,-44px);opacity:0}}
@keyframes rb-s1{0%{transform:translate(0,0);opacity:0}15%{opacity:1}100%{transform:translate(9px,-36px);opacity:0}}
@keyframes rb-s2{0%{transform:translate(0,0);opacity:0}15%{opacity:1}100%{transform:translate(-3px,-56px);opacity:0}}
@keyframes rb-s3{0%{transform:translate(0,0);opacity:0}15%{opacity:1}100%{transform:translate(5px,-30px);opacity:0}}
`;
const DEFS = (
  <>
    <linearGradient id="rb-ht" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stopColor="#ff8a3d" stopOpacity="0.38" />
      <stop offset="1" stopColor="#ff8a3d" stopOpacity="0" />
    </linearGradient>
    <linearGradient id="rb-hb" x1="0" y1="1" x2="0" y2="0">
      <stop offset="0" stopColor="#ff8a3d" stopOpacity="0.38" />
      <stop offset="1" stopColor="#ff8a3d" stopOpacity="0" />
    </linearGradient>
    <linearGradient id="rb-hl" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stopColor="#ff8a3d" stopOpacity="0.32" />
      <stop offset="1" stopColor="#ff8a3d" stopOpacity="0" />
    </linearGradient>
    <linearGradient id="rb-hr" x1="1" y1="0" x2="0" y2="0">
      <stop offset="0" stopColor="#ff8a3d" stopOpacity="0.32" />
      <stop offset="1" stopColor="#ff8a3d" stopOpacity="0" />
    </linearGradient>
    <radialGradient id="rb-coal">
      <stop offset="0" stopColor="#ffc46b" />
      <stop offset="1" stopColor="#ff4a1c" />
    </radialGradient>
    <radialGradient id="rb-spark">
      <stop offset="0" stopColor="#fff3c4" />
      <stop offset="0.4" stopColor="#ffb347" />
      <stop offset="1" stopColor="#ff3d1f" stopOpacity="0" />
    </radialGradient>
  </>
);
/* Warmth breathing in from the band, under the stone. */
const UNDER = (
  <g className="rb-heat">
    <rect x="0" y={B} width={W} height="40" fill="url(#rb-ht)" />
    <rect x="0" y={H - B - 40} width={W} height="40" fill="url(#rb-hb)" />
    <rect x={B} y="0" width="34" height={H} fill="url(#rb-hl)" />
    <rect x={W - B - 34} y="0" width="34" height={H} fill="url(#rb-hr)" />
  </g>
);
const OVER = (
  <g>
    {COALS.map((c) => (
      <path
        key={c.k}
        className="rb-coal"
        d={c.d}
        fill="url(#rb-coal)"
        style={{ animationDelay: c.delay, mixBlendMode: "screen" }}
      />
    ))}
    {SPARKS.map((s, i) => (
      <circle
        key={i}
        className={`rb-s${s.path}`}
        cx={f(s.x)}
        cy={f(s.y)}
        r={f(s.r * 2.2)}
        fill="url(#rb-spark)"
        style={{ animationDuration: `${s.dur}s`, animationDelay: `${s.delay}s` }}
      />
    ))}
  </g>
);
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
