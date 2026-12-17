/**
 * Stars: stars in slow orbit around the picture (Starfall, 2026-12-17).
 * Epic: layered orbits, trails and light, a step above the Rare auras.
 *
 * An aura is particles floating around the face, never a band, so this
 * is open air with stars in it:
 *
 * - three orbits turning at their own speeds, the middle one the other
 *   way: a close ring of small sparkles, a ring of larger stars with a
 *   short trail of light behind each, and an outer drift of specks;
 * - silver and pale gold stars, five-point and four-point, every one
 *   twinkling on its own clock;
 * - a soft violet-blue glow breathing round the picture's edge.
 *
 * GEOMETRY: the 400x400 box the avatar's film draws in. The website lays
 * an aura file 22% past the picture on every side (the picture's edge
 * at about radius 139 of this box) and the app at the ring's geometry
 * (radius 148), and in the app the film sits OVER the face. So nothing
 * is drawn inside radius 150, and the drawing masks its own middle out
 * at 146 as well. No width or height, so the film sizes it.
 *
 * Built by `npm run cosmetics:svg` into public/cosmetics/aura-stars.svg;
 * tests/unit/launch-art.test.ts rebuilds it and fails if the two drift.
 * Transform and opacity only, no filters.
 */
const C = 200,
  HOLE = 146;

let seed = 61;
function rnd() {
  seed = (seed * 16807) % 2147483647;
  return (seed - 1) / 2147483646;
}
const between = (a: number, b: number) => a + rnd() * (b - a);
const f = (n: number) => Number(n.toFixed(1)).toString();
const at = (deg: number, r: number) =>
  [
    C + r * Math.cos((deg * Math.PI) / 180),
    C + r * Math.sin((deg * Math.PI) / 180),
  ] as const;

const SPARKLE = "M0,-1Q.14,-.14 1,0Q.14,.14 0,1Q-.14,.14 -1,0Q-.14,-.14 0,-1Z";
/** A five-point star of radius 1 with softened shoulders. */
function softStar(): string {
  let d = "";
  for (let i = 0; i < 5; i++) {
    const a = ((-90 + i * 72) * Math.PI) / 180,
      b = ((-54 + i * 72) * Math.PI) / 180,
      c = ((-18 + i * 72) * Math.PI) / 180;
    d += `${i ? "L" : "M"}${f(Math.cos(a))},${f(Math.sin(a))}`;
    d += `Q${(Math.cos(b) * 0.38).toFixed(2)},${(Math.sin(b) * 0.38).toFixed(2)} `;
    d += `${f(Math.cos(c))},${f(Math.sin(c))}`;
  }
  return d + "Z";
}
const STAR = softStar();
const HUES = ["#ffffff", "#ffe6a8", "#cfe0ff"];

interface Body {
  a: number;
  r: number;
  s: number;
  hue: number;
  five: boolean;
  dur: string;
  delay: string;
}
function orbit(
  n: number,
  r: [number, number],
  s: [number, number],
  fiveEvery: number,
): Body[] {
  return Array.from({ length: n }, (_, i) => ({
    a: ((i + between(0.1, 0.9)) / n) * 360,
    r: between(r[0], r[1]),
    s: between(s[0], s[1]),
    hue: Math.floor(rnd() * 3),
    five: fiveEvery > 0 && i % fiveEvery === 0,
    dur: f(between(2, 4)),
    delay: f(-between(0, 4)),
  }));
}
const INNER = orbit(16, [154, 162], [3.5, 6], 0);
const MIDDLE = orbit(8, [168, 175], [8, 11.5], 2);
const OUTER = Array.from({ length: 46 }, () => ({
  a: rnd() * 360,
  r: between(160, 196),
  s: between(0.6, 1.5),
  g: Math.floor(rnd() * 4),
}));

const CSS = `
.as-o1,.as-o2,.as-o3{transform-origin:${C}px ${C}px;animation:as-spin linear infinite}
.as-o1{animation-duration:36s}.as-o2{animation-duration:54s;animation-direction:reverse}.as-o3{animation-duration:90s}
@keyframes as-spin{to{transform:rotate(360deg)}}
.as-br{animation:as-br ease-in-out infinite;transform-box:fill-box;transform-origin:50% 50%}
@keyframes as-br{0%,100%{opacity:.45;transform:scale(.6)}50%{opacity:1;transform:scale(1.15)}}
.as-tw{animation:as-tw 3s ease-in-out infinite}
@keyframes as-tw{0%,100%{opacity:.2}50%{opacity:1}}
.as-glow{animation:as-glow 5s ease-in-out infinite}
@keyframes as-glow{0%,100%{opacity:.5}50%{opacity:1}}
@media (prefers-reduced-motion:reduce){*{animation:none!important}}
`;

function star(b: Body, key: number) {
  const [x, y] = at(b.a, b.r);
  return (
    <g key={key} transform={`translate(${f(x)} ${f(y)})`}>
      <circle r={f(b.s * 2.2)} fill={`url(#as-h${b.hue})`} />
      <g
        className="as-br"
        style={{ animationDuration: `${b.dur}s`, animationDelay: `${b.delay}s` }}
      >
        <path
          d={b.five ? STAR : SPARKLE}
          transform={`scale(${f(b.five ? b.s * 0.8 : b.s)})`}
          fill={HUES[b.hue]}
        />
      </g>
    </g>
  );
}

export default function App() {
  return (
    <div>
      <style>{CSS}</style>
      <svg viewBox="0 0 400 400" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <radialGradient
            id="as-halo"
            gradientUnits="userSpaceOnUse"
            cx={C}
            cy={C}
            r="200"
          >
            <stop offset="0.73" stopColor="#9a8cff" stopOpacity="0" />
            <stop offset="0.79" stopColor="#9a8cff" stopOpacity="0.26" />
            <stop offset="0.87" stopColor="#6f8cff" stopOpacity="0.14" />
            <stop offset="1" stopColor="#6f8cff" stopOpacity="0" />
          </radialGradient>
          {HUES.map((c, i) => (
            <radialGradient key={i} id={`as-h${i}`}>
              <stop offset="0" stopColor={c} stopOpacity="0.85" />
              <stop offset="0.3" stopColor={c} stopOpacity="0.28" />
              <stop offset="1" stopColor={c} stopOpacity="0" />
            </radialGradient>
          ))}
          <mask
            id="as-hole"
            maskUnits="userSpaceOnUse"
            x="0"
            y="0"
            width="400"
            height="400"
          >
            <rect width="400" height="400" fill="#fff" />
            <circle cx={C} cy={C} r={HOLE} fill="#000" />
          </mask>
        </defs>

        <g mask="url(#as-hole)">
          <circle className="as-glow" cx={C} cy={C} r="200" fill="url(#as-halo)" />

          {/* The outer drift of specks, slowest. */}
          <g className="as-o3">
            {[0, 1, 2, 3].map((g) => (
              <g
                key={g}
                className="as-tw"
                fill={g % 2 ? "#ffeec2" : "#eef2ff"}
                style={{ animationDelay: `${f(-g * 0.75)}s` }}
              >
                {OUTER.filter((s) => s.g === g).map((s, i) => {
                  const [x, y] = at(s.a, s.r);
                  return <circle key={i} cx={f(x)} cy={f(y)} r={f(s.s)} />;
                })}
              </g>
            ))}
          </g>

          {/* The close ring of small sparkles. */}
          <g className="as-o1">{INNER.map(star)}</g>

          {/* The larger stars, the other way, each with its trail. */}
          <g className="as-o2">
            <g fill="none" strokeLinecap="round">
              {MIDDLE.map((b, i) => {
                /* The orbit runs anticlockwise, so the trail is the arc
                   just clockwise of the star. */
                const len = 26 + b.s * 2;
                const circ = 2 * Math.PI * b.r;
                return (
                  <circle
                    key={i}
                    cx={C}
                    cy={C}
                    r={f(b.r)}
                    stroke={HUES[b.hue]}
                    strokeOpacity="0.35"
                    strokeWidth={f(b.s * 0.32)}
                    strokeDasharray={`${f(len)} ${f(circ - len)}`}
                    strokeDashoffset={f(-(b.a / 360) * circ)}
                  />
                );
              })}
            </g>
            {MIDDLE.map(star)}
          </g>
        </g>
      </svg>
    </div>
  );
}
