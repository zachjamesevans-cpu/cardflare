/**
 * Lightning Storm: a night storm behind the showcase (Storm Collection,
 * 2026-12-17). Epic: layered and always moving, a step below the
 * Legendary frame of the set.
 *
 * - a heavy sky of storm cloud in three banks, drifting slowly past
 *   each other;
 * - rain falling in two layers, the far one finer and slower;
 * - lightning lighting a cloud from inside now and then, in one place
 *   at a time, sometimes with a fork reaching down out of it;
 * - mist low down.
 *
 * It sits BEHIND a grid of cards, so it is kept calm: dark, low in
 * contrast, every flash soft, local and seconds apart, never the whole
 * sky at once. Reduced motion leaves the still, unlit storm.
 *
 * GEOMETRY: a 900x1200 box with preserveAspectRatio "xMidYMid slice"
 * and no width or height. The backdrop draws it to cover its block,
 * which may be wide (the website's shelf) or very tall (the phone's
 * card grid), so the storm is spread over the whole box rather than
 * gathered at the top: any crop of it is still a storm.
 *
 * Built by `npm run cosmetics:svg` into public/cosmetics/bg-lightning-storm.svg;
 * tests/unit/launch-art.test.ts rebuilds it and fails if the two drift.
 */
const W = 900,
  H = 1200;

let seed = 97;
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

/* ---- Cloud: a bank is a row of billows, each a cluster of puffs. ---- */

type Puff = { x: number; y: number; rx: number; ry: number };
function bank(y: number, spread: number, n: number, size: number): Puff[] {
  const puffs: Puff[] = [];
  for (let i = 0; i < n; i++) {
    const cx = -120 + ((W + 240) * (i + between(0.1, 0.9))) / n;
    const cy = y + between(-spread, spread);
    const k = Math.floor(between(8, 12));
    for (let j = 0; j < k; j++) {
      const r = size * between(0.4, 0.85);
      puffs.push({
        x: cx + between(-size * 1.3, size * 1.3),
        y: cy + between(-size * 0.4, size * 0.3),
        rx: r * between(1.2, 1.8),
        ry: r * between(0.5, 0.72),
      });
    }
  }
  return puffs;
}
/* Three depths: far (small, pale), middle, near (big, dark). Banks are
   spread down the whole box so a tall crop still has sky in it. */
const FAR = [...bank(90, 40, 7, 70), ...bank(520, 50, 6, 60), ...bank(930, 50, 6, 60)];
const MIDDLE = [
  ...bank(200, 50, 6, 95),
  ...bank(680, 60, 5, 85),
  ...bank(1090, 50, 5, 85),
];
const NEAR = [
  ...bank(20, 30, 5, 130),
  ...bank(380, 50, 4, 120),
  ...bank(820, 50, 4, 115),
];

/* ---- Where lightning lights the cloud. ------------------------------ */

const FLASHES: {
  x: number;
  y: number;
  r: number;
  dur: number;
  delay: number;
  fork: boolean;
}[] = [
  { x: 250, y: 210, r: 230, dur: 11.3, delay: -2.2, fork: true },
  { x: 680, y: 400, r: 210, dur: 13.9, delay: -8.4, fork: false },
  { x: 560, y: 720, r: 220, dur: 16.7, delay: -4.6, fork: true },
  { x: 200, y: 980, r: 200, dur: 12.7, delay: -11.5, fork: false },
];
const FORKS = FLASHES.map((fl) => {
  if (!fl.fork) return null;
  const end: P = [fl.x + between(-120, 120), fl.y + between(260, 360)];
  const main = bolt([fl.x, fl.y + 20], end, 0.18, 6);
  const parts = [line(main)];
  for (let k = 0; k < 3; k++) {
    const from = main[Math.floor(between(0.2, 0.7) * main.length)];
    const len = between(60, 130);
    const ang = Math.PI / 2 + (k % 2 ? 1 : -1) * between(0.4, 0.9);
    parts.push(
      line(
        bolt(
          from,
          [from[0] + Math.cos(ang) * len, from[1] + Math.sin(ang) * len],
          0.22,
          4,
        ),
      ),
    );
  }
  return parts.join("");
});

/* The billows a flash lights: every puff near it, drawn again in the
   flash's colour, so the light takes the cloud's own shape. */
const near = (fl: (typeof FLASHES)[number]) => (p: Puff) =>
  Math.hypot((p.x - fl.x) / 1.3, p.y - fl.y) < fl.r * 0.85;
const LIT = FLASHES.map((fl) => ({
  mid: MIDDLE.filter(near(fl)),
  near: NEAR.filter(near(fl)),
}));
/* The tops of the near billows, catching what light the sky has. */
const TOPS = NEAR.filter((_, i) => i % 2 === 0).map((p) => ({
  x: p.x + p.rx * 0.1,
  y: p.y - p.ry * 0.35,
  rx: p.rx * 0.7,
  ry: p.ry * 0.45,
}));

/* ---- Rain. ---------------------------------------------------------- */

const SLANT = 0.18;
const rain = (n: number, len0: number, len1: number) =>
  Array.from({ length: n }, () => {
    const x = between(-SLANT * H, W + SLANT * H),
      y = between(0, H),
      len = between(len0, len1);
    return `M${f(x)},${f(y)}l${f(len * SLANT)},${f(len)}`;
  }).join("");
const RAIN_NEAR = rain(110, 34, 58),
  RAIN_FAR = rain(150, 16, 30);

const X = "ls";
const CSS = `
.${X}-d1{animation:${X}-d1 70s ease-in-out infinite alternate}
.${X}-d2{animation:${X}-d2 52s ease-in-out infinite alternate}
.${X}-d3{animation:${X}-d3 40s ease-in-out infinite alternate}
@keyframes ${X}-d1{from{transform:translate(-30px,0)}to{transform:translate(30px,0)}}
@keyframes ${X}-d2{from{transform:translate(45px,0)}to{transform:translate(-45px,0)}}
@keyframes ${X}-d3{from{transform:translate(-60px,0)}to{transform:translate(60px,0)}}
.${X}-rn{animation:${X}-rn 1.5s linear infinite}
.${X}-rf{animation:${X}-rn 2.6s linear infinite}
@keyframes ${X}-rn{from{transform:translate(0,0)}to{transform:translate(${f(SLANT * H)}px,${H}px)}}
.${X}-fl{opacity:0;animation-name:${X}-fl;animation-timing-function:ease-out;animation-iteration-count:infinite}
@keyframes ${X}-fl{0%{opacity:0}1%{opacity:.8}2.5%{opacity:.3}4%{opacity:.65}12%,100%{opacity:0}}
.${X}-bo{opacity:0;animation-name:${X}-bo;animation-timing-function:linear;animation-iteration-count:infinite}
@keyframes ${X}-bo{0%{opacity:0}1%{opacity:.75}2.5%{opacity:.15}4%{opacity:.6}7%,100%{opacity:0}}
@media (prefers-reduced-motion:reduce){*{animation:none!important}}
`;

const puffs = (list: Puff[], fill: string) =>
  list.map((p, i) => (
    <ellipse key={i} cx={f(p.x)} cy={f(p.y)} rx={f(p.rx)} ry={f(p.ry)} fill={fill} />
  ));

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
          <linearGradient id={`${X}-sky`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#0d1220" />
            <stop offset="0.45" stopColor="#111a2b" />
            <stop offset="1" stopColor="#0a0e18" />
          </linearGradient>
          {/* A puff: lit a little from above, soft at the edge. */}
          <radialGradient id={`${X}-far`} cx="0.5" cy="0.4" r="0.6">
            <stop offset="0" stopColor="#36445e" stopOpacity="0.5" />
            <stop offset="0.6" stopColor="#263248" stopOpacity="0.26" />
            <stop offset="1" stopColor="#1c2538" stopOpacity="0" />
          </radialGradient>
          <radialGradient id={`${X}-mid`} cx="0.5" cy="0.38" r="0.6">
            <stop offset="0" stopColor="#2e3a57" stopOpacity="0.62" />
            <stop offset="0.6" stopColor="#1b2438" stopOpacity="0.32" />
            <stop offset="1" stopColor="#141b2b" stopOpacity="0" />
          </radialGradient>
          <radialGradient id={`${X}-near`} cx="0.5" cy="0.35" r="0.6">
            <stop offset="0" stopColor="#1d263a" stopOpacity="0.72" />
            <stop offset="0.6" stopColor="#121927" stopOpacity="0.4" />
            <stop offset="1" stopColor="#0c111c" stopOpacity="0" />
          </radialGradient>
          {/* Light inside a cloud: white at the heart, storm blue out. */}
          <radialGradient id={`${X}-flash`}>
            <stop offset="0" stopColor="#c9d4ff" stopOpacity="0.5" />
            <stop offset="0.35" stopColor="#8e9fe6" stopOpacity="0.3" />
            <stop offset="0.7" stopColor="#5f6fbf" stopOpacity="0.1" />
            <stop offset="1" stopColor="#3b4690" stopOpacity="0" />
          </radialGradient>
          <radialGradient id={`${X}-top`} cx="0.5" cy="0.45" r="0.55">
            <stop offset="0" stopColor="#4a5a80" stopOpacity="0.3" />
            <stop offset="1" stopColor="#4a5a80" stopOpacity="0" />
          </radialGradient>
          <radialGradient id={`${X}-lit`} cx="0.5" cy="0.6" r="0.6">
            <stop offset="0" stopColor="#b7c4f5" stopOpacity="0.28" />
            <stop offset="0.5" stopColor="#7f8fd6" stopOpacity="0.12" />
            <stop offset="1" stopColor="#5f6fbf" stopOpacity="0" />
          </radialGradient>
          <linearGradient id={`${X}-mist`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#1a2336" stopOpacity="0" />
            <stop offset="1" stopColor="#1a2336" stopOpacity="0.6" />
          </linearGradient>
          <path id={`${X}-rn`} d={RAIN_NEAR} />
          <path id={`${X}-rf`} d={RAIN_FAR} />
        </defs>

        <rect width={W} height={H} fill={`url(#${X}-sky)`} />

        {/* Far cloud, then the light behind the nearer banks, so a flash
            outlines them from behind as well as glowing through. */}
        <g className={`${X}-d1`}>{puffs(FAR, `url(#${X}-far)`)}</g>

        {FLASHES.map((fl, i) => (
          <ellipse
            key={i}
            className={`${X}-fl`}
            cx={fl.x}
            cy={fl.y}
            rx={fl.r * 1.3}
            ry={fl.r}
            fill={`url(#${X}-flash)`}
            style={{ animationDuration: `${fl.dur}s`, animationDelay: `${fl.delay}s` }}
          />
        ))}

        {/* The far rain, fine and slow. */}
        <g stroke="#8fa3c8" strokeOpacity="0.14" strokeWidth="1" strokeLinecap="round">
          <g className={`${X}-rf`}>
            <use href={`#${X}-rf`} />
            <use href={`#${X}-rf`} transform={`translate(${f(-SLANT * H)} ${-H})`} />
          </g>
        </g>

        <g className={`${X}-d2`}>{puffs(MIDDLE, `url(#${X}-mid)`)}</g>

        {/* Forks reaching down out of the cloud, with their flash. */}
        <g fill="none" strokeLinejoin="round" strokeLinecap="round">
          {FLASHES.map((fl, i) =>
            FORKS[i] ? (
              <g
                key={i}
                className={`${X}-bo`}
                style={{
                  animationDuration: `${fl.dur}s`,
                  animationDelay: `${fl.delay}s`,
                }}
              >
                <path
                  d={FORKS[i] as string}
                  stroke="#7d8ff0"
                  strokeOpacity="0.25"
                  strokeWidth="9"
                />
                <path
                  d={FORKS[i] as string}
                  stroke="#b9c6ff"
                  strokeOpacity="0.7"
                  strokeWidth="2.6"
                />
                <path d={FORKS[i] as string} stroke="#f2f5ff" strokeWidth="1.1" />
              </g>
            ) : null,
          )}
        </g>

        <g className={`${X}-d3`}>
          {puffs(NEAR, `url(#${X}-near)`)}
          {puffs(TOPS, `url(#${X}-top)`)}
        </g>

        {/* The billows near each flash, lit in their own shape. */}
        {FLASHES.map((fl, i) => (
          <g
            key={i}
            className={`${X}-fl`}
            style={{ animationDuration: `${fl.dur}s`, animationDelay: `${fl.delay}s` }}
          >
            <g className={`${X}-d2`}>{puffs(LIT[i].mid, `url(#${X}-lit)`)}</g>
            <g className={`${X}-d3`}>{puffs(LIT[i].near, `url(#${X}-lit)`)}</g>
          </g>
        ))}

        {/* The same light glowing through the near cloud, softer. */}
        <g opacity="0.5">
          {FLASHES.map((fl, i) => (
            <ellipse
              key={i}
              className={`${X}-fl`}
              cx={fl.x}
              cy={fl.y}
              rx={fl.r * 0.9}
              ry={fl.r * 0.65}
              fill={`url(#${X}-flash)`}
              style={{
                animationDuration: `${fl.dur}s`,
                animationDelay: `${fl.delay}s`,
              }}
            />
          ))}
        </g>

        {/* The near rain. */}
        <g stroke="#a9badb" strokeOpacity="0.2" strokeWidth="1.3" strokeLinecap="round">
          <g className={`${X}-rn`}>
            <use href={`#${X}-rn`} />
            <use href={`#${X}-rn`} transform={`translate(${f(-SLANT * H)} ${-H})`} />
          </g>
        </g>

        <rect y={H * 0.78} width={W} height={H * 0.22} fill={`url(#${X}-mist)`} />
      </svg>
    </div>
  );
}
