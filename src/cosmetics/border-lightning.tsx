/**
 * Lightning: the card held in a frame of live current (Storm
 * Collection, 2026-12-17). Legendary, the family's hero, on the level of
 * Ice and Lava Cracks: layered, fully animated, and reaching in over the
 * card's edge. It is drawn OVER the CSS edge and the rim of the card:
 *
 * - a band of dark storm glass between two plasma rails, with a jagged
 *   arc of current running the whole way round inside it, re-forming
 *   as it crackles, and pulses of energy racing clockwise along it;
 * - a charged orb in a gunmetal collar at each corner, with little arcs
 *   crawling over its surface;
 * - forked bolts striking in from the frame over the card's edges, one
 *   at a time, each with a spray of sparks where it lands;
 * - indigo light from the band falling into the card, breathing, and a
 *   slow shimmer crossing the glass.
 *
 * Gentle by design: every strike is small, short and far apart from
 * the next, nothing flashes the whole card, and reduced motion stops
 * the strikes outright and leaves the frame standing.
 *
 * The middle of the card is left alone: everything here lives in the
 * band, the corners and a short way in from the edges.
 *
 * GEOMETRY: a 630x880 box (the card's own 63:88) with
 * preserveAspectRatio "none" and no width or height, so the film,
 * drawn with object-fit `fill`, lays it exactly over any card. It is
 * clipped to the card's corners by the layer it sits in.
 *
 * Built by `npm run cosmetics:svg` into public/cosmetics/border-lightning.svg;
 * tests/unit/launch-art.test.ts rebuilds it and fails if the two drift.
 */
const W = 630,
  H = 880,
  /* The band's depth into the card. */
  B = 32;

let seed = 23;
function rnd() {
  seed = (seed * 16807) % 2147483647;
  return (seed - 1) / 2147483646;
}
const between = (a: number, b: number) => a + rnd() * (b - a);
const f = (n: number) => Number(n.toFixed(1)).toString();
type P = [number, number];
const pt = ([x, y]: P) => `${f(x)},${f(y)}`;
const line = (p: P[]) => `M${p.map(pt).join("L")}`;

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

/**
 * A bolt from `a` to `b`: the straight line, split again and again with
 * each new midpoint knocked sideways, less each time - the way a real
 * leader zigzags at every scale.
 */
function bolt(a: P, b: P, rough: number, levels: number): P[] {
  let pts: P[] = [a, b];
  let off = Math.hypot(b[0] - a[0], b[1] - a[1]) * rough;
  for (let l = 0; l < levels; l++) {
    const next: P[] = [pts[0]];
    for (let i = 1; i < pts.length; i++) {
      const p = pts[i - 1],
        q = pts[i];
      const len = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
      const n: P = [-(q[1] - p[1]) / len, (q[0] - p[0]) / len];
      const k = between(-off, off);
      next.push([(p[0] + q[0]) / 2 + n[0] * k, (p[1] + q[1]) / 2 + n[1] * k], q);
    }
    pts = next;
    off *= 0.52;
  }
  return pts;
}

/* ---- The band and its rails. ---------------------------------------- */

const band = roundRect(-8, 24) + roundRect(B, 22);
const innerRail = roundRect(B, 22);
const outerRail = roundRect(3, 26);
const MID = B / 2 + 1;

/* The arc of current inside the band, in three shapes it crackles
   between: the centreline, knocked across the band and back. */
const ARC_N = 170;
const arcs = [0, 1, 2].map(() => {
  const per = PERIM(MID, 22);
  const pts = Array.from({ length: ARC_N }, (_, i) => {
    const s = (i / ARC_N) * per;
    const [x, y] = perimeter(s, MID, 22);
    const [x2, y2] = perimeter(s + 1, MID, 22);
    const len = Math.hypot(x2 - x, y2 - y) || 1;
    const k = between(-10, 10) * (i % 2 ? 1 : 0.4);
    return [x + (-(y2 - y) / len) * k, y + ((x2 - x) / len) * k] as P;
  });
  return `${line(pts)}Z`;
});
/* Faint filaments in the glass: short threads of charge that twinkle. */
const THREADS = Array.from({ length: 30 }, (_, i) => {
  const per = PERIM(MID, 22);
  const s = (i / 30) * per + between(0, per / 40);
  const d = between(8, B - 6);
  const a = perimeter(s, d, 22),
    b = perimeter(s + between(26, 60), d + between(-6, 6), 22);
  return {
    d: line(bolt(a, b, 0.25, 3)),
    delay: (-between(0, 4)).toFixed(2),
    dur: between(2.4, 4.2).toFixed(1),
  };
});
const PULSE_PER = PERIM(MID, 22);

/* ---- The charged orbs at the corners. ------------------------------- */

const ORB_R = 18,
  ORB_AT = 34;
const CORNERS: P[] = [
  [ORB_AT, ORB_AT],
  [W - ORB_AT, ORB_AT],
  [W - ORB_AT, H - ORB_AT],
  [ORB_AT, H - ORB_AT],
];
/* Little arcs over each orb, drawn round its middle and turned. */
const ORB_ARCS = [0, 1, 2].map((k) => {
  const a = (k * 120 * Math.PI) / 180;
  const r = ORB_R - 2;
  return line(
    bolt(
      [Math.cos(a) * r, Math.sin(a) * r],
      [Math.cos(a + 2.2) * r, Math.sin(a + 2.2) * r],
      0.22,
      3,
    ),
  );
});

/* ---- Strikes: forked bolts reaching in over the card's edge. -------- */

type Strike = {
  main: string;
  forks: string[];
  root: P;
  dir: number;
  dur: number;
  delay: number;
};
/* Where each one comes from, and how far in it reaches. The sides take
   most of them; the top and the foot a few each; never the middle. */
const SPOTS: { side: "t" | "r" | "b" | "l"; at: number; reach: number }[] = [
  { side: "l", at: 0.24, reach: 104 },
  { side: "r", at: 0.4, reach: 116 },
  { side: "t", at: 0.66, reach: 92 },
  { side: "l", at: 0.7, reach: 110 },
  { side: "b", at: 0.3, reach: 64 },
  { side: "r", at: 0.82, reach: 100 },
  { side: "t", at: 0.22, reach: 86 },
  { side: "r", at: 0.14, reach: 96 },
  { side: "b", at: 0.76, reach: 60 },
  { side: "l", at: 0.48, reach: 98 },
];
const STRIKE_CYCLE = 9.6;
const strikes: Strike[] = SPOTS.map((s, i) => {
  const edge = B - 2;
  const root: P =
    s.side === "t"
      ? [s.at * W, edge]
      : s.side === "b"
        ? [s.at * W, H - edge]
        : s.side === "l"
          ? [edge, s.at * H]
          : [W - edge, s.at * H];
  const inward: P =
    s.side === "t"
      ? [0, 1]
      : s.side === "b"
        ? [0, -1]
        : s.side === "l"
          ? [1, 0]
          : [-1, 0];
  const lean = between(-0.55, 0.55);
  const tip: P = [
    root[0] + inward[0] * s.reach + inward[1] * lean * s.reach,
    root[1] + inward[1] * s.reach + inward[0] * lean * s.reach,
  ];
  const main = bolt(root, tip, 0.2, 5);
  const forks: string[] = [];
  for (let k = 0; k < 2; k++) {
    const from = main[Math.floor(between(0.25, 0.6) * main.length)];
    const ang =
      Math.atan2(tip[1] - root[1], tip[0] - root[0]) +
      (k ? 1 : -1) * between(0.45, 0.9);
    const len = s.reach * between(0.3, 0.5);
    forks.push(
      line(
        bolt(
          from,
          [from[0] + Math.cos(ang) * len, from[1] + Math.sin(ang) * len],
          0.24,
          4,
        ),
      ),
    );
  }
  return {
    main: line(main),
    forks,
    root,
    dir: (Math.atan2(inward[1], inward[0]) * 180) / Math.PI,
    dur: STRIKE_CYCLE,
    /* Spread evenly round the cycle: one strike at a time, never two. */
    delay: -((i * STRIKE_CYCLE) / SPOTS.length + between(0, 0.3)),
  };
});

/* ---- Crawlers: short arcs always licking in over the inner rail. --- */

const CRAWL = Array.from({ length: 22 }, (_, i) => {
  const per = PERIM(B, 22);
  const s0 = (i / 22) * per + between(0, per / 30);
  const a = perimeter(s0, B - 3, 22);
  const run = between(30, 64);
  const b = perimeter(s0 + run, B + between(6, 20), 22);
  const m = perimeter(s0 + run / 2, B + between(10, 26), 22);
  return {
    d: line([...bolt(a, m, 0.28, 3), ...bolt(m, b, 0.28, 3).slice(1)]),
    delay: (-between(0, 3)).toFixed(2),
    dur: between(1.6, 3.2).toFixed(1),
  };
});

/* ---- Sparks crawling along the band. -------------------------------- */

const MOTES = Array.from({ length: 26 }, () => {
  const p = perimeter(between(0, PULSE_PER), between(4, B - 2), 22);
  return {
    x: p[0],
    y: p[1],
    r: between(0.8, 1.8),
    delay: (-between(0, 5)).toFixed(2),
    dur: between(1.8, 3.6).toFixed(1),
  };
});

const GLINTS = [
  { x: ORB_AT - 5, y: ORB_AT - 6, s: 1.1 },
  { x: W - ORB_AT - 5, y: ORB_AT - 5, s: 0.8 },
  { x: W - ORB_AT - 5, y: H - ORB_AT - 6, s: 1 },
  { x: ORB_AT - 4, y: H - ORB_AT - 5, s: 0.9 },
].map((g, k) => ({ ...g, delay: `${(-k * 1.6).toFixed(2)}s` }));
const STAR = "M0,-10L1.3,-1.3L10,0L1.3,1.3L0,10L-1.3,1.3L-10,0L-1.3,-1.3Z";

const X = "bl";
const CSS = `
.${X}-a0,.${X}-a1,.${X}-a2{animation:${X}-arc 1.8s linear infinite}
.${X}-a1{animation-delay:-.6s}.${X}-a2{animation-delay:-1.2s}
@keyframes ${X}-arc{0%,100%{opacity:.25}10%{opacity:1}20%{opacity:.6}28%{opacity:1}42%{opacity:.25}}
.${X}-pulse{animation:${X}-pulse 3.2s linear infinite}
@keyframes ${X}-pulse{to{stroke-dashoffset:-${f(PULSE_PER / 2)}}}
.${X}-th{animation:${X}-th 3s ease-in-out infinite;opacity:.35}
@keyframes ${X}-th{0%,100%{opacity:.1}50%{opacity:.7}}
.${X}-cr{opacity:.4;animation:${X}-cr 2s steps(1) infinite}
@keyframes ${X}-cr{0%{opacity:0}18%{opacity:.85}30%{opacity:.25}44%{opacity:.7}60%,100%{opacity:0}}
.${X}-mo{animation:${X}-mo 3s ease-in-out infinite}
@keyframes ${X}-mo{0%,100%{opacity:.1}50%{opacity:1}}
.${X}-glow{animation:${X}-glow 4.8s ease-in-out infinite}
@keyframes ${X}-glow{0%,100%{opacity:.65}50%{opacity:1}}
.${X}-orb{animation:${X}-orb 2.6s ease-in-out infinite}
@keyframes ${X}-orb{0%,100%{opacity:.7}50%{opacity:1}}
.${X}-spin{animation:${X}-spin 2.2s linear infinite}
@keyframes ${X}-spin{to{transform:rotate(360deg)}}
.${X}-oa{animation:${X}-oa .9s steps(1) infinite;opacity:.8}
@keyframes ${X}-oa{0%{opacity:.9}33%{opacity:.3}66%{opacity:.7}}
.${X}-st{opacity:0;animation:${X}-st ${STRIKE_CYCLE}s linear infinite}
@keyframes ${X}-st{0%{opacity:0}1%{opacity:1}2.4%{opacity:.4}3.6%{opacity:1}7%{opacity:.75}11%,100%{opacity:0}}
.${X}-hit{opacity:0;animation:${X}-hit ${STRIKE_CYCLE}s ease-out infinite}
@keyframes ${X}-hit{0%{opacity:0}1.2%{opacity:.9}14%,100%{opacity:0}}
.${X}-p0,.${X}-p1,.${X}-p2{opacity:0;animation:${X}-p0 ${STRIKE_CYCLE}s ease-out infinite}
.${X}-p1{animation-name:${X}-p1}.${X}-p2{animation-name:${X}-p2}
${[24, 34, 46].map((l, k) => `@keyframes ${X}-p${k}{0%{opacity:0;transform:translate(0,0)}1.5%{opacity:1;transform:translate(0,0)}11%,100%{opacity:0;transform:translate(${l}px,0)}}`).join("\n")}
.${X}-sh{animation:${X}-sh 8s ease-in-out infinite}
@keyframes ${X}-sh{0%{transform:translate(-380px,0)}60%,100%{transform:translate(${W + 260}px,0)}}
.${X}-gl{animation:${X}-gl 6.4s ease-in-out infinite;transform-box:fill-box;transform-origin:50% 50%}
@keyframes ${X}-gl{0%,64%,100%{opacity:0;transform:scale(.2) rotate(0deg)}74%{opacity:1;transform:scale(1) rotate(45deg)}88%{opacity:0;transform:scale(.3) rotate(90deg)}}
@media (prefers-reduced-motion:reduce){*{animation:none!important}}
`;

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
          {(
            [
              ["t", "0", "0", "0", "1"],
              ["b", "0", "1", "0", "0"],
              ["l", "0", "0", "1", "0"],
              ["r", "1", "0", "0", "0"],
            ] as const
          ).map(([k, x1, y1, x2, y2]) => (
            <linearGradient key={k} id={`${X}-g${k}`} x1={x1} y1={y1} x2={x2} y2={y2}>
              <stop offset="0" stopColor="#6d5cff" stopOpacity="0.36" />
              <stop offset="0.45" stopColor="#4f46e5" stopOpacity="0.12" />
              <stop offset="1" stopColor="#4f46e5" stopOpacity="0" />
            </linearGradient>
          ))}
          <linearGradient id={`${X}-glass`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#1d1850" />
            <stop offset="0.35" stopColor="#0c0b26" />
            <stop offset="0.6" stopColor="#17133f" />
            <stop offset="1" stopColor="#0a0920" />
          </linearGradient>
          <linearGradient id={`${X}-sheen`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#c7d2fe" stopOpacity="0.28" />
            <stop offset="0.3" stopColor="#c7d2fe" stopOpacity="0" />
            <stop offset="0.55" stopColor="#c7d2fe" stopOpacity="0.1" />
            <stop offset="0.75" stopColor="#c7d2fe" stopOpacity="0" />
            <stop offset="1" stopColor="#c7d2fe" stopOpacity="0.2" />
          </linearGradient>
          <linearGradient id={`${X}-sweep`} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#ffffff" stopOpacity="0" />
            <stop offset="0.5" stopColor="#e0e7ff" stopOpacity="0.55" />
            <stop offset="1" stopColor="#ffffff" stopOpacity="0" />
          </linearGradient>
          <linearGradient id={`${X}-metal`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#d6dcf5" />
            <stop offset="0.45" stopColor="#3a3f63" />
            <stop offset="0.7" stopColor="#8b93bf" />
            <stop offset="1" stopColor="#262a45" />
          </linearGradient>
          <radialGradient id={`${X}-orb`} cx="0.4" cy="0.36" r="0.7">
            <stop offset="0" stopColor="#ffffff" />
            <stop offset="0.25" stopColor="#c7d2fe" />
            <stop offset="0.6" stopColor="#6366f1" />
            <stop offset="1" stopColor="#1e1b4b" />
          </radialGradient>
          <radialGradient id={`${X}-halo`}>
            <stop offset="0" stopColor="#a5b4fc" stopOpacity="0.75" />
            <stop offset="0.4" stopColor="#6366f1" stopOpacity="0.3" />
            <stop offset="1" stopColor="#4f46e5" stopOpacity="0" />
          </radialGradient>
          <radialGradient id={`${X}-hit`}>
            <stop offset="0" stopColor="#ffffff" stopOpacity="0.95" />
            <stop offset="0.25" stopColor="#a5b4fc" stopOpacity="0.55" />
            <stop offset="1" stopColor="#4f46e5" stopOpacity="0" />
          </radialGradient>
          <radialGradient id={`${X}-spark`}>
            <stop offset="0" stopColor="#ffffff" />
            <stop offset="0.45" stopColor="#a5b4fc" />
            <stop offset="1" stopColor="#6366f1" stopOpacity="0" />
          </radialGradient>
          <clipPath id={`${X}-clip`}>
            <path d={band} clipRule="evenodd" />
          </clipPath>
          {arcs.map((d, i) => (
            <path key={i} id={`${X}-c${i}`} d={d} fill="none" />
          ))}
        </defs>

        {/* The band's light falling into the card. */}
        <g className={`${X}-glow`}>
          <rect x="0" y={B} width={W} height="70" fill={`url(#${X}-gt)`} />
          <rect x="0" y={H - B - 70} width={W} height="70" fill={`url(#${X}-gb)`} />
          <rect x={B} y="0" width="58" height={H} fill={`url(#${X}-gl)`} />
          <rect x={W - B - 58} y="0" width="58" height={H} fill={`url(#${X}-gr)`} />
        </g>

        {/* A shadow just inside the band, so it stands up off the card. */}
        <path
          d={roundRect(B + 2, 20)}
          fill="none"
          stroke="#0a0820"
          strokeOpacity="0.35"
          strokeWidth="5"
        />

        {/* Storm glass. */}
        <path d={band} fillRule="evenodd" fill={`url(#${X}-glass)`} />
        <g fill="none" stroke="#818cf8" strokeWidth="0.9" strokeLinejoin="round">
          {THREADS.map((t, i) => (
            <path
              key={i}
              className={`${X}-th`}
              d={t.d}
              style={{ animationDelay: `${t.delay}s`, animationDuration: `${t.dur}s` }}
            />
          ))}
        </g>

        {/* The arc of current, crackling between its three shapes. */}
        <g fill="none" strokeLinejoin="round" strokeLinecap="round">
          {arcs.map((_, i) => (
            <g key={i} className={`${X}-a${i}`}>
              <use
                href={`#${X}-c${i}`}
                stroke="#6d5cff"
                strokeOpacity="0.3"
                strokeWidth="11"
              />
              <use
                href={`#${X}-c${i}`}
                stroke="#9fb0ff"
                strokeOpacity="0.8"
                strokeWidth="3.4"
              />
              <use href={`#${X}-c${i}`} stroke="#ffffff" strokeWidth="1.3" />
            </g>
          ))}
        </g>

        {/* Pulses racing clockwise along the band. */}
        <g fill="none" strokeLinecap="round">
          {[
            [12, "#6d5cff", 0.3],
            [5, "#a5b4fc", 0.75],
            [1.8, "#ffffff", 1],
          ].map(([w, c, o], i) => (
            <path
              key={i}
              className={`${X}-pulse`}
              d={roundRect(MID, 22)}
              stroke={c as string}
              strokeOpacity={o as number}
              strokeWidth={w as number}
              strokeDasharray={`${f(80 - i * 14)} ${f(PULSE_PER / 2 - 80 + i * 14)}`}
              strokeDashoffset={f(-i * 7)}
            />
          ))}
        </g>

        <path d={band} fillRule="evenodd" fill={`url(#${X}-sheen)`} />

        {/* Plasma rails: a glow and a bright wire on each side of the band. */}
        <g fill="none">
          <path d={innerRail} stroke="#6d5cff" strokeOpacity="0.35" strokeWidth="7" />
          <path d={innerRail} stroke="#c7d2fe" strokeWidth="1.8" />
          <path d={outerRail} stroke="#6d5cff" strokeOpacity="0.3" strokeWidth="5" />
          <path d={outerRail} stroke="#a5b4fc" strokeOpacity="0.85" strokeWidth="1.2" />
        </g>

        <g fill="none" strokeLinejoin="round" strokeLinecap="round">
          {CRAWL.map((c, i) => (
            <g
              key={i}
              className={`${X}-cr`}
              style={{ animationDelay: `${c.delay}s`, animationDuration: `${c.dur}s` }}
            >
              <path d={c.d} stroke="#7c8cff" strokeOpacity="0.35" strokeWidth="6" />
              <path d={c.d} stroke="#140f3d" strokeOpacity="0.5" strokeWidth="3" />
              <path d={c.d} stroke="#e0e7ff" strokeWidth="1.1" />
            </g>
          ))}
        </g>

        <g fill={`url(#${X}-spark)`}>
          {MOTES.map((m, i) => (
            <circle
              key={i}
              className={`${X}-mo`}
              cx={f(m.x)}
              cy={f(m.y)}
              r={f(m.r * 2)}
              style={{ animationDelay: `${m.delay}s`, animationDuration: `${m.dur}s` }}
            />
          ))}
        </g>

        {/* Strikes over the card's edge, one at a time. */}
        {strikes.map((s, i) => {
          const timing = { animationDelay: `${s.delay.toFixed(2)}s` };
          return (
            <g key={i}>
              <circle
                className={`${X}-hit`}
                cx={f(s.root[0])}
                cy={f(s.root[1])}
                r="60"
                fill={`url(#${X}-hit)`}
                style={timing}
              />
              <g
                className={`${X}-st`}
                style={timing}
                fill="none"
                strokeLinejoin="round"
                strokeLinecap="round"
              >
                <path
                  id={`${X}-s${i}`}
                  d={`${s.main}${s.forks.map((d) => d).join("")}`}
                />
                <use
                  href={`#${X}-s${i}`}
                  stroke="#6d5cff"
                  strokeOpacity="0.18"
                  strokeWidth="18"
                />
                <use
                  href={`#${X}-s${i}`}
                  stroke="#140f3d"
                  strokeOpacity="0.55"
                  strokeWidth="8"
                />
                <use
                  href={`#${X}-s${i}`}
                  stroke="#7c8cff"
                  strokeOpacity="0.4"
                  strokeWidth="10"
                />
                <use
                  href={`#${X}-s${i}`}
                  stroke="#b4c2ff"
                  strokeOpacity="0.9"
                  strokeWidth="4.4"
                />
                <use href={`#${X}-s${i}`} stroke="#ffffff" strokeWidth="2" />
              </g>
              <g transform={`translate(${pt(s.root)}) rotate(${f(s.dir)})`}>
                {[-50, -22, 8, 34, 58].map((a, k) => (
                  <g key={k} transform={`rotate(${a})`}>
                    <circle
                      className={`${X}-p${(i + k) % 3}`}
                      r={f(between(1.8, 3))}
                      fill={`url(#${X}-spark)`}
                      style={timing}
                    />
                  </g>
                ))}
              </g>
            </g>
          );
        })}

        {/* The corner orbs, each in its collar, arcs crawling over it. */}
        {CORNERS.map(([x, y], i) => (
          <g key={i} transform={`translate(${x} ${y})`}>
            <circle className={`${X}-orb`} r="48" fill={`url(#${X}-halo)`} />
            <circle r={ORB_R + 4} fill={`url(#${X}-metal)`} />
            <circle r={ORB_R + 1.2} fill="#0c0b26" />
            <circle r={ORB_R} fill={`url(#${X}-orb)`} />
            <g
              className={`${X}-spin`}
              style={{ animationDelay: `${-i * 0.55}s` }}
              fill="none"
              strokeLinecap="round"
            >
              {ORB_ARCS.map((d, k) => (
                <g
                  key={k}
                  className={`${X}-oa`}
                  style={{ animationDelay: `${-k * 0.3}s` }}
                >
                  <path d={d} stroke="#ffffff" strokeOpacity="0.5" strokeWidth="2.4" />
                  <path d={d} stroke="#ffffff" strokeWidth="0.9" />
                </g>
              ))}
            </g>
            <ellipse cx="-4" cy="-6" rx="5" ry="3" fill="#ffffff" opacity="0.7" />
          </g>
        ))}

        {/* A slow shimmer of light crossing the glass. */}
        <g clipPath={`url(#${X}-clip)`}>
          <g transform="skewX(-20)">
            <rect
              className={`${X}-sh`}
              x="0"
              y="-200"
              width="140"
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
