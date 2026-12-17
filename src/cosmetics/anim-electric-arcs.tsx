/**
 * Electric Arcs: current running round the card's edge (Storm
 * Collection, 2026-12-17). Rare: a step above a flickering tiled
 * pattern, a step below the Epic pieces of the set.
 *
 * Laid over the card face, and only near its edge:
 *
 * - arcs leaping from contact to contact just inside the edge, one hop
 *   after the next, so two chains of current chase each other round the
 *   card clockwise;
 * - each contact glowing as the current lands on it, and a few sparks
 *   falling away from it;
 * - now and then an arc jumping a corner;
 * - a faint violet charge along the edge, breathing.
 *
 * Every arc is small and short, nothing crosses the middle of the card,
 * and reduced motion leaves only the faint charge on the edge.
 *
 * GEOMETRY: a 630x880 box (the card's own 63:88) with
 * preserveAspectRatio "none" and no width or height, so the film,
 * drawn with object-fit `fill`, lays it exactly over any card.
 *
 * Built by `npm run cosmetics:svg` into public/cosmetics/anim-electric-arcs.svg;
 * tests/unit/launch-art.test.ts rebuilds it and fails if the two drift.
 */
const W = 630,
  H = 880;

let seed = 59;
function rnd() {
  seed = (seed * 16807) % 2147483647;
  return (seed - 1) / 2147483646;
}
const between = (a: number, b: number) => a + rnd() * (b - a);
const f = (n: number) => Number(n.toFixed(1)).toString();
type P = [number, number];
const pt = ([x, y]: P) => `${f(x)},${f(y)}`;
const line = (p: P[]) => `M${p.map(pt).join("L")}`;

/** A point `s` along a rounded rectangle inset by `d`, clockwise. */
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
const roundRect = (d: number, rr: number) =>
  `M${d + rr},${d}H${W - d - rr}A${rr},${rr} 0 0 1 ${W - d},${d + rr}V${H - d - rr}` +
  `A${rr},${rr} 0 0 1 ${W - d - rr},${H - d}H${d + rr}A${rr},${rr} 0 0 1 ${d},${H - d - rr}` +
  `V${d + rr}A${rr},${rr} 0 0 1 ${d + rr},${d}Z`;

/** A bolt from `a` to `b`, by midpoint displacement. */
function bolt(a: P, b: P, rough: number, levels: number): P[] {
  let pts: P[] = [a, b];
  let off = Math.hypot(b[0] - a[0], b[1] - a[1]) * rough;
  for (let l = 0; l < levels; l++) {
    const next: P[] = [pts[0]];
    for (let i = 1; i < pts.length; i++) {
      const p = pts[i - 1],
        q = pts[i];
      const len = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
      const k = between(-off, off);
      next.push(
        [
          (p[0] + q[0]) / 2 - ((q[1] - p[1]) / len) * k,
          (p[1] + q[1]) / 2 + ((q[0] - p[0]) / len) * k,
        ],
        q,
      );
    }
    pts = next;
    off *= 0.5;
  }
  return pts;
}

/* The contacts the current hops between, just inside the edge. */
const INSET = 15,
  RR = 24,
  N = 28;
const PER = PERIM(INSET, RR);
const CONTACTS = Array.from({ length: N }, (_, k) =>
  perimeter((k / N) * PER + between(-8, 8), INSET, RR),
);
/* Each hop bows in over the card a little, the way an arc lifts. */
const HOPS = CONTACTS.map((a, k) => {
  const b = CONTACTS[(k + 1) % N];
  const s = ((k + 0.5) / N) * PER;
  const onSide = a[0] < 60 || a[0] > W - 60;
  /* Lower over the top and foot, where the card's own text runs close. */
  const mid = perimeter(s, INSET + (onSide ? between(18, 34) : between(9, 18)), RR);
  const pts = [...bolt(a, mid, 0.22, 3), ...bolt(mid, b, 0.22, 3).slice(1)];
  return line(pts);
});
const CYCLE = 5.6;
const delay = (k: number) => `${(-((N - k) / N) * CYCLE).toFixed(2)}s`;

/* Jumps across the corners, now and then. */
const SIDE_W = W - 2 * INSET - 2 * RR,
  SIDE_H = H - 2 * INSET - 2 * RR,
  ARC = (Math.PI / 2) * RR;
/* The middle of each rounded corner, clockwise from the top right. */
const CORNER_AT = [
  SIDE_W + ARC / 2,
  SIDE_W + ARC + SIDE_H + ARC / 2,
  2 * SIDE_W + SIDE_H + 2 * ARC + ARC / 2,
  PER - ARC / 2,
];
const CORNER_JUMPS = CORNER_AT.map((at, c) => {
  const a = perimeter(at - 70, INSET + 2, RR),
    b = perimeter(at + 70, INSET + 2, RR);
  return {
    d: line(bolt(a, b, 0.2, 5)),
    delay: `${(-c * 2.1 - 0.7).toFixed(2)}s`,
  };
});

/* Sparks falling away from a few contacts as the current lands. */
const SPARKS = CONTACTS.filter((_, k) => k % 3 === 1).map((p) => ({
  p,
  k: CONTACTS.indexOf(p),
  len: between(16, 30),
}));

const X = "ea";
const CSS = `
.${X}-hop{opacity:0;animation:${X}-hop ${CYCLE}s linear infinite}
@keyframes ${X}-hop{0%{opacity:0}1%{opacity:1}3%{opacity:.5}5%{opacity:1}9%{opacity:.8}17%,50%{opacity:0}51%{opacity:1}53%{opacity:.5}55%{opacity:1}59%{opacity:.8}67%,100%{opacity:0}}
.${X}-node{opacity:.25;animation:${X}-node ${CYCLE}s ease-out infinite;transform-box:fill-box;transform-origin:50% 50%}
@keyframes ${X}-node{0%{opacity:.25;transform:scale(.6)}1%{opacity:1;transform:scale(1.25)}14%,50%{opacity:.25;transform:scale(.6)}51%{opacity:1;transform:scale(1.25)}64%,100%{opacity:.25;transform:scale(.6)}}
.${X}-cj{opacity:0;animation:${X}-cj 8.4s linear infinite}
@keyframes ${X}-cj{0%{opacity:0}1%{opacity:.95}2.5%{opacity:.3}4%{opacity:.9}8%,100%{opacity:0}}
.${X}-sp{opacity:0;animation:${X}-sp ${CYCLE}s ease-in infinite}
@keyframes ${X}-sp{0%{opacity:0;transform:translate(0,0)}1.5%{opacity:1;transform:translate(0,0)}14%{opacity:0;transform:translate(0,24px)}50%{opacity:0;transform:translate(0,0)}51.5%{opacity:1;transform:translate(0,0)}64%,100%{opacity:0;transform:translate(0,24px)}}
.${X}-edge{animation:${X}-edge 4.2s ease-in-out infinite}
@keyframes ${X}-edge{0%,100%{opacity:.45}50%{opacity:.9}}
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
          <radialGradient id={`${X}-node`}>
            <stop offset="0" stopColor="#ffffff" />
            <stop offset="0.3" stopColor="#a5d8ff" />
            <stop offset="1" stopColor="#6d5cff" stopOpacity="0" />
          </radialGradient>
          {HOPS.map((d, k) => (
            <path key={k} id={`${X}-h${k}`} d={d} />
          ))}
          {CORNER_JUMPS.map((c, k) => (
            <path key={k} id={`${X}-j${k}`} d={c.d} />
          ))}
        </defs>

        {/* A faint charge along the edge. */}
        <g className={`${X}-edge`} fill="none">
          <path
            d={roundRect(INSET - 6, RR + 4)}
            stroke="#6d5cff"
            strokeOpacity="0.28"
            strokeWidth="26"
          />
          <path
            d={roundRect(INSET, RR)}
            stroke="#6d5cff"
            strokeOpacity="0.3"
            strokeWidth="8"
          />
          <path
            d={roundRect(INSET, RR)}
            stroke="#c7d2fe"
            strokeOpacity="0.55"
            strokeWidth="1.2"
          />
        </g>

        <g fill="none" strokeLinejoin="round" strokeLinecap="round">
          {HOPS.map((_, k) => (
            <g key={k} className={`${X}-hop`} style={{ animationDelay: delay(k) }}>
              <use
                href={`#${X}-h${k}`}
                stroke="#6d5cff"
                strokeOpacity="0.32"
                strokeWidth="15"
              />
              <use
                href={`#${X}-h${k}`}
                stroke="#1a1450"
                strokeOpacity="0.55"
                strokeWidth="5.5"
              />
              <use href={`#${X}-h${k}`} stroke="#8fd3ff" strokeWidth="3.4" />
              <use href={`#${X}-h${k}`} stroke="#ffffff" strokeWidth="1.4" />
            </g>
          ))}
          {CORNER_JUMPS.map((c, k) => (
            <g key={k} className={`${X}-cj`} style={{ animationDelay: c.delay }}>
              <use
                href={`#${X}-j${k}`}
                stroke="#6d5cff"
                strokeOpacity="0.3"
                strokeWidth="11"
              />
              <use
                href={`#${X}-j${k}`}
                stroke="#1a1450"
                strokeOpacity="0.45"
                strokeWidth="4.5"
              />
              <use href={`#${X}-j${k}`} stroke="#b4c2ff" strokeWidth="2.6" />
              <use href={`#${X}-j${k}`} stroke="#ffffff" strokeWidth="1.1" />
            </g>
          ))}
        </g>

        {CONTACTS.map((p, k) => (
          <circle
            key={k}
            className={`${X}-node`}
            cx={f(p[0])}
            cy={f(p[1])}
            r="11"
            fill={`url(#${X}-node)`}
            style={{ animationDelay: delay(k) }}
          />
        ))}

        {SPARKS.map((s, i) => (
          <circle
            key={i}
            className={`${X}-sp`}
            cx={f(s.p[0] + between(-4, 4))}
            cy={f(s.p[1])}
            r="2.4"
            fill={`url(#${X}-node)`}
            style={{ animationDelay: delay(s.k) }}
          />
        ))}
      </svg>
    </div>
  );
}
