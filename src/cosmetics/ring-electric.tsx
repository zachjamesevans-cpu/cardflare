/**
 * Electric: a ring of contained plasma round the picture (Storm
 * Collection, 2026-12-17). Epic: layered and always moving, a step
 * below the Legendary frame of the set.
 *
 * Kept apart from Lightning (ring-lightning.tsx), the red ring of
 * sparks bristling straight out from the picture: this one is cool
 * blue and violet, and its current runs ROUND the picture rather than
 * away from it.
 *
 * - a glass tube of violet plasma, swirling, between two bright rails;
 * - four electrodes riding the tube, slowly turning, each spitting
 *   short filaments outward;
 * - jagged arcs crawling round the outside of the tube in both
 *   directions, flickering as they go;
 * - a soft electric halo, breathing, and sparks thrown off the rim.
 *
 * The geometry is the profile-border convention: a 400x400 box with the
 * ring at radius 152, so the picture fills the middle out to radius
 * 148. Nothing is drawn inside 148; this is not a wrap ring.
 *
 * Built by `npm run cosmetics:svg` into public/cosmetics/ring-electric.svg;
 * tests/unit/launch-art.test.ts rebuilds it and fails if the two drift.
 */
const C = 200,
  FACE = 148,
  TUBE_IN = 149,
  TUBE_OUT = 163;

let seed = 71;
function rnd() {
  seed = (seed * 16807) % 2147483647;
  return (seed - 1) / 2147483646;
}
const between = (a: number, b: number) => a + rnd() * (b - a);
const f = (n: number) => Number(n.toFixed(1)).toString();
type P = [number, number];

/** A bolt in (along, across) space, by midpoint displacement. */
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
/** Points given as (degrees, radius), drawn round the centre. */
const polar = (pts: P[]) =>
  "M" +
  pts
    .map(([deg, r]) => {
      const a = (deg * Math.PI) / 180;
      return `${f(C + r * Math.cos(a))},${f(C + r * Math.sin(a))}`;
    })
    .join("L");
/* Degrees and radius are both "along" and "across": scale degrees to
   arc length at the tube so the zigzag is even in both directions. */
const DEG = (Math.PI * 156) / 180;
function arcBolt(
  from: number,
  to: number,
  r0: number,
  r1: number,
  rough: number,
  levels: number,
) {
  return polar(
    bolt([from * DEG, r0], [to * DEG, r1], rough, levels).map(
      ([x, r]) => [x / DEG, Math.max(TUBE_OUT + 1, r)] as P,
    ),
  );
}

/* Arcs crawling round the outside of the tube, in two counter-turning
   sets. Each is a span of 30 to 70 degrees. */
const crawlers = (n: number, phase: number) =>
  Array.from({ length: n }, (_, i) => {
    const from = phase + (i * 360) / n + between(-8, 8);
    const span = between(32, 70);
    return {
      d: arcBolt(from, from + span, between(164, 170), between(164, 172), 0.12, 5),
      dur: between(1.4, 2.6).toFixed(1),
      delay: (-between(0, 2.5)).toFixed(2),
    };
  });
const CW = crawlers(5, 0),
  CCW = crawlers(4, 40);

/* The electrodes, and the filaments each one spits outward. */
const ELECTRODES = [0, 90, 180, 270];
const FILAMENTS = ELECTRODES.flatMap((deg) =>
  [-1, 0, 1].map((k) => {
    const end = deg + k * between(6, 12);
    return {
      d: polar(
        bolt([deg * DEG, TUBE_OUT], [end * DEG, between(182, 194)], 0.2, 4).map(
          ([x, r]) => [x / DEG, r] as P,
        ),
      ),
      delay: (-between(0, 1.2)).toFixed(2),
    };
  }),
);

/* Sparks thrown off the rim, tangentially. */
const SPARKS = Array.from({ length: 14 }, (_, i) => ({
  deg: (i * 360) / 14 + between(-10, 10),
  r: between(1.2, 2.2),
  dur: between(1.8, 3.2).toFixed(1),
  delay: (-between(0, 3)).toFixed(2),
  kind: i % 2,
}));

const X = "re";
const CSS = `
.${X}-cw{animation:${X}-spin 14s linear infinite;transform-origin:${C}px ${C}px}
.${X}-ccw{animation:${X}-spin 19s linear infinite reverse;transform-origin:${C}px ${C}px}
.${X}-p1{animation:${X}-spin 6s linear infinite;transform-origin:${C}px ${C}px}
.${X}-p2{animation:${X}-spin 9s linear infinite reverse;transform-origin:${C}px ${C}px}
.${X}-p3{animation:${X}-spin 4.2s linear infinite;transform-origin:${C}px ${C}px}
.${X}-el{animation:${X}-spin 16s linear infinite;transform-origin:${C}px ${C}px}
@keyframes ${X}-spin{to{transform:rotate(360deg)}}
.${X}-fl{opacity:.6;animation:${X}-fl 2s steps(1) infinite}
@keyframes ${X}-fl{0%{opacity:.95}22%{opacity:.25}34%{opacity:.85}58%{opacity:.1}70%{opacity:.7}86%{opacity:.35}}
.${X}-fi{opacity:.5;animation:${X}-fi 1.3s steps(1) infinite}
@keyframes ${X}-fi{0%{opacity:1}30%{opacity:0}45%{opacity:.8}70%{opacity:0}}
.${X}-halo{animation:${X}-halo 3.6s ease-in-out infinite}
@keyframes ${X}-halo{0%,100%{opacity:.6}50%{opacity:1}}
.${X}-node{animation:${X}-node 1.6s ease-in-out infinite}
@keyframes ${X}-node{0%,100%{opacity:.75}50%{opacity:1}}
.${X}-s0,.${X}-s1{opacity:0;animation:${X}-s0 2.4s ease-out infinite}
.${X}-s1{animation-name:${X}-s1}
@keyframes ${X}-s0{0%{opacity:0;transform:translate(0,0)}12%{opacity:1}100%{opacity:0;transform:translate(14px,-22px)}}
@keyframes ${X}-s1{0%{opacity:0;transform:translate(0,0)}12%{opacity:1}100%{opacity:0;transform:translate(-14px,-22px)}}
@media (prefers-reduced-motion:reduce){*{animation:none!important}}
`;
const CIRC = 2 * Math.PI * 156;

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
            id={`${X}-halo`}
            cx={C}
            cy={C}
            r="200"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset={f(FACE / 200)} stopColor="#7c6bff" stopOpacity="0.7" />
            <stop offset="0.82" stopColor="#5b4bff" stopOpacity="0.3" />
            <stop offset="1" stopColor="#4f46e5" stopOpacity="0" />
          </radialGradient>
          <radialGradient
            id={`${X}-glass`}
            cx={C}
            cy={C}
            r={TUBE_OUT}
            gradientUnits="userSpaceOnUse"
          >
            <stop offset={f(TUBE_IN / TUBE_OUT)} stopColor="#0d0a2e" />
            <stop offset="0.96" stopColor="#2a1f78" />
            <stop offset="1" stopColor="#120e3a" />
          </radialGradient>
          <linearGradient id={`${X}-plasma`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#c4b5fd" />
            <stop offset="0.5" stopColor="#6366f1" />
            <stop offset="1" stopColor="#38bdf8" />
          </linearGradient>
          <radialGradient id={`${X}-node`}>
            <stop offset="0" stopColor="#ffffff" />
            <stop offset="0.35" stopColor="#c7d2fe" />
            <stop offset="1" stopColor="#6366f1" stopOpacity="0" />
          </radialGradient>
          <mask
            id={`${X}-hole`}
            maskUnits="userSpaceOnUse"
            x="0"
            y="0"
            width="400"
            height="400"
          >
            <rect width="400" height="400" fill="#fff" />
            <circle cx={C} cy={C} r={FACE} fill="#000" />
          </mask>
        </defs>

        <g mask={`url(#${X}-hole)`}>
          <circle
            className={`${X}-halo`}
            cx={C}
            cy={C}
            r="200"
            fill={`url(#${X}-halo)`}
          />

          {/* The tube, and the plasma swirling in it. */}
          <circle
            cx={C}
            cy={C}
            r={(TUBE_IN + TUBE_OUT) / 2}
            fill="none"
            stroke={`url(#${X}-glass)`}
            strokeWidth={TUBE_OUT - TUBE_IN}
          />
          <circle
            cx={C}
            cy={C}
            r="156"
            fill="none"
            stroke="#5b4bff"
            strokeOpacity="0.45"
            strokeWidth="8"
          />
          <g fill="none" strokeLinecap="round">
            <circle
              className={`${X}-p1`}
              cx={C}
              cy={C}
              r="156"
              stroke={`url(#${X}-plasma)`}
              strokeOpacity="0.85"
              strokeWidth="10"
              strokeDasharray={`${f(CIRC * 0.22)} ${f(CIRC * 0.11)} ${f(CIRC * 0.14)} ${f(CIRC * 0.2)}`}
            />
            <circle
              className={`${X}-p2`}
              cx={C}
              cy={C}
              r="155"
              stroke="#a5b4fc"
              strokeOpacity="0.6"
              strokeWidth="4"
              strokeDasharray={`${f(CIRC * 0.09)} ${f(CIRC * 0.16)} ${f(CIRC * 0.18)} ${f(CIRC * 0.07)}`}
            />
            <circle
              className={`${X}-p3`}
              cx={C}
              cy={C}
              r="157"
              stroke="#ffffff"
              strokeOpacity="0.85"
              strokeWidth="1.3"
              strokeDasharray={`${f(CIRC * 0.05)} ${f(CIRC * 0.2)} ${f(CIRC * 0.12)} ${f(CIRC * 0.13)}`}
            />
          </g>
          {/* The rails either side of it. */}
          <circle
            cx={C}
            cy={C}
            r={TUBE_IN}
            fill="none"
            stroke="#c7d2fe"
            strokeWidth="1.6"
          />
          <circle
            cx={C}
            cy={C}
            r={TUBE_OUT}
            fill="none"
            stroke="#6d5cff"
            strokeOpacity="0.5"
            strokeWidth="4"
          />
          <circle
            cx={C}
            cy={C}
            r={TUBE_OUT}
            fill="none"
            stroke="#e0e7ff"
            strokeWidth="1.2"
          />

          {/* Arcs crawling round the outside, both ways. */}
          {(
            [
              [CW, `${X}-cw`],
              [CCW, `${X}-ccw`],
            ] as const
          ).map(([set, cls]) => (
            <g
              key={cls}
              className={cls}
              fill="none"
              strokeLinejoin="round"
              strokeLinecap="round"
            >
              {set.map((c, i) => (
                <g
                  key={i}
                  className={`${X}-fl`}
                  style={{
                    animationDuration: `${c.dur}s`,
                    animationDelay: `${c.delay}s`,
                  }}
                >
                  <path d={c.d} stroke="#6d5cff" strokeOpacity="0.35" strokeWidth="7" />
                  <path d={c.d} stroke="#93c5fd" strokeWidth="2.2" />
                  <path d={c.d} stroke="#ffffff" strokeWidth="0.9" />
                </g>
              ))}
            </g>
          ))}

          {/* The electrodes, turning, spitting filaments. */}
          <g className={`${X}-el`}>
            <g fill="none" strokeLinecap="round" strokeLinejoin="round">
              {FILAMENTS.map((fl, i) => (
                <g
                  key={i}
                  className={`${X}-fi`}
                  style={{ animationDelay: `${fl.delay}s` }}
                >
                  <path
                    d={fl.d}
                    stroke="#818cf8"
                    strokeOpacity="0.45"
                    strokeWidth="4"
                  />
                  <path d={fl.d} stroke="#ffffff" strokeWidth="1" />
                </g>
              ))}
            </g>
            {ELECTRODES.map((deg) => {
              const a = (deg * Math.PI) / 180;
              const x = f(C + 156 * Math.cos(a)),
                y = f(C + 156 * Math.sin(a));
              return (
                <g key={deg}>
                  <circle
                    className={`${X}-node`}
                    cx={x}
                    cy={y}
                    r="16"
                    fill={`url(#${X}-node)`}
                  />
                  <circle cx={x} cy={y} r="4.2" fill="#ffffff" />
                </g>
              );
            })}
          </g>

          {SPARKS.map((s, i) => {
            const a = (s.deg * Math.PI) / 180;
            return (
              <g
                key={i}
                transform={`translate(${f(C + 168 * Math.cos(a))} ${f(C + 168 * Math.sin(a))}) rotate(${f(s.deg + 90)})`}
              >
                <circle
                  className={`${X}-s${s.kind}`}
                  r={f(s.r)}
                  fill="#e0e7ff"
                  style={{
                    animationDuration: `${s.dur}s`,
                    animationDelay: `${s.delay}s`,
                  }}
                />
              </g>
            );
          })}
        </g>
      </svg>
    </div>
  );
}
