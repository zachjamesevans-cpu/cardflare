/**
 * Falling Embers: a fire burning just below the profile (launch,
 * 2026-12-03). The slug keeps its name; the embers rise, because that
 * is what embers do.
 *
 * The founder: "its just basically fire emojis with red dots in the
 * background. pretty ugly. needs to look insane." The CSS scene it
 * replaces tiled a flame glyph in a grid. This is a heat source:
 *
 * - a deep red-orange glow breathing just above the bottom edge, flickering
 *   out of step with itself, with a hotter core;
 * - embers lifting off it - each a white-hot head in an orange halo,
 *   dragging a motion-blur streak - weaving as they climb, flickering,
 *   shrinking and dimming as they cool;
 * - fast bright sparks that shoot up at a slant;
 * - grey ash tumbling up in the draught;
 * - and every few seconds a flare-up: the glow surges and a spray of
 *   sparks bursts out of one spot.
 *
 * GEOMETRY: a 480x640 box drawn with `xMidYMax slice` and NO width or
 * height, so in any box the film is laid in, the fire sits on the
 * bottom edge at one scale and the embers climb into whatever height
 * there is. The film draws it with object-fit `fill`.
 *
 * Built by `npm run cosmetics:svg` into
 * public/cosmetics/scene-falling-embers.svg; tests/unit/launch-art.test.ts
 * rebuilds it and fails if the two drift. Transform and opacity only,
 * no filters: the glow is gradients.
 */
import type { ReactNode } from "react";

const W = 480,
  H = 640,
  /* Where the fire burns: a little above the bottom edge, so every glow
     has faded out by the edge itself. A scene is cut off at 4:3 on a
     tall profile (SCENE_MAX_ASPECT) and must never show that cut. */
  FIRE = H - 30;

let seed = 11;
function rnd() {
  seed = (seed * 16807) % 2147483647;
  return (seed - 1) / 2147483646;
}
const between = (a: number, b: number) => a + rnd() * (b - a);
const f = (n: number) => Number(n.toFixed(2)).toString();
/* Embers bunch over the middle of the fire, never in rows. */
const spread = () => (rnd() * 0.45 + ((rnd() + rnd()) / 2) * 0.55) * (W + 60) - 30;

interface Mote {
  x: number;
  r: number;
  tail: number;
  rise: string;
  dur: number;
  delay: number;
  sway: string;
  swayDur: number;
  flick: number;
  hot: boolean;
}

function motes(
  n: number,
  r: [number, number],
  tail: [number, number],
  rises: string[],
  dur: [number, number],
  sways: string[],
  swayDur: [number, number],
): Mote[] {
  return Array.from({ length: n }, () => {
    const d = between(dur[0], dur[1]);
    return {
      x: spread(),
      r: between(r[0], r[1]),
      tail: between(tail[0], tail[1]),
      rise: rises[Math.floor(rnd() * rises.length)],
      dur: d,
      delay: -rnd() * d,
      sway: sways[Math.floor(rnd() * sways.length)],
      swayDur: between(swayDur[0], swayDur[1]),
      flick: between(0.45, 1.3),
      hot: rnd() > 0.35,
    };
  });
}

const EMBERS = motes(
  48,
  [1.8, 3.2],
  [12, 30],
  ["ra", "rb", "rc"],
  [5.5, 9.5],
  ["w1", "w2", "w3"],
  [2.2, 4.2],
);
const SPARKS = motes(
  30,
  [0.9, 1.5],
  [22, 46],
  ["rl", "rr", "ra"],
  [2.2, 3.8],
  ["w1"],
  [1.2, 2],
);
/* Out of focus, close to the lens: big soft discs drifting up slowly. */
const BOKEH = motes(7, [7, 13], [0, 0], ["rb", "ra"], [9, 14], ["w3"], [4, 6]);

const ASH = Array.from({ length: 14 }, () => {
  const d = between(13, 21);
  const s = between(1.6, 3.4);
  return {
    x: between(0, W),
    d: `M${f(-s)},${f(-s * 0.4)}L${f(s * 0.3)},${f(-s)}L${f(s)},${f(s * 0.2)}L${f(-s * 0.2)},${f(s * 0.9)}Z`,
    dur: d,
    delay: -rnd() * d,
    o: between(0.3, 0.6),
    tumble: between(4, 9),
    light: rnd() > 0.5,
  };
});

/* A flare-up: a spray of sparks out of one spot, on its own clock. */
const BURSTS = [
  { x: 150, every: 6.5, delay: -1.2 },
  { x: 330, every: 8.3, delay: -5.4 },
  { x: 250, every: 11.1, delay: -8.6 },
].map((burst) => ({
  ...burst,
  sparks: Array.from({ length: 9 }, () => ({
    angle: between(-38, 38),
    len: between(130, 260),
    tail: between(14, 26),
    r: between(0.8, 1.3),
    lag: between(0, 0.05),
  })),
}));

const CSS = `
.ra{animation:ra linear infinite}
@keyframes ra{0%{transform:translateY(0) scale(1);opacity:0}7%{opacity:1}55%{opacity:.85}100%{transform:translateY(-560px) scale(.35);opacity:0}}
.rb{animation:rb linear infinite}
@keyframes rb{0%{transform:translateY(0) scale(1);opacity:0}6%{opacity:1}45%{opacity:.8}100%{transform:translateY(-420px) scale(.4);opacity:0}}
.rc{animation:rc linear infinite}
@keyframes rc{0%{transform:translateY(0) scale(1);opacity:0}8%{opacity:1}60%{opacity:.9}100%{transform:translateY(-660px) scale(.3);opacity:0}}
.rl{animation:rl cubic-bezier(.2,.6,.4,1) infinite}
@keyframes rl{0%{transform:translate(0,0);opacity:0}6%{opacity:1}70%{opacity:.9}100%{transform:translate(-70px,-520px);opacity:0}}
.rr{animation:rr cubic-bezier(.2,.6,.4,1) infinite}
@keyframes rr{0%{transform:translate(0,0);opacity:0}6%{opacity:1}70%{opacity:.9}100%{transform:translate(80px,-560px);opacity:0}}
.w1{animation:w1 ease-in-out infinite alternate}
@keyframes w1{from{transform:translateX(-5px)}to{transform:translateX(5px)}}
.w2{animation:w2 ease-in-out infinite alternate}
@keyframes w2{from{transform:translateX(-14px)}to{transform:translateX(14px)}}
.w3{animation:w3 ease-in-out infinite alternate}
@keyframes w3{from{transform:translateX(-26px)}to{transform:translateX(26px)}}
.fk{animation:fk steps(1) infinite}
@keyframes fk{0%{opacity:1}17%{opacity:.55}31%{opacity:.95}46%{opacity:.7}58%{opacity:1}73%{opacity:.45}86%{opacity:.9}}
.ash{animation:ash linear infinite}
@keyframes ash{0%{transform:translate(0,40px);opacity:0}15%{opacity:1}80%{opacity:.8}100%{transform:translate(-40px,-${H}px);opacity:0}}
.tb{animation:tb linear infinite;transform-box:fill-box;transform-origin:50% 50%}
@keyframes tb{0%{transform:rotate(0deg) scaleX(1)}50%{transform:rotate(180deg) scaleX(.3)}100%{transform:rotate(360deg) scaleX(1)}}
.h1{animation:h1 2.3s ease-in-out infinite}
@keyframes h1{0%,100%{opacity:.78}22%{opacity:1}41%{opacity:.7}63%{opacity:.95}81%{opacity:.82}}
.h2{animation:h2 3.1s ease-in-out infinite}
@keyframes h2{0%,100%{opacity:.9}30%{opacity:.6}55%{opacity:1}78%{opacity:.7}}
.bu{animation:bu cubic-bezier(.1,.7,.3,1) infinite}
@keyframes bu{0%{transform:translateY(0);opacity:0}1%{opacity:1}14%{opacity:.9}22%{transform:translateY(-1px);opacity:0}100%{transform:translateY(-1px);opacity:0}}
.bf{animation:bf ease-out infinite}
@keyframes bf{0%{opacity:0}3%{opacity:1}20%{opacity:0}100%{opacity:0}}
@media (prefers-reduced-motion:reduce){*{animation:none!important}}
`;

/* One ember or spark: halo, streak, white-hot head. */
function mote(m: Mote, halo: number): ReactNode {
  return (
    <>
      {halo > 0 ? (
        <circle
          r={f(m.r * halo)}
          fill={m.hot ? "url(#em-halo)" : "url(#em-halo-red)"}
        />
      ) : null}
      <ellipse
        cy={f(m.tail / 2)}
        rx={f(m.r * 0.8)}
        ry={f(m.tail / 2 + m.r)}
        fill={m.hot ? "url(#em-tail)" : "url(#em-tail-red)"}
      />
      <circle r={f(m.r)} fill={m.hot ? "#fff4d1" : "#ffc58a"} />
    </>
  );
}

function rising(key: string, m: Mote, body: ReactNode) {
  return (
    <g key={key} transform={`translate(${f(m.x)} ${FIRE})`}>
      <g
        className={m.rise}
        style={{ animationDuration: `${f(m.dur)}s`, animationDelay: `${f(m.delay)}s` }}
      >
        <g
          className={m.sway}
          style={{
            animationDuration: `${f(m.swayDur)}s`,
            animationDelay: `${f(-m.swayDur * rnd())}s`,
          }}
        >
          <g
            className="fk"
            style={{
              animationDuration: `${f(m.flick)}s`,
              animationDelay: `${f(-m.flick * rnd())}s`,
            }}
          >
            {body}
          </g>
        </g>
      </g>
    </g>
  );
}

export default function App() {
  return (
    <div>
      <style>{CSS}</style>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio="xMidYMax slice"
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          {/* Heat rising off the fire: a dark-red wash, deepest at the edge. */}
          <linearGradient id="em-wash" x1="0" y1="1" x2="0" y2="0">
            <stop offset="0" stopColor="#7a1404" stopOpacity="0" />
            <stop offset="0.08" stopColor="#7a1404" stopOpacity="0.45" />
            <stop offset="0.4" stopColor="#4a0c04" stopOpacity="0.18" />
            <stop offset="1" stopColor="#2a0602" stopOpacity="0" />
          </linearGradient>
          <radialGradient id="em-heat">
            <stop offset="0" stopColor="#ff5a12" stopOpacity="0.5" />
            <stop offset="0.45" stopColor="#e2300a" stopOpacity="0.2" />
            <stop offset="1" stopColor="#a01a04" stopOpacity="0" />
          </radialGradient>
          <radialGradient id="em-core">
            <stop offset="0" stopColor="#ffd27a" stopOpacity="0.7" />
            <stop offset="0.4" stopColor="#ff8a2a" stopOpacity="0.4" />
            <stop offset="1" stopColor="#ff5a12" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="em-bed" x1="0" y1="1" x2="0" y2="0">
            <stop offset="0" stopColor="#ff7a1f" stopOpacity="0" />
            <stop offset="0.25" stopColor="#ff8a2a" stopOpacity="0.6" />
            <stop offset="0.6" stopColor="#ff4a10" stopOpacity="0.3" />
            <stop offset="1" stopColor="#ff4a10" stopOpacity="0" />
          </linearGradient>
          <radialGradient id="em-halo">
            <stop offset="0" stopColor="#ffc060" stopOpacity="0.9" />
            <stop offset="0.25" stopColor="#ff6a1a" stopOpacity="0.38" />
            <stop offset="1" stopColor="#ff3b0b" stopOpacity="0" />
          </radialGradient>
          <radialGradient id="em-bokeh">
            <stop offset="0" stopColor="#ffb44a" stopOpacity="0.85" />
            <stop offset="0.55" stopColor="#ff6a1a" stopOpacity="0.45" />
            <stop offset="1" stopColor="#ff3b0b" stopOpacity="0" />
          </radialGradient>
          <radialGradient id="em-halo-red">
            <stop offset="0" stopColor="#ff6a2a" stopOpacity="0.6" />
            <stop offset="0.4" stopColor="#d22a08" stopOpacity="0.25" />
            <stop offset="1" stopColor="#a01a04" stopOpacity="0" />
          </radialGradient>
          {/* The motion-blur streak: hot at the head, gone by the tail. */}
          <linearGradient id="em-tail" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#ffe6a8" stopOpacity="0.95" />
            <stop offset="0.3" stopColor="#ff9a33" stopOpacity="0.6" />
            <stop offset="1" stopColor="#ff3b0b" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="em-tail-red" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#ffb070" stopOpacity="0.85" />
            <stop offset="0.35" stopColor="#e8471a" stopOpacity="0.45" />
            <stop offset="1" stopColor="#a01a04" stopOpacity="0" />
          </linearGradient>
          <radialGradient id="em-flare">
            <stop offset="0" stopColor="#fff0c0" stopOpacity="0.8" />
            <stop offset="0.3" stopColor="#ffa23a" stopOpacity="0.45" />
            <stop offset="1" stopColor="#ff4a10" stopOpacity="0" />
          </radialGradient>
        </defs>

        {/* The fire below the edge. */}
        <rect y={H * 0.42} width={W} height={H * 0.58} fill="url(#em-wash)" />
        <ellipse
          className="h1"
          cx={W / 2}
          cy={H - 150}
          rx={W * 0.85}
          ry="150"
          fill="url(#em-heat)"
        />
        <ellipse
          className="h2"
          cx={W * 0.3}
          cy={H - 45}
          rx="190"
          ry="45"
          fill="url(#em-core)"
        />
        <ellipse
          className="h1"
          style={{ animationDelay: "-1.1s" }}
          cx={W * 0.72}
          cy={H - 42}
          rx="170"
          ry="42"
          fill="url(#em-core)"
        />

        {/* The bed of the fire, glowing right at the edge. */}
        <rect className="h2" y={H - 80} width={W} height="80" fill="url(#em-bed)" />

        {/* Ash, tumbling up in the draught, behind the embers. */}
        {ASH.map((ash, i) => (
          <g
            key={`a${i}`}
            transform={`translate(${f(ash.x)} ${FIRE - 40})`}
            opacity={f(ash.o)}
          >
            <g
              className="ash"
              style={{
                animationDuration: `${f(ash.dur)}s`,
                animationDelay: `${f(ash.delay)}s`,
              }}
            >
              <g
                className="w3"
                style={{ animationDuration: `${f(ash.tumble * 0.7)}s` }}
              >
                <path
                  className="tb"
                  style={{ animationDuration: `${f(ash.tumble)}s` }}
                  d={ash.d}
                  fill={ash.light ? "#b9aca2" : "#6f6460"}
                />
              </g>
            </g>
          </g>
        ))}

        {BOKEH.map((m, i) =>
          rising(
            `k${i}`,
            m,
            <circle r={f(m.r)} fill="url(#em-bokeh)" opacity={f(between(0.35, 0.6))} />,
          ),
        )}
        {EMBERS.map((m, i) => rising(`e${i}`, m, mote(m, 9)))}
        {SPARKS.map((m, i) => rising(`s${i}`, m, mote(m, 4)))}

        {/* Flare-ups: the glow surges and a spray of sparks bursts out. */}
        {BURSTS.map((burst, b) => (
          <g key={`b${b}`} transform={`translate(${burst.x} ${FIRE})`}>
            <ellipse
              className="bf"
              style={{
                animationDuration: `${burst.every}s`,
                animationDelay: `${burst.delay}s`,
              }}
              cy="-45"
              rx="150"
              ry="75"
              fill="url(#em-flare)"
            />
            {burst.sparks.map((s, i) => (
              <g key={i} transform={`rotate(${f(s.angle)}) scale(1 ${f(s.len)})`}>
                {/* The keyframes fly -1px; this group's scale turns that
                    into the spark's own distance, and the inner one
                    undoes it for the spark itself. */}
                <g
                  className="bu"
                  style={{
                    animationDuration: `${burst.every}s`,
                    animationDelay: `${f(burst.delay + s.lag)}s`,
                  }}
                >
                  <g transform={`scale(1 ${(1 / s.len).toFixed(5)})`}>
                    <ellipse
                      cy={f(s.tail / 2)}
                      rx={f(s.r * 0.8)}
                      ry={f(s.tail / 2)}
                      fill="url(#em-tail)"
                    />
                    <circle r={f(s.r)} fill="#fff8e0" />
                  </g>
                </g>
              </g>
            ))}
          </g>
        ))}
      </svg>
    </div>
  );
}
