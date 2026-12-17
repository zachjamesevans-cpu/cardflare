/**
 * Heart: a band of cut rose stone set with heart-cut rubies (Heartbeat,
 * 2026-12-17). Epic, the same bar as Inferno and Frozen: layered,
 * lit and alive, a step below a Legendary.
 *
 * - a band of rose stone, a crown row of facets catching the light from
 *   the top left and a pavilion row falling away, between two rose-gold
 *   rails with a row of tiny pearls along the outside;
 * - seven heart-cut stones set into the band in rose-gold, the largest
 *   at the foot, which beats: lub-dub, rest, lub-dub;
 * - a spot of light travelling round the band, glints on the stones in
 *   turn, a soft rose glow breathing behind it all, and a few small
 *   hearts lifting off the top and fading.
 *
 * Geometry is the profile-border convention: a 400x400 box, the picture
 * filling the middle out to radius 148, the band starting at 149. This
 * is NOT a wrap ring: nothing here is drawn on the picture, so the
 * standard mask (which stops every layer at the picture's edge) loses
 * nothing. A heart motif laid over someone's face would read as a
 * sticker on the photo rather than a setting around it.
 *
 * Built by `npm run cosmetics:svg` into public/cosmetics/ring-heart.svg;
 * tests/unit/launch-art.test.ts rebuilds it and fails if the two drift.
 */
const CX = 200,
  CY = 200,
  R_IN = 149,
  R_OUT = 167;
/* Class and id prefix, so two drawings on one page never collide. */
const X = "rh";

let seed = 29;
function rnd() {
  seed = (seed * 16807) % 2147483647;
  return (seed - 1) / 2147483646;
}
const between = (a: number, b: number) => a + rnd() * (b - a);
const f = (n: number) => Number(n.toFixed(2)).toString();
type P = [number, number];
const pt = ([x, y]: P) => `${f(x)},${f(y)}`;
const clamp = (n: number) => Math.min(1, Math.max(0, n));
const LIGHT: P = [-0.6, -0.8];
const lit = ([x, y]: P) => x * LIGHT[0] + y * LIGHT[1];

const hex = (c: string) => [1, 3, 5].map((k) => parseInt(c.slice(k, k + 2), 16));
function ramp(stops: string[], t: number): string {
  const u = clamp(t) * (stops.length - 1);
  const k = Math.min(stops.length - 2, Math.floor(u));
  const a = hex(stops[k]),
    b = hex(stops[k + 1]);
  return (
    "#" +
    a
      .map((v, j) => Math.round(v + (b[j] - v) * (u - k)))
      .map((v) => v.toString(16).padStart(2, "0"))
      .join("")
  );
}
/* The band: rose quartz. The stones: a deeper, brighter ruby pink. */
const BAND = ["#4a1029", "#8e2f57", "#d0668f", "#f7a9c6", "#ffe4ee"];
const GEM = ["#3a0015", "#7d0634", "#c8124f", "#ff3d7f", "#ff9dc1", "#fff0f5"];

/* ---- The band: crown facets outside, pavilion in. ------------------ */

const N = 64;
const at = (i: number, r: number): P => {
  const a = (2 * Math.PI * i) / N;
  return [CX + r * Math.cos(a), CY + r * Math.sin(a)];
};
const R_MID = (R_IN + R_OUT) / 2 + 1.5;
const band = Array.from({ length: N }, (_, i) => {
  const a = (2 * Math.PI * (i + 0.5)) / N;
  const face = lit([Math.cos(a), Math.sin(a)]);
  const tri = (p: P[], t: number) => ({
    d: `M${p.map(pt).join("L")}Z`,
    c: ramp(BAND, rnd() < 0.07 ? between(0.82, 0.95) : t + between(-0.08, 0.08)),
  });
  return [
    tri([at(i, R_OUT), at(i + 1, R_OUT), at(i + 0.5, R_MID)], 0.5 + face * 0.32),
    tri([at(i + 0.5, R_MID), at(i + 1, R_OUT), at(i + 1.5, R_MID)], 0.4 + face * 0.28),
    tri([at(i + 0.5, R_MID), at(i + 1.5, R_MID), at(i + 1, R_IN)], 0.36 - face * 0.2),
    tri([at(i, R_IN), at(i + 0.5, R_MID), at(i + 1, R_IN)], 0.28 - face * 0.16),
  ];
}).flat();
const annulus = (r1: number, r2: number) =>
  `M${CX + r2},${CY}A${r2},${r2} 0 1 0 ${CX - r2},${CY}A${r2},${r2} 0 1 0 ${CX + r2},${CY}Z` +
  `M${CX + r1},${CY}A${r1},${r1} 0 1 1 ${CX - r1},${CY}A${r1},${r1} 0 1 1 ${CX + r1},${CY}Z`;

/* ---- A heart-cut stone in a unit box: 2 wide, tip at y=1. ---------- */

const HEART =
  "M0,.95C-.35,.66 -1,.24 -1,-.3C-1,-.66 -.74,-.88 -.46,-.88C-.24,-.88 -.08,-.76 0,-.56" +
  "C.08,-.76 .24,-.88 .46,-.88C.74,-.88 1,-.66 1,-.3C1,.24 .35,.66 0,.95Z";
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
const GN = 22;
const gOut = Array.from({ length: GN }, (_, i) => heartAt((2 * Math.PI * i) / GN));
const gIn = Array.from({ length: GN }, (_, i) =>
  heartAt((2 * Math.PI * (i + 0.5)) / GN, 0.55),
).map(([x, y]): P => [x - 0.05, y - 0.06]);
function facing(a: P, b: P) {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  return lit([(b[1] - a[1]) / len, -(b[0] - a[0]) / len]);
}
const gemFacets = Array.from({ length: GN }, (_, i) => {
  const j = (i + 1) % GN;
  const face = facing(gOut[i], gOut[j]);
  return [
    { d: [gOut[i], gOut[j], gIn[i]], c: ramp(GEM, 0.5 + face * 0.4) },
    { d: [gIn[i], gOut[j], gIn[j]], c: ramp(GEM, 0.36 + face * 0.32 + (i % 3) * 0.05) },
    { d: [gIn[i], gIn[j], [-0.05, -0.08] as P], c: ramp(GEM, 0.55 - face * 0.25) },
  ];
}).flat();
const table = `M${gIn.map(pt).join("L")}Z`;

/* Seven stones round the band, the biggest at the foot. */
const STONES = [
  { a: 90, s: 25, beat: true },
  { a: 48, s: 15 },
  { a: 132, s: 15 },
  { a: 2, s: 13 },
  { a: 178, s: 13 },
  { a: -42, s: 12 },
  { a: -138, s: 12 },
  { a: -90, s: 17 },
].map((g, i) => {
  const rad = (g.a * Math.PI) / 180;
  const r = g.beat ? R_OUT - 2 : (R_IN + R_OUT) / 2;
  return {
    ...g,
    x: CX + r * Math.cos(rad),
    y: CY + r * Math.sin(rad) + (g.beat ? 4 : 0),
    tilt: g.beat ? 0 : (g.a - 90) * 0.12,
    glint: `${(-i * 0.9).toFixed(2)}s`,
  };
});

/* Pearls along the outside rail, skipping where a stone sits. */
const PEARLS = Array.from({ length: 72 }, (_, i) => (360 * i) / 72)
  .filter((d) =>
    STONES.every((s) => {
      const gap = Math.abs(((d - s.a + 540) % 360) - 180);
      return gap > s.s * 0.42 + 4;
    }),
  )
  .map((d) => {
    const a = (d * Math.PI) / 180;
    return { x: CX + (R_OUT + 3.6) * Math.cos(a), y: CY + (R_OUT + 3.6) * Math.sin(a) };
  });

/* Small hearts lifting off the top half and fading before the edge. */
const FLOAT = Array.from({ length: 11 }, (_, i) => {
  const a = ((-160 + (140 * i) / 10 + between(-5, 5)) * Math.PI) / 180;
  const r = R_OUT + between(6, 12);
  const dur = between(3.6, 5.4);
  return {
    x: CX + r * Math.cos(a),
    y: CY + r * Math.sin(a),
    s: between(3.6, 6.2),
    path: i % 3,
    dur: dur.toFixed(1),
    delay: (-between(0, dur)).toFixed(2),
  };
});
const STAR = "M0,-1L.16,-.16L1,0L.16,.16L0,1L-.16,.16L-1,0L-.16,-.16Z";

const CSS = `
.${X}-halo{animation:${X}-halo 4s ease-in-out infinite}
@keyframes ${X}-halo{0%,100%{opacity:.65}50%{opacity:1}}
.${X}-spin{animation:${X}-spin 7s linear infinite;transform-origin:200px 200px}
@keyframes ${X}-spin{to{transform:rotate(360deg)}}
.${X}-beat{animation:${X}-beat 1.6s ease-in-out infinite;transform-box:fill-box;transform-origin:50% 55%}
@keyframes ${X}-beat{0%,40%,100%{transform:scale(1)}10%{transform:scale(1.13)}20%{transform:scale(1.02)}30%{transform:scale(1.09)}}
.${X}-bglow{animation:${X}-bglow 1.6s ease-in-out infinite}
@keyframes ${X}-bglow{0%,40%,100%{opacity:.35}10%{opacity:1}30%{opacity:.8}}
.${X}-gl{animation:${X}-gl 7.2s ease-in-out infinite;transform-box:fill-box;transform-origin:50% 50%}
@keyframes ${X}-gl{0%,72%,100%{opacity:0;transform:scale(.2) rotate(0)}82%{opacity:1;transform:scale(1) rotate(45deg)}93%{opacity:0;transform:scale(.3) rotate(90deg)}}
.${X}-f0,.${X}-f1,.${X}-f2{animation-timing-function:ease-out;animation-iteration-count:infinite}
.${X}-f0{animation-name:${X}-f0}.${X}-f1{animation-name:${X}-f1}.${X}-f2{animation-name:${X}-f2}
@keyframes ${X}-f0{0%{transform:translate(0,4px) scale(.5);opacity:0}20%{opacity:1}100%{transform:translate(-6px,-22px) scale(1);opacity:0}}
@keyframes ${X}-f1{0%{transform:translate(0,4px) scale(.5);opacity:0}20%{opacity:1}100%{transform:translate(6px,-20px) scale(1);opacity:0}}
@keyframes ${X}-f2{0%{transform:translate(0,4px) scale(.5);opacity:0}25%{opacity:1}100%{transform:translate(0,-26px) scale(1.1);opacity:0}}
@media (prefers-reduced-motion:reduce){*{animation:none!important}}
`;

export default function App() {
  return (
    <div>
      <style>{CSS}</style>
      <svg
        viewBox="0 0 400 400"
        preserveAspectRatio="xMidYMid meet"
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          <path id={`${X}-h`} d={HEART} />
          <radialGradient
            id={`${X}-halo`}
            gradientUnits="userSpaceOnUse"
            cx={CX}
            cy={CY}
            r="200"
          >
            <stop offset="0.72" stopColor="#ff6f9f" stopOpacity="0" />
            <stop offset="0.8" stopColor="#ff6f9f" stopOpacity="0.5" />
            <stop offset="0.9" stopColor="#e0408a" stopOpacity="0.2" />
            <stop offset="1" stopColor="#c02a78" stopOpacity="0" />
          </radialGradient>
          <linearGradient id={`${X}-gold`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#fff0de" />
            <stop offset="0.35" stopColor="#e6a98f" />
            <stop offset="0.6" stopColor="#9c5a4c" />
            <stop offset="0.85" stopColor="#f3c3a8" />
            <stop offset="1" stopColor="#b87563" />
          </linearGradient>
          <linearGradient id={`${X}-sheen`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#ffffff" stopOpacity="0.35" />
            <stop offset="0.4" stopColor="#ffffff" stopOpacity="0" />
            <stop offset="0.75" stopColor="#ffffff" stopOpacity="0" />
            <stop offset="1" stopColor="#ffffff" stopOpacity="0.15" />
          </linearGradient>
          <radialGradient id={`${X}-spot`}>
            <stop offset="0" stopColor="#ffffff" stopOpacity="0.9" />
            <stop offset="0.4" stopColor="#ffe0ec" stopOpacity="0.35" />
            <stop offset="1" stopColor="#ffe0ec" stopOpacity="0" />
          </radialGradient>
          <radialGradient id={`${X}-pearl`} cx="0.35" cy="0.3" r="0.75">
            <stop offset="0" stopColor="#ffffff" />
            <stop offset="0.6" stopColor="#ffd6e4" />
            <stop offset="1" stopColor="#c98aa3" />
          </radialGradient>
          <radialGradient id={`${X}-table`} cx="0.3" cy="0.25" r="0.8">
            <stop offset="0" stopColor="#ffffff" stopOpacity="0.75" />
            <stop offset="0.55" stopColor="#ffffff" stopOpacity="0" />
          </radialGradient>
          <radialGradient id={`${X}-beatglow`}>
            <stop offset="0" stopColor="#ff5c93" stopOpacity="0.7" />
            <stop offset="1" stopColor="#ff5c93" stopOpacity="0" />
          </radialGradient>
          <radialGradient
            id={`${X}-float`}
            cx="-0.3"
            cy="-0.4"
            r="1.6"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0" stopColor="#fff0f5" />
            <stop offset="0.5" stopColor="#ff9dc1" />
            <stop offset="1" stopColor="#e0336f" />
          </radialGradient>
          <clipPath id={`${X}-band`}>
            <path d={annulus(R_IN, R_OUT)} clipRule="evenodd" />
          </clipPath>
          {/* One heart-cut stone in its rose-gold setting. */}
          <g id={`${X}-gem`}>
            <use href={`#${X}-h`} transform="scale(1.14)" fill="#3a0f1e" />
            <use href={`#${X}-h`} transform="scale(1.1)" fill={`url(#${X}-gold)`} />
            {gemFacets.map((t, i) => (
              <path key={i} d={`M${t.d.map(pt).join("L")}Z`} fill={t.c} />
            ))}
            <path d={table} fill={`url(#${X}-table)`} />
            <path
              d={table}
              fill="none"
              stroke="#ffffff"
              strokeOpacity="0.4"
              strokeWidth="0.03"
            />
          </g>
        </defs>

        <circle
          className={`${X}-halo`}
          cx={CX}
          cy={CY}
          r="200"
          fill={`url(#${X}-halo)`}
        />

        {/* The band, on a bed of its darkest colour. */}
        <path d={annulus(R_IN - 0.5, R_OUT + 0.5)} fillRule="evenodd" fill={BAND[0]} />
        {band.map((t, i) => (
          <path key={i} d={t.d} fill={t.c} />
        ))}
        <path d={annulus(R_IN, R_OUT)} fillRule="evenodd" fill={`url(#${X}-sheen)`} />
        <circle
          cx={CX}
          cy={CY}
          r={R_MID}
          fill="none"
          stroke="#ffffff"
          strokeOpacity="0.25"
          strokeWidth="0.8"
        />
        {/* The light travelling round the band. */}
        <g clipPath={`url(#${X}-band)`}>
          <g className={`${X}-spin`}>
            <ellipse
              cx={CX}
              cy={CY - (R_IN + R_OUT) / 2}
              rx="34"
              ry="14"
              fill={`url(#${X}-spot)`}
            />
          </g>
        </g>
        {/* Rose-gold rails and the pearls outside them. */}
        <circle
          cx={CX}
          cy={CY}
          r={R_IN}
          fill="none"
          stroke={`url(#${X}-gold)`}
          strokeWidth="2.4"
        />
        <circle
          cx={CX}
          cy={CY}
          r={R_OUT}
          fill="none"
          stroke={`url(#${X}-gold)`}
          strokeWidth="2.2"
        />
        {PEARLS.map((p, i) => (
          <circle key={i} cx={f(p.x)} cy={f(p.y)} r="1.9" fill={`url(#${X}-pearl)`} />
        ))}

        {/* The stones; the one at the foot beats. */}
        {STONES.map((s, i) => (
          <g key={i} transform={`translate(${f(s.x)} ${f(s.y)})`}>
            {s.beat ? (
              <circle
                className={`${X}-bglow`}
                r={s.s * 1.9}
                fill={`url(#${X}-beatglow)`}
              />
            ) : null}
            <g className={s.beat ? `${X}-beat` : undefined}>
              <g transform={`rotate(${f(s.tilt)}) scale(${s.s})`}>
                <use href={`#${X}-gem`} />
              </g>
            </g>
            <g
              transform={`translate(${f(-s.s * 0.45)} ${f(-s.s * 0.55)}) scale(${f(s.s * 0.55)})`}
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

        {/* Little hearts lifting off. */}
        {FLOAT.map((h, i) => (
          <g key={i} transform={`translate(${f(h.x)} ${f(h.y)})`}>
            <g
              className={`${X}-f${h.path}`}
              style={{ animationDuration: `${h.dur}s`, animationDelay: `${h.delay}s` }}
            >
              <use
                href={`#${X}-h`}
                transform={`scale(${f(h.s)})`}
                fill={`url(#${X}-float)`}
              />
            </g>
          </g>
        ))}
      </svg>
    </div>
  );
}
