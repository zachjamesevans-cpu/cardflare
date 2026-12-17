/**
 * Floating Stars: stars rising slowly up through the card (Starfall,
 * 2026-12-17). Rare: real motion at three depths, a step below the Epic
 * frame and ring of the same family.
 *
 * A card animation plays OVER the card face, so it is light and open:
 *
 * - a few near stars, soft four-point sparkles with a halo and a faint
 *   trail of light below them, rising, swaying and turning slowly;
 * - a middle layer of smaller sparkles and little rounded five-point
 *   stars, and a far layer of specks, slower and dimmer, so the rise
 *   has depth;
 * - every star fades in near the foot of the card and out near the top,
 *   and twinkles on its own clock, so nothing moves in step;
 * - a low, breathing glow along the foot where they come from.
 *
 * GEOMETRY: a 630x880 box (the card's own 63:88) with
 * preserveAspectRatio "none" and no width or height, so the film,
 * drawn with object-fit `fill`, lays it exactly over any card.
 *
 * Built by `npm run cosmetics:svg` into
 * public/cosmetics/anim-floating-stars.svg; tests/unit/launch-art.test.ts
 * rebuilds it and fails if the two drift. Transform and opacity only,
 * no filters.
 */
import type { ReactNode } from "react";

const W = 630,
  H = 880;

let seed = 31;
function rnd() {
  seed = (seed * 16807) % 2147483647;
  return (seed - 1) / 2147483646;
}
const between = (a: number, b: number) => a + rnd() * (b - a);
const f = (n: number) => Number(n.toFixed(2)).toString();

/** A four-point sparkle of radius 1, waisted by `k`. */
const sparkle = (k: number) =>
  `M0,-1Q${k},-${k} 1,0Q${k},${k} 0,1Q-${k},${k} -1,0Q-${k},-${k} 0,-1Z`;
/** A five-point star of radius 1 with rounded shoulders. */
function softStar(): string {
  let d = "";
  for (let i = 0; i < 5; i++) {
    const a = ((-90 + i * 72) * Math.PI) / 180,
      b = ((-90 + i * 72 + 36) * Math.PI) / 180;
    d += `${i ? "L" : "M"}${f(Math.cos(a))},${f(Math.sin(a))}`;
    d += `Q${f(Math.cos(b) * 0.36)},${f(Math.sin(b) * 0.36)} `;
    const c = ((-90 + (i + 1) * 72) * Math.PI) / 180;
    d += `${f(Math.cos(c))},${f(Math.sin(c))}`;
  }
  return d + "Z";
}

interface Riser {
  x: number;
  r: number;
  o: number;
  dur: number;
  delay: number;
  sway: string;
  swayDur: number;
  tw: number;
  hue: number;
  shape: "sp" | "st" | "dot";
}

/** Lanes across the width with jitter, shuffled into the timeline. */
function layer(
  n: number,
  r: [number, number],
  o: [number, number],
  dur: [number, number],
  sways: string[],
  shape: (i: number) => Riser["shape"],
): Riser[] {
  return Array.from({ length: n }, (_, i) => {
    const d = between(dur[0], dur[1]);
    return {
      x: ((i + between(0.15, 0.85)) / n) * (W - 40) + 20,
      r: between(r[0], r[1]),
      o: between(o[0], o[1]),
      dur: d,
      delay: -rnd() * d,
      sway: sways[Math.floor(rnd() * sways.length)],
      swayDur: between(4, 8),
      tw: between(1.8, 3.6),
      hue: Math.floor(rnd() * 3),
      shape: shape(i),
    };
  });
}

const FAR = layer(34, [1.2, 2.2], [0.45, 0.8], [16, 24], ["w1", "w2"], () => "dot");
const MID = layer(20, [9, 15], [0.75, 0.95], [11, 16], ["w2", "w3"], (i) =>
  i % 3 === 0 ? "st" : "sp",
);
const NEAR = layer(8, [20, 30], [0.9, 1], [9, 12.5], ["w3", "w4"], (i) =>
  i % 2 ? "st" : "sp",
);

/* Warm white, pale gold, ice: starlight is never one flat white. */
const HUES = ["#ffffff", "#ffe9b0", "#d8e8ff"];

const CSS = `
.fs-up{animation:fs-up linear infinite}
@keyframes fs-up{0%{transform:translateY(${H + 40}px);opacity:0}10%{opacity:1}72%{opacity:.9}100%{transform:translateY(-60px);opacity:0}}
.w1{animation:w1 ease-in-out infinite alternate}
@keyframes w1{from{transform:translateX(-4px)}to{transform:translateX(4px)}}
.w2{animation:w2 ease-in-out infinite alternate}
@keyframes w2{from{transform:translateX(-9px)}to{transform:translateX(9px)}}
.w3{animation:w3 ease-in-out infinite alternate}
@keyframes w3{from{transform:translateX(-16px) rotate(-8deg)}to{transform:translateX(16px) rotate(8deg)}}
.w4{animation:w4 ease-in-out infinite alternate}
@keyframes w4{from{transform:translateX(-24px) rotate(-14deg)}to{transform:translateX(24px) rotate(14deg)}}
.fs-tw{animation:fs-tw ease-in-out infinite}
@keyframes fs-tw{0%,100%{transform:scale(.72);opacity:.65}50%{transform:scale(1.08);opacity:1}}
.fs-glow{animation:fs-glow 5s ease-in-out infinite}
@keyframes fs-glow{0%,100%{opacity:.55}50%{opacity:1}}
@media (prefers-reduced-motion:reduce){*{animation:none!important}}
`;

const SPARK = sparkle(0.16);
const STAR = softStar();

function rise(key: string, s: Riser, body: ReactNode) {
  return (
    <g key={key} transform={`translate(${f(s.x)} 0)`} opacity={f(s.o)}>
      <g
        className="fs-up"
        style={{ animationDuration: `${f(s.dur)}s`, animationDelay: `${f(s.delay)}s` }}
      >
        <g
          className={s.sway}
          style={{
            animationDuration: `${f(s.swayDur)}s`,
            animationDelay: `${f(-rnd() * s.swayDur)}s`,
          }}
        >
          {body}
        </g>
      </g>
    </g>
  );
}

/** A star at radius r: halo, trail, and the shape twinkling in place. */
function starBody(s: Riser, trail: boolean) {
  const colour = HUES[s.hue];
  return (
    <>
      {trail && (
        <ellipse
          cx="0"
          cy={f(s.r * 2.4)}
          rx={f(s.r * 0.2)}
          ry={f(s.r * 2.6)}
          fill="url(#fs-trail)"
        />
      )}
      <circle r={f(s.r * 2.1)} fill={`url(#fs-h${s.hue})`} />
      <g
        className="fs-tw"
        style={{
          animationDuration: `${f(s.tw)}s`,
          animationDelay: `${f(-rnd() * s.tw)}s`,
        }}
      >
        <path
          d={s.shape === "st" ? STAR : SPARK}
          transform={`scale(${f(s.shape === "st" ? s.r * 0.7 : s.r)})`}
          fill={colour}
          stroke="#8f7cf0"
          strokeOpacity="0.55"
          strokeWidth="0.07"
          strokeLinejoin="round"
        />
        <circle r={f(s.r * 0.16)} fill="#ffffff" />
      </g>
    </>
  );
}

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
          {HUES.map((c, i) => (
            <radialGradient key={i} id={`fs-h${i}`}>
              <stop offset="0" stopColor={c} stopOpacity="0.7" />
              <stop offset="0.3" stopColor={c} stopOpacity="0.26" />
              <stop offset="1" stopColor={c} stopOpacity="0" />
            </radialGradient>
          ))}
          <linearGradient id="fs-trail" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#f4f0ff" stopOpacity="0.5" />
            <stop offset="1" stopColor="#c8c0ff" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="fs-foot" x1="0" y1="1" x2="0" y2="0">
            <stop offset="0" stopColor="#b9a8ff" stopOpacity="0.34" />
            <stop offset="0.5" stopColor="#8fb4ff" stopOpacity="0.1" />
            <stop offset="1" stopColor="#8fb4ff" stopOpacity="0" />
          </linearGradient>
          <radialGradient id="fs-dot">
            <stop offset="0" stopColor="#ffffff" />
            <stop offset="0.4" stopColor="#f0f0ff" stopOpacity="0.8" />
            <stop offset="1" stopColor="#d8d8ff" stopOpacity="0" />
          </radialGradient>
        </defs>

        {/* Where they come from: a low glow along the foot. */}
        <rect
          className="fs-glow"
          x="0"
          y={H - 200}
          width={W}
          height="200"
          fill="url(#fs-foot)"
        />

        {FAR.map((s, i) =>
          rise(`f${i}`, s, <circle r={f(s.r * 1.8)} fill="url(#fs-dot)" />),
        )}
        {MID.map((s, i) => rise(`m${i}`, s, starBody(s, false)))}
        {NEAR.map((s, i) => rise(`n${i}`, s, starBody(s, true)))}
      </svg>
    </div>
  );
}
