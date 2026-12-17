/**
 * Starfield: the picture set in a ring of night sky (Starfall,
 * 2026-12-17). Epic: the same bar as Frozen and Inferno for depth and
 * motion, without their wrap.
 *
 * - a band of deep night, nebula clouds of violet, blue and teal turning
 *   slowly through it;
 * - hundreds of stars in orbit, the dust and the bright ones going round
 *   at different speeds, so the band has depth, every star twinkling on
 *   its own clock;
 * - a comet lapping the ring with its tail behind it;
 * - a silver-gold rail on each edge, and four small stars riding the
 *   outer rail with a soft violet glow round the whole.
 *
 * NOT a wrap ring. Nothing here reaches inside the picture's radius:
 * a star ring reads as a frame of night AROUND the face, there is no
 * tongue of fire or shard of ice that has to break the edge to look
 * right, and the founder's standing rule ("please don't ever do that
 * again") holds for every ring not opted in. So the default film mask
 * applies on the website, the app draws it under the face, and the
 * drawing masks its own middle out at radius 148 as well.
 *
 * GEOMETRY: the profile-border convention, a 400x400 box with the ring
 * at radius 152 and the picture filling the middle out to radius 148.
 * No width or height, so the film sizes it.
 *
 * Built by `npm run cosmetics:svg` into public/cosmetics/ring-starfield.svg;
 * tests/unit/launch-art.test.ts rebuilds it and fails if the two drift.
 * Transform and opacity only, no filters.
 */
const C = 200,
  /* The picture's edge, and the band's inner and outer edges. */
  PIC = 148,
  R0 = 149,
  R1 = 178;

let seed = 53;
function rnd() {
  seed = (seed * 16807) % 2147483647;
  return (seed - 1) / 2147483646;
}
const between = (a: number, b: number) => a + rnd() * (b - a);
const f = (n: number) => Number(n.toFixed(1)).toString();
const at = (a: number, r: number) =>
  [C + r * Math.cos(a), C + r * Math.sin(a)] as const;

const NEB = ["#6a3cff", "#2f6bff", "#c44bd8", "#25b6d0"];
const CLOUDS = Array.from({ length: 16 }, (_, i) => {
  const a = ((i + between(0, 0.7)) / 16) * Math.PI * 2;
  const [x, y] = at(a, between(R0 + 6, R1 - 6));
  return {
    x,
    y,
    rx: between(24, 44),
    ry: between(10, 16),
    rot: (a * 180) / Math.PI + 90 + between(-20, 20),
    c: Math.floor(rnd() * NEB.length),
    o: between(0.45, 0.8),
  };
});

/* Star dust in two orbits, five twinkle groups each. */
const dust = (n: number) =>
  Array.from({ length: n }, () => {
    const [x, y] = at(rnd() * Math.PI * 2, between(R0 + 2, R1 - 2));
    return {
      x,
      y,
      r: rnd() < 0.85 ? between(0.45, 0.95) : between(1.1, 1.6),
      g: Math.floor(rnd() * 5),
    };
  });
const DUST_SLOW = dust(150);
const DUST_FAST = dust(70);

const SPARKLE = "M0,-1Q.14,-.14 1,0Q.14,.14 0,1Q-.14,.14 -1,0Q-.14,-.14 0,-1Z";
const HUES = ["#ffffff", "#ffe6a8", "#cfe0ff"];
const BRIGHT = Array.from({ length: 12 }, (_, i) => {
  const [x, y] = at(
    ((i + between(0.2, 0.8)) / 12) * Math.PI * 2,
    between(R0 + 7, R1 - 7),
  );
  return {
    x,
    y,
    r: between(3.5, 6.5),
    hue: i % 3,
    dur: f(between(2.2, 4.2)),
    delay: f(-between(0, 4.2)),
  };
});

/* A small constellation, two of them, on opposite sides. */
const figure = (a0: number) =>
  Array.from({ length: 5 }, (_, k) =>
    at(a0 + k * 0.11 + between(-0.02, 0.02), between(R0 + 7, R1 - 7)),
  );
const FIGURES = [figure(-2.2), figure(0.9)];

/* The comet: arcs of one circle, nested, all ending at the head. */
const MID = (R0 + R1) / 2;
const TAILS = [
  { l: 170, w: 1.4, o: 0.22 },
  { l: 90, w: 2.6, o: 0.4 },
  { l: 30, w: 4, o: 0.75 },
  { l: 4, w: 6, o: 1 },
];
const HEAD = 170;

/* Riders on the outer rail. */
const RIDERS = [0, 1, 2, 3].map((k) => ({ a: k * 90 + 20, s: k % 2 ? 8 : 11 }));

const CSS = `
.rs-tw{animation:rs-tw 3.2s ease-in-out infinite}
@keyframes rs-tw{0%,100%{opacity:.25}50%{opacity:1}}
.rs-br{animation:rs-br ease-in-out infinite;transform-box:fill-box;transform-origin:50% 50%}
@keyframes rs-br{0%,100%{opacity:.5;transform:scale(.6)}50%{opacity:1;transform:scale(1.15)}}
.rs-o1,.rs-o2,.rs-o3,.rs-o4,.rs-c{transform-origin:${C}px ${C}px;animation-timing-function:linear;animation-iteration-count:infinite;animation-name:rs-spin}
.rs-o1{animation-duration:140s}.rs-o2{animation-duration:70s}.rs-o3{animation-duration:46s;animation-direction:reverse}.rs-o4{animation-duration:30s}.rs-c{animation-duration:7s}
@keyframes rs-spin{to{transform:rotate(360deg)}}
.rs-glow{animation:rs-glow 6s ease-in-out infinite}
@keyframes rs-glow{0%,100%{opacity:.55}50%{opacity:1}}
.rs-sh{animation:rs-sh 8s ease-in-out infinite;transform-origin:${C}px ${C}px}
@keyframes rs-sh{0%{transform:rotate(-40deg);opacity:0}20%{opacity:1}50%,100%{transform:rotate(320deg);opacity:0}}
@media (prefers-reduced-motion:reduce){*{animation:none!important}}
`;

export default function App() {
  return (
    <div>
      <style>{CSS}</style>
      <svg viewBox="0 0 400 400" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <radialGradient
            id="rs-sky"
            gradientUnits="userSpaceOnUse"
            cx={C}
            cy={C}
            r={R1}
          >
            <stop offset={f(R0 / R1)} stopColor="#120c36" />
            <stop offset="0.92" stopColor="#080a22" />
            <stop offset="1" stopColor="#0c0f2c" />
          </radialGradient>
          <radialGradient
            id="rs-halo"
            gradientUnits="userSpaceOnUse"
            cx={C}
            cy={C}
            r="200"
          >
            <stop offset={f(R1 / 200 - 0.04)} stopColor="#8a7cff" stopOpacity="0.55" />
            <stop offset={f(R1 / 200 + 0.03)} stopColor="#6a5cff" stopOpacity="0.22" />
            <stop offset="1" stopColor="#6a5cff" stopOpacity="0" />
          </radialGradient>
          {NEB.map((c, i) => (
            <radialGradient key={i} id={`rs-n${i}`}>
              <stop offset="0" stopColor={c} stopOpacity="0.8" />
              <stop offset="0.5" stopColor={c} stopOpacity="0.25" />
              <stop offset="1" stopColor={c} stopOpacity="0" />
            </radialGradient>
          ))}
          {HUES.map((c, i) => (
            <radialGradient key={i} id={`rs-h${i}`}>
              <stop offset="0" stopColor={c} stopOpacity="0.8" />
              <stop offset="0.3" stopColor={c} stopOpacity="0.25" />
              <stop offset="1" stopColor={c} stopOpacity="0" />
            </radialGradient>
          ))}
          <linearGradient id="rs-rail" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#fff4cf" />
            <stop offset="0.3" stopColor="#c9d2ea" />
            <stop offset="0.55" stopColor="#6f7898" />
            <stop offset="0.8" stopColor="#e9d9a6" />
            <stop offset="1" stopColor="#ffffff" />
          </linearGradient>
          {/* A glint of light travelling round the band. */}
          <linearGradient
            id="rs-sweep"
            gradientUnits="userSpaceOnUse"
            x1={C}
            y1="0"
            x2={C + 60}
            y2="0"
          >
            <stop offset="0" stopColor="#ffffff" stopOpacity="0" />
            <stop offset="0.5" stopColor="#ffffff" stopOpacity="0.5" />
            <stop offset="1" stopColor="#ffffff" stopOpacity="0" />
          </linearGradient>
          <clipPath id="rs-band">
            <path
              d={`M${C - R1},${C}a${R1},${R1} 0 1 0 ${2 * R1},0a${R1},${R1} 0 1 0 ${-2 * R1},0ZM${C - R0},${C}a${R0},${R0} 0 1 1 ${2 * R0},0a${R0},${R0} 0 1 1 ${-2 * R0},0Z`}
              clipRule="evenodd"
            />
          </clipPath>
          {/* The face stays a face: nothing inside the picture, ever. */}
          <mask
            id="rs-hole"
            maskUnits="userSpaceOnUse"
            x="0"
            y="0"
            width="400"
            height="400"
          >
            <rect width="400" height="400" fill="#fff" />
            <circle cx={C} cy={C} r={PIC} fill="#000" />
          </mask>
        </defs>

        <g mask="url(#rs-hole)">
          <circle className="rs-glow" cx={C} cy={C} r="200" fill="url(#rs-halo)" />

          {/* The band of night. */}
          <circle
            cx={C}
            cy={C}
            r={f(MID)}
            fill="none"
            stroke="url(#rs-sky)"
            strokeWidth={R1 - R0}
          />
          <g clipPath="url(#rs-band)">
            <g className="rs-o1">
              {CLOUDS.map((c, i) => (
                <ellipse
                  key={i}
                  cx="0"
                  cy="0"
                  rx={f(c.rx)}
                  ry={f(c.ry)}
                  transform={`translate(${f(c.x)} ${f(c.y)}) rotate(${f(c.rot)})`}
                  fill={`url(#rs-n${c.c})`}
                  opacity={f(c.o)}
                />
              ))}
            </g>

            {(
              [
                ["rs-o2", DUST_SLOW],
                ["rs-o4", DUST_FAST],
              ] as const
            ).map(([cls, stars]) => (
              <g key={cls} className={cls}>
                {[0, 1, 2, 3, 4].map((g) => (
                  <g
                    key={g}
                    className="rs-tw"
                    fill={g === 1 ? "#ffeec2" : g === 3 ? "#d6e4ff" : "#ffffff"}
                    style={{ animationDelay: `${f(-g * 0.64)}s` }}
                  >
                    {stars
                      .filter((s) => s.g === g)
                      .map((s, i) => (
                        <circle key={i} cx={f(s.x)} cy={f(s.y)} r={f(s.r)} />
                      ))}
                  </g>
                ))}
              </g>
            ))}

            <g className="rs-o3">
              <g stroke="#cfd6ff" strokeOpacity="0.45" strokeWidth="0.6" fill="none">
                {FIGURES.map((pts, i) => (
                  <path
                    key={i}
                    d={`M${pts.map(([x, y]) => `${f(x)},${f(y)}`).join("L")}`}
                  />
                ))}
              </g>
              <g fill="#ffffff">
                {FIGURES.flat().map(([x, y], i) => (
                  <circle key={i} cx={f(x)} cy={f(y)} r="1.4" />
                ))}
              </g>
              {BRIGHT.map((s, i) => (
                <g key={i} transform={`translate(${f(s.x)} ${f(s.y)})`}>
                  <circle r={f(s.r * 1.9)} fill={`url(#rs-h${s.hue})`} />
                  <g
                    className="rs-br"
                    style={{
                      animationDuration: `${s.dur}s`,
                      animationDelay: `${s.delay}s`,
                    }}
                  >
                    <path
                      d={SPARKLE}
                      transform={`scale(${f(s.r)})`}
                      fill={HUES[s.hue]}
                    />
                  </g>
                </g>
              ))}
            </g>

            {/* The comet, lapping. */}
            <g className="rs-c" fill="none" strokeLinecap="round">
              {TAILS.map((t, i) => (
                <circle
                  key={i}
                  cx={C}
                  cy={C}
                  r={f(MID)}
                  pathLength="1000"
                  stroke={i === TAILS.length - 1 ? "#ffffff" : "#dcd6ff"}
                  strokeOpacity={t.o}
                  strokeWidth={t.w}
                  strokeDasharray={`${t.l} ${1000 - t.l}`}
                  strokeDashoffset={t.l - HEAD}
                />
              ))}
            </g>

            <rect
              className="rs-sh"
              x={C}
              y={C - R1}
              width="60"
              height={R1 - R0 + 4}
              fill="url(#rs-sweep)"
            />
          </g>

          {/* The rails: a shadow and a bright lip on the inner edge. */}
          <circle
            cx={C}
            cy={C}
            r={R0 + 2}
            fill="none"
            stroke="#02030a"
            strokeOpacity="0.55"
            strokeWidth="3"
          />
          <circle
            cx={C}
            cy={C}
            r={R0 + 0.8}
            fill="none"
            stroke="url(#rs-rail)"
            strokeWidth="2.2"
          />
          <circle
            cx={C}
            cy={C}
            r={R1}
            fill="none"
            stroke="url(#rs-rail)"
            strokeWidth="1.6"
          />
          <circle
            cx={C}
            cy={C}
            r={R1 - 4}
            fill="none"
            stroke="#c9d2ea"
            strokeOpacity="0.22"
            strokeWidth="0.6"
          />

          {/* Four stars riding the outer rail. */}
          <g className="rs-o3">
            {RIDERS.map((r, i) => {
              const [x, y] = at((r.a * Math.PI) / 180, R1);
              return (
                <g key={i} transform={`translate(${f(x)} ${f(y)})`}>
                  <circle r={f(r.s * 2.2)} fill="url(#rs-h1)" />
                  <g
                    className="rs-br"
                    style={{
                      animationDuration: "3.4s",
                      animationDelay: `${-i * 0.85}s`,
                    }}
                  >
                    <path d={SPARKLE} transform={`scale(${r.s})`} fill="#fff6dc" />
                  </g>
                </g>
              );
            })}
          </g>
        </g>
      </svg>
    </div>
  );
}
