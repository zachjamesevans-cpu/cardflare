/**
 * Lightning: a holo foil of forked lightning laid over the card face
 * (Storm Collection, 2026-12-17). Rare: a step above a flat tiled
 * pattern, a step below the Epic pieces of the set.
 *
 * It sits OVER the card's own art, so it is almost all clear:
 *
 * - thin forks of lightning printed in electric blue and violet foil,
 *   running in from the edges and across the face, faint at rest;
 * - a slow band of light sweeping across the card that makes the foil
 *   catch as it passes, the way a holo card does when it is tilted;
 * - now and then a single fork brightens for a moment, small and far
 *   apart, never the whole card at once;
 * - a few glints at the forks' tips.
 *
 * Reduced motion leaves the faint foil and nothing moving.
 *
 * GEOMETRY: a 630x880 box (the card's own 63:88) with
 * preserveAspectRatio "none" and no width or height, so the film,
 * drawn with object-fit `fill`, lays it exactly over any card.
 *
 * Built by `npm run cosmetics:svg` into public/cosmetics/pattern-lightning.svg;
 * tests/unit/launch-art.test.ts rebuilds it and fails if the two drift.
 */
const W = 630,
  H = 880;

let seed = 41;
function rnd() {
  seed = (seed * 16807) % 2147483647;
  return (seed - 1) / 2147483646;
}
const between = (a: number, b: number) => a + rnd() * (b - a);
const f = (n: number) => Number(n.toFixed(1)).toString();
type P = [number, number];
const pt = ([x, y]: P) => `${f(x)},${f(y)}`;
const line = (p: P[]) => `M${p.map(pt).join("L")}`;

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

/* Each fork: where it enters, where it dies out. Laid so they cross the
   face in a loose diagonal weave and leave no part of it busy. */
const FORKS: [P, P][] = [
  [
    [-10, 120],
    [330, 360],
  ],
  [
    [640, 60],
    [380, 300],
  ],
  [
    [120, -10],
    [250, 330],
  ],
  [
    [640, 520],
    [300, 700],
  ],
  [
    [-10, 640],
    [260, 520],
  ],
  [
    [480, 890],
    [400, 610],
  ],
  [
    [-10, 380],
    [180, 470],
  ],
  [
    [640, 300],
    [470, 420],
  ],
];
const forks = FORKS.map(([a, b]) => {
  const main = bolt(a, b, 0.16, 6);
  const parts = [line(main)];
  const tips: P[] = [b];
  const n = 2 + Math.floor(rnd() * 2);
  for (let k = 0; k < n; k++) {
    const from = main[Math.floor(between(0.2, 0.75) * main.length)];
    const base = Math.atan2(b[1] - a[1], b[0] - a[0]);
    const ang = base + (k % 2 ? 1 : -1) * between(0.35, 0.85);
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) * between(0.18, 0.36);
    const end: P = [from[0] + Math.cos(ang) * len, from[1] + Math.sin(ang) * len];
    parts.push(line(bolt(from, end, 0.2, 4)));
    tips.push(end);
  }
  return { d: parts.join(""), tips };
});

/* The forks that flicker, each on its own clock, far apart. */
const FLICKER = forks.map((_, i) => ({
  dur: (10 + (i % 3) * 2.3).toFixed(1),
  delay: (-i * 1.9 - between(0, 0.8)).toFixed(2),
}));
const TIPS = forks.flatMap((fk) => fk.tips).filter((_, i) => i % 2 === 0);

const X = "pl";
const CSS = `
.${X}-sw{animation:${X}-sw 7.5s ease-in-out infinite}
@keyframes ${X}-sw{0%{transform:translate(-520px,0)}70%,100%{transform:translate(${W + 360}px,0)}}
.${X}-sw2{animation:${X}-sw 7.5s ease-in-out infinite;animation-delay:-3.75s}
.${X}-fl{opacity:0;animation:${X}-fl 11s linear infinite}
@keyframes ${X}-fl{0%{opacity:0}1.5%{opacity:.85}3%{opacity:.3}4.5%{opacity:.75}9%,100%{opacity:0}}
.${X}-tint{animation:${X}-tint 12s ease-in-out infinite alternate}
@keyframes ${X}-tint{from{transform:translate(-60px,-40px)}to{transform:translate(60px,40px)}}
.${X}-gl{opacity:0;animation:${X}-gl 5.2s ease-in-out infinite;transform-box:fill-box;transform-origin:50% 50%}
@keyframes ${X}-gl{0%,62%,100%{opacity:0;transform:scale(.2) rotate(0deg)}72%{opacity:.9;transform:scale(1) rotate(45deg)}86%{opacity:0;transform:scale(.3) rotate(90deg)}}
@media (prefers-reduced-motion:reduce){*{animation:none!important}}
`;
const STAR = "M0,-7L.9,-.9L7,0L.9,.9L0,7L-.9,.9L-7,0L-.9,-.9Z";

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
          {/* The foil's colour runs across the card: ice blue, electric
              blue, violet and back, so each fork shifts hue along it. */}
          <linearGradient
            id={`${X}-foil`}
            gradientUnits="userSpaceOnUse"
            x1="0"
            y1="0"
            x2={W}
            y2={H}
          >
            <stop offset="0" stopColor="#3fb8ff" />
            <stop offset="0.3" stopColor="#4f6bff" />
            <stop offset="0.55" stopColor="#8b5cff" />
            <stop offset="0.8" stopColor="#3f8cff" />
            <stop offset="1" stopColor="#9a6bff" />
          </linearGradient>
          <linearGradient id={`${X}-band`} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#ffffff" stopOpacity="0" />
            <stop offset="0.5" stopColor="#ffffff" />
            <stop offset="1" stopColor="#ffffff" stopOpacity="0" />
          </linearGradient>
          <linearGradient id={`${X}-holo`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#7c9cff" stopOpacity="0" />
            <stop offset="0.35" stopColor="#7c9cff" stopOpacity="0.07" />
            <stop offset="0.5" stopColor="#c4a8ff" stopOpacity="0.1" />
            <stop offset="0.65" stopColor="#7ce0ff" stopOpacity="0.07" />
            <stop offset="1" stopColor="#7c9cff" stopOpacity="0" />
          </linearGradient>
          {/* Where the light is: a soft band, crossing the card. */}
          <mask
            id={`${X}-m`}
            maskUnits="userSpaceOnUse"
            x="0"
            y="0"
            width={W}
            height={H}
          >
            <g transform="skewX(-24)">
              <rect
                className={`${X}-sw`}
                x="0"
                y="-100"
                width="300"
                height={H + 200}
                fill={`url(#${X}-band)`}
              />
            </g>
          </mask>
          <path id={`${X}-f`} d={forks.map((fk) => fk.d).join("")} />
          {forks.map((fk, i) => (
            <path key={i} id={`${X}-f${i}`} d={fk.d} />
          ))}
        </defs>

        {/* A faint iridescent wash drifting over the face. */}
        <rect
          className={`${X}-tint`}
          x="-80"
          y="-60"
          width={W + 160}
          height={H + 120}
          fill={`url(#${X}-holo)`}
        />

        <g fill="none" strokeLinejoin="round" strokeLinecap="round">
          {/* The foil at rest: printed, barely there. */}
          <use
            href={`#${X}-f`}
            stroke={`url(#${X}-foil)`}
            strokeOpacity="0.14"
            strokeWidth="4"
          />
          <use
            href={`#${X}-f`}
            stroke={`url(#${X}-foil)`}
            strokeOpacity="0.5"
            strokeWidth="1.1"
          />

          {/* The foil catching the light as the band crosses it. */}
          <g mask={`url(#${X}-m)`}>
            <use
              href={`#${X}-f`}
              stroke={`url(#${X}-foil)`}
              strokeOpacity="0.4"
              strokeWidth="8"
            />
            <use
              href={`#${X}-f`}
              stroke={`url(#${X}-foil)`}
              strokeOpacity="0.9"
              strokeWidth="3"
            />
            <use href={`#${X}-f`} stroke="#f4f7ff" strokeWidth="1.3" />
          </g>

          {/* One fork at a time, now and then, a little brighter. */}
          {forks.map((_, i) => (
            <g
              key={i}
              className={`${X}-fl`}
              style={{
                animationDuration: `${FLICKER[i].dur}s`,
                animationDelay: `${FLICKER[i].delay}s`,
              }}
            >
              <use
                href={`#${X}-f${i}`}
                stroke="#5b6bff"
                strokeOpacity="0.3"
                strokeWidth="8"
              />
              <use
                href={`#${X}-f${i}`}
                stroke={`url(#${X}-foil)`}
                strokeOpacity="0.85"
                strokeWidth="3"
              />
              <use href={`#${X}-f${i}`} stroke="#ffffff" strokeWidth="1.2" />
            </g>
          ))}
        </g>

        {TIPS.map((p, i) => (
          <g key={i} transform={`translate(${pt(p)})`}>
            <path
              className={`${X}-gl`}
              d={STAR}
              fill="#eef3ff"
              style={{ animationDelay: `${(-i * 0.83).toFixed(2)}s` }}
            />
          </g>
        ))}
      </svg>
    </div>
  );
}
