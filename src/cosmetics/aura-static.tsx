/**
 * Static: the air round the picture is charged (Storm Collection,
 * 2026-12-17). Epic: layered and always moving, a step below the
 * Legendary frame of the set.
 *
 * - charged motes drifting round the picture in two counter-turning
 *   shells, twinkling;
 * - little gold arcs snapping into being here and there and gone again,
 *   each with a few sparks, never two in the same place in a row;
 * - now and then a longer arc jumping between two points of the shell;
 * - a faint violet field round it all, breathing.
 *
 * The flicker is small and scattered, never the whole ring at once.
 *
 * GEOMETRY: a 400x400 box. The website lays an aura film over the
 * avatar at inset -22% (the picture's edge at radius 139 of the box)
 * and the app at the ring's own size (radius 148), and both lay it OVER
 * the face, so nothing is drawn inside radius 150: the picture is
 * never touched on either platform.
 *
 * Built by `npm run cosmetics:svg` into public/cosmetics/aura-static.svg;
 * tests/unit/launch-art.test.ts rebuilds it and fails if the two drift.
 */
const C = 200,
  CLEAR = 150;

let seed = 83;
function rnd() {
  seed = (seed * 16807) % 2147483647;
  return (seed - 1) / 2147483646;
}
const between = (a: number, b: number) => a + rnd() * (b - a);
const f = (n: number) => Number(n.toFixed(1)).toString();
type P = [number, number];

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
const DEG = (Math.PI * 172) / 180;
/** A jagged arc round the centre, from `a0` to `a1` degrees. */
function arc(
  a0: number,
  a1: number,
  r0: number,
  r1: number,
  rough: number,
  levels: number,
) {
  return (
    "M" +
    bolt([a0 * DEG, r0], [a1 * DEG, r1], rough, levels)
      .map(([x, r]) => {
        const a = ((x / DEG) * Math.PI) / 180;
        const rr = Math.max(CLEAR + 8, Math.min(196, r));
        return `${f(C + rr * Math.cos(a))},${f(C + rr * Math.sin(a))}`;
      })
      .join("L")
  );
}
const at = (deg: number, r: number): P => [
  C + r * Math.cos((deg * Math.PI) / 180),
  C + r * Math.sin((deg * Math.PI) / 180),
];

/* The snaps: short arcs, each on its own clock. Placed round the circle
   by the golden angle, so neighbours in time are never neighbours in
   space. */
const SNAP_CYCLE = 4.2;
const SNAPS = Array.from({ length: 14 }, (_, i) => {
  const deg = (i * 137.5) % 360;
  const r = between(166, 184);
  const span = between(14, 24);
  return {
    d: arc(deg, deg + span, r, r + between(-10, 10), 0.35, 3),
    mid: at(deg + span / 2, r),
    deg: deg + span / 2,
    delay: (-((i * SNAP_CYCLE) / 14) - between(0, 0.2)).toFixed(2),
  };
});

/* Longer jumps across the shell, rarer. */
const JUMPS = [20, 145, 265].map((deg, i) => ({
  d: arc(deg, deg + between(34, 50), between(168, 176), between(168, 176), 0.16, 5),
  delay: (-i * 2.2 - 1).toFixed(2),
}));

/* The charged shell: two faint jagged circles, always crackling. */
const SHELLS = [0, 1].map((k) =>
  arc(k * 40, k * 40 + 360, 160 + k * 18, 160 + k * 18, 0.03, 7),
);

/* Motes in two shells. */
const shell = (n: number, r0: number, r1: number) =>
  Array.from({ length: n }, (_, i) => {
    const p = at((i * 360) / n + between(-12, 12), between(r0, r1));
    return {
      x: p[0],
      y: p[1],
      r: between(2, 3.6),
      dur: between(1.6, 3.4).toFixed(1),
      delay: (-between(0, 3)).toFixed(2),
    };
  });
const INNER = shell(12, 160, 172),
  OUTER = shell(10, 178, 192);

const X = "as";
const CSS = `
.${X}-snap{opacity:0;animation:${X}-snap ${SNAP_CYCLE}s linear infinite}
@keyframes ${X}-snap{0%{opacity:0}1.5%{opacity:1}4%{opacity:.3}6%{opacity:1}12%,100%{opacity:0}}
.${X}-burst{opacity:0;animation:${X}-burst ${SNAP_CYCLE}s ease-out infinite;transform-box:fill-box;transform-origin:50% 50%}
@keyframes ${X}-burst{0%{opacity:0;transform:scale(.3)}2%{opacity:.9;transform:scale(1)}16%,100%{opacity:0;transform:scale(1.5)}}
.${X}-p0,.${X}-p1,.${X}-p2{opacity:0;animation:${X}-p0 ${SNAP_CYCLE}s ease-out infinite}
.${X}-p1{animation-name:${X}-p1}.${X}-p2{animation-name:${X}-p2}
@keyframes ${X}-p0{0%{opacity:0;transform:translate(0,0)}2%{opacity:1}18%,100%{opacity:0;transform:translate(16px,-6px)}}
@keyframes ${X}-p1{0%{opacity:0;transform:translate(0,0)}2%{opacity:1}18%,100%{opacity:0;transform:translate(-14px,-10px)}}
@keyframes ${X}-p2{0%{opacity:0;transform:translate(0,0)}2%{opacity:1}18%,100%{opacity:0;transform:translate(3px,-16px)}}
.${X}-jump{opacity:0;animation:${X}-jump 6.6s linear infinite}
@keyframes ${X}-jump{0%{opacity:0}1%{opacity:1}2.5%{opacity:.35}4%{opacity:.95}7%,100%{opacity:0}}
.${X}-in{animation:${X}-spin 24s linear infinite;transform-origin:${C}px ${C}px}
.${X}-out{animation:${X}-spin 32s linear infinite reverse;transform-origin:${C}px ${C}px}
@keyframes ${X}-spin{to{transform:rotate(360deg)}}
.${X}-sh{opacity:.3;animation:${X}-sh 1.1s steps(1) infinite}
@keyframes ${X}-sh{0%{opacity:.4}25%{opacity:.15}50%{opacity:.5}75%{opacity:.25}}
.${X}-mo{animation:${X}-mo 2.4s ease-in-out infinite}
@keyframes ${X}-mo{0%,100%{opacity:.25}50%{opacity:1}}
.${X}-field{animation:${X}-field 4s ease-in-out infinite}
@keyframes ${X}-field{0%,100%{opacity:.55}50%{opacity:1}}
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
          <radialGradient
            id={`${X}-field`}
            cx={C}
            cy={C}
            r="200"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0.71" stopColor="#8b7bff" stopOpacity="0" />
            <stop offset="0.8" stopColor="#8b7bff" stopOpacity="0.3" />
            <stop offset="0.92" stopColor="#c9b8ff" stopOpacity="0.12" />
            <stop offset="1" stopColor="#8b7bff" stopOpacity="0" />
          </radialGradient>
          <radialGradient id={`${X}-mote`}>
            <stop offset="0" stopColor="#fffbe6" />
            <stop offset="0.35" stopColor="#ffe36e" />
            <stop offset="1" stopColor="#a78bfa" stopOpacity="0" />
          </radialGradient>
          <radialGradient id={`${X}-burst`}>
            <stop offset="0" stopColor="#fffbe6" stopOpacity="0.9" />
            <stop offset="0.3" stopColor="#ffe36e" stopOpacity="0.45" />
            <stop offset="1" stopColor="#8b7bff" stopOpacity="0" />
          </radialGradient>
          {SNAPS.map((s, i) => (
            <path key={i} id={`${X}-s${i}`} d={s.d} />
          ))}
        </defs>

        <circle
          className={`${X}-field`}
          cx={C}
          cy={C}
          r="200"
          fill={`url(#${X}-field)`}
        />

        <g fill="none" strokeLinejoin="round">
          {SHELLS.map((d, k) => (
            <g key={k} className={k ? `${X}-out` : `${X}-in`}>
              <path
                className={`${X}-sh`}
                d={d}
                stroke="#c9b8ff"
                strokeWidth="1.2"
                style={{ animationDelay: `${-k * 0.4}s` }}
              />
            </g>
          ))}
        </g>

        {(
          [
            [INNER, `${X}-in`],
            [OUTER, `${X}-out`],
          ] as const
        ).map(([set, cls]) => (
          <g key={cls} className={cls} fill={`url(#${X}-mote)`}>
            {set.map((m, i) => (
              <circle
                key={i}
                className={`${X}-mo`}
                cx={f(m.x)}
                cy={f(m.y)}
                r={f(m.r * 2)}
                style={{
                  animationDuration: `${m.dur}s`,
                  animationDelay: `${m.delay}s`,
                }}
              />
            ))}
          </g>
        ))}

        <g fill="none" strokeLinejoin="round" strokeLinecap="round">
          {JUMPS.map((j, i) => (
            <g
              key={i}
              className={`${X}-jump`}
              style={{ animationDelay: `${j.delay}s` }}
            >
              <path d={j.d} stroke="#8b7bff" strokeOpacity="0.4" strokeWidth="10" />
              <path d={j.d} stroke="#ffd23f" strokeWidth="4" />
              <path d={j.d} stroke="#ffffff" strokeWidth="1.6" />
            </g>
          ))}
        </g>

        {SNAPS.map((s, i) => {
          const timing = { animationDelay: `${s.delay}s` };
          return (
            <g key={i}>
              <circle
                className={`${X}-burst`}
                cx={f(s.mid[0])}
                cy={f(s.mid[1])}
                r="13"
                fill={`url(#${X}-burst)`}
                style={timing}
              />
              <g
                className={`${X}-snap`}
                style={timing}
                fill="none"
                strokeLinejoin="round"
                strokeLinecap="round"
              >
                <use
                  href={`#${X}-s${i}`}
                  stroke="#8b7bff"
                  strokeOpacity="0.4"
                  strokeWidth="13"
                />
                <use href={`#${X}-s${i}`} stroke="#ffd23f" strokeWidth="5" />
                <use href={`#${X}-s${i}`} stroke="#fffbe6" strokeWidth="2" />
              </g>
              <g
                transform={`translate(${f(s.mid[0])} ${f(s.mid[1])}) rotate(${f(s.deg + 90)})`}
              >
                {[0, 1, 2].map((k) => (
                  <circle
                    key={k}
                    className={`${X}-p${k}`}
                    r="2.6"
                    fill="#fff3b0"
                    style={timing}
                  />
                ))}
              </g>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
