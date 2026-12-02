/**
 * Snow: a real snowfall behind a whole profile (launch, 2026-12-03).
 *
 * The founder: "focus on making the snow scene better and more
 * accurate". The CSS scene it replaces was one snowflake glyph tiled in
 * a grid, and the grid was the ugliness. This is a snowfall: about a
 * hundred flakes at four depths - a far powder of tiny dim specks, a
 * middle layer of soft round flakes, a handful of big out-of-focus near
 * flakes, and a few real six-armed crystals turning as they fall - each
 * with its own place, speed, sway and phase, so nothing repeats.
 *
 * Cold light pools at the top, where the header is, and every flake
 * fades as it falls, so the snow is thickest behind the picture and
 * the name and thins out over the text below.
 *
 * GEOMETRY: a 480x640 box drawn with `xMidYMin slice` and NO width or
 * height, so whatever box the film is laid in (a 390x300 phone header,
 * a 672px profile block, a shop tile) the snow covers it from the TOP
 * at one scale, never stretched. The film draws it with object-fit
 * `fill`, which hands the box to the drawing and lets this attribute
 * decide.
 *
 * Built by `npm run cosmetics:svg` into public/cosmetics/scene-snow.svg;
 * tests/unit/launch-art.test.ts rebuilds it and fails if the two drift.
 * Cheap on purpose: transform and opacity only, no filters, soft edges
 * from gradients rather than blur.
 */
import type { ReactNode } from "react";

const W = 480,
  H = 640;

/* A small seeded generator: the same snowfall every build. */
let seed = 7;
function rnd() {
  seed = (seed * 16807) % 2147483647;
  return (seed - 1) / 2147483646;
}
const between = (a: number, b: number) => a + rnd() * (b - a);
const f = (n: number) => Number(n.toFixed(2)).toString();

interface Flake {
  x: number;
  r: number;
  o: number;
  dur: number;
  delay: number;
  sway: string;
  swayDur: number;
  swayDelay: number;
}

/**
 * Lanes spread across the width with jitter, then shuffled into the
 * timeline, so flakes cover the box evenly without lining up.
 */
function layer(
  n: number,
  r: [number, number],
  o: [number, number],
  dur: [number, number],
  sways: string[],
  swayDur: [number, number],
): Flake[] {
  return Array.from({ length: n }, (_, i) => {
    const d = between(dur[0], dur[1]);
    return {
      x: ((i + between(0.1, 0.9)) / n) * (W + 40) - 20,
      r: between(r[0], r[1]),
      o: between(o[0], o[1]),
      dur: d,
      delay: -rnd() * d,
      sway: sways[Math.floor(rnd() * sways.length)],
      swayDur: between(swayDur[0], swayDur[1]),
      swayDelay: -rnd() * swayDur[1],
    };
  });
}

const FAR = layer(96, [0.8, 1.5], [0.45, 0.8], [15, 24], ["s1", "s2"], [4, 7]);
const MID = layer(52, [1.8, 3], [0.8, 1], [9, 13.5], ["s2", "s3"], [4.5, 7.5]);
const NEAR = layer(8, [6, 11], [0.35, 0.55], [6.5, 9.5], ["s3", "s4"], [6, 9]);
const CRYSTALS = layer(5, [4.5, 6.5], [0.75, 0.95], [11, 16], ["s3", "s4"], [5, 8]);

/* A stellar dendrite: six arms, each with two pairs of side branches. */
function crystal(r: number): string {
  let d = "";
  for (let k = 0; k < 6; k++) {
    const a = (k * Math.PI) / 3;
    const ux = Math.cos(a),
      uy = Math.sin(a);
    d += `M0,0L${f(ux * r)},${f(uy * r)}`;
    for (const [at, len] of [
      [0.42, 0.32],
      [0.7, 0.22],
    ]) {
      const bx = ux * r * at,
        by = uy * r * at;
      for (const side of [-1, 1]) {
        const b = a + (side * Math.PI) / 3;
        d += `M${f(bx)},${f(by)}L${f(bx + Math.cos(b) * r * len)},${f(by + Math.sin(b) * r * len)}`;
      }
    }
  }
  return d;
}

const CSS = `
.fl{animation:fl linear infinite}
@keyframes fl{0%{transform:translateY(-30px);opacity:0}5%{opacity:1}50%{opacity:.9}100%{transform:translateY(${H + 40}px);opacity:0}}
.s1{animation:s1 ease-in-out infinite alternate}
@keyframes s1{from{transform:translateX(-3px)}to{transform:translateX(3px)}}
.s2{animation:s2 ease-in-out infinite alternate}
@keyframes s2{from{transform:translateX(-7px)}to{transform:translateX(7px)}}
.s3{animation:s3 ease-in-out infinite alternate}
@keyframes s3{from{transform:translateX(-14px)}to{transform:translateX(14px)}}
.s4{animation:s4 ease-in-out infinite alternate}
@keyframes s4{from{transform:translateX(-24px)}to{transform:translateX(24px)}}
.tw{animation:tw linear infinite;transform-box:fill-box;transform-origin:50% 50%}
@keyframes tw{to{transform:rotate(360deg)}}
.br{animation:br 7s ease-in-out infinite}
@keyframes br{0%,100%{opacity:.8}50%{opacity:1}}
@media (prefers-reduced-motion:reduce){*{animation:none!important}}
`;

function fall(key: string, flake: Flake, children: ReactNode) {
  return (
    <g key={key} transform={`translate(${f(flake.x)} 0)`} opacity={f(flake.o)}>
      <g
        className="fl"
        style={{
          animationDuration: `${f(flake.dur)}s`,
          animationDelay: `${f(flake.delay)}s`,
        }}
      >
        <g
          className={flake.sway}
          style={{
            animationDuration: `${f(flake.swayDur)}s`,
            animationDelay: `${f(flake.swayDelay)}s`,
          }}
        >
          {children}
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
        preserveAspectRatio="xMidYMin slice"
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          {/* Cold light pooling at the top, where the header is. */}
          <linearGradient id="sn-sky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#cfe9ff" stopOpacity="0.32" />
            <stop offset="0.45" stopColor="#9fd0f5" stopOpacity="0.1" />
            <stop offset="1" stopColor="#9fd0f5" stopOpacity="0" />
          </linearGradient>
          <radialGradient id="sn-moon" cx="0.5" cy="0" r="0.75">
            <stop offset="0" stopColor="#f2f9ff" stopOpacity="0.32" />
            <stop offset="0.55" stopColor="#bfe2ff" stopOpacity="0.08" />
            <stop offset="1" stopColor="#bfe2ff" stopOpacity="0" />
          </radialGradient>
          <radialGradient id="sn-frost" cx="0.5" cy="0.5" r="0.5">
            <stop offset="0" stopColor="#eef8ff" stopOpacity="0.42" />
            <stop offset="1" stopColor="#eef8ff" stopOpacity="0" />
          </radialGradient>
          {/* A soft flake: solid heart, feathered edge - focus, not blur. */}
          <radialGradient id="sn-soft">
            <stop offset="0" stopColor="#ffffff" />
            <stop offset="0.45" stopColor="#ffffff" stopOpacity="0.95" />
            <stop offset="1" stopColor="#eaf6ff" stopOpacity="0" />
          </radialGradient>
          {/* Out of focus and close to the lens: all edge, no heart. */}
          <radialGradient id="sn-bokeh">
            <stop offset="0" stopColor="#ffffff" stopOpacity="0.9" />
            <stop offset="0.6" stopColor="#eaf6ff" stopOpacity="0.55" />
            <stop offset="1" stopColor="#eaf6ff" stopOpacity="0" />
          </radialGradient>
        </defs>

        <g className="br">
          <rect width={W} height={H * 0.5} fill="url(#sn-sky)" />
          <ellipse cx={W / 2} cy="0" rx={W * 0.62} ry={H * 0.36} fill="url(#sn-moon)" />
          <ellipse cx="0" cy="0" rx="150" ry="120" fill="url(#sn-frost)" />
          <ellipse cx={W} cy="0" rx="140" ry="110" fill="url(#sn-frost)" />
        </g>

        {/* Far: a powder of tiny specks, slow. */}
        {FAR.map((flake, i) =>
          fall(`f${i}`, flake, <circle r={f(flake.r)} fill="#e4f2ff" />),
        )}

        {/* Middle: soft round flakes, the body of the snowfall. */}
        {MID.map((flake, i) =>
          fall(`m${i}`, flake, <circle r={f(flake.r * 1.5)} fill="url(#sn-soft)" />),
        )}

        {/* A few real crystals, turning as they fall. */}
        {CRYSTALS.map((flake, i) =>
          fall(
            `c${i}`,
            flake,
            <g
              className="tw"
              style={{
                animationDuration: `${f(between(9, 16))}s`,
                animationDirection: i % 2 ? "reverse" : "normal",
              }}
            >
              <circle r={f(flake.r * 1.1)} fill="url(#sn-frost)" />
              <path
                d={crystal(flake.r)}
                stroke="#ffffff"
                strokeWidth="0.85"
                strokeLinecap="round"
                fill="none"
              />
              <circle r="0.9" fill="#ffffff" />
            </g>,
          ),
        )}

        {/* Near: big soft flakes drifting past the lens. */}
        {NEAR.map((flake, i) =>
          fall(`n${i}`, flake, <circle r={f(flake.r)} fill="url(#sn-bokeh)" />),
        )}
      </svg>
    </div>
  );
}
