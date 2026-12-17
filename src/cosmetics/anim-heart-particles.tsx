/**
 * Heart Particles: hearts rising softly over the card face (Heartbeat,
 * 2026-12-17). Rare: a step above a Common's tiled glyph, with depth
 * and motion, and a step below an Epic's layered set piece.
 *
 * Three depths of hearts float up from the foot of the card, each
 * swaying on its own clock and fading out before it reaches the top:
 *
 * - far: small, pale and slow, a haze of them;
 * - middle: candy-pink, with a gloss on one lobe;
 * - near: a few larger glossy hearts with a soft glow around them;
 *
 * with tiny glints drifting up between them and a warm blush breathing
 * along the bottom edge where they come from. The card underneath
 * stays readable: it is mostly air, and nothing lingers in one place.
 *
 * GEOMETRY: a 630x880 box (the card's own 63:88) with no width or
 * height. preserveAspectRatio "xMidYMid slice" so a heart is never
 * squashed on a box that is not quite a card.
 *
 * Built by `npm run cosmetics:svg` into
 * public/cosmetics/anim-heart-particles.svg; tests/unit/launch-art.test.ts
 * rebuilds it and fails if the two drift.
 */
const W = 630,
  H = 880;
/* Class and id prefix, so two drawings on one page never collide. */
const X = "hr";

let seed = 23;
function rnd() {
  seed = (seed * 16807) % 2147483647;
  return (seed - 1) / 2147483646;
}
const between = (a: number, b: number) => a + rnd() * (b - a);
const f = (n: number) => Number(n.toFixed(2)).toString();

/* The heart, in a unit box: 2 wide, tip at y=1. */
const HEART =
  "M0,.95C-.35,.66 -1,.24 -1,-.3C-1,-.66 -.74,-.88 -.46,-.88C-.24,-.88 -.08,-.76 0,-.56" +
  "C.08,-.76 .24,-.88 .46,-.88C.74,-.88 1,-.66 1,-.3C1,.24 .35,.66 0,.95Z";
const STAR = "M0,-1L.16,-.16L1,0L.16,.16L0,1L-.16,.16L-1,0L-.16,-.16Z";

type Depth = "far" | "mid" | "near";
const DEPTH: Record<
  Depth,
  { n: number; s: [number, number]; dur: [number, number]; o: number }
> = {
  far: { n: 18, s: [6, 10], dur: [11, 15], o: 0.6 },
  mid: { n: 13, s: [11, 16], dur: [8, 11], o: 0.85 },
  near: { n: 7, s: [19, 27], dur: [6.5, 8.5], o: 1 },
};

/*
 * Spread across the width in lanes so no two neighbours rise together,
 * and across the height so a still frame (reduced motion) is already a
 * pleasant scatter.
 */
function flock(depth: Depth) {
  const d = DEPTH[depth];
  return Array.from({ length: d.n }, (_, i) => {
    const lane = (i + between(0.15, 0.85)) / d.n;
    const dur = between(d.dur[0], d.dur[1]);
    return {
      x: 30 + lane * (W - 60),
      y: between(H * 0.35, H * 0.95),
      s: between(d.s[0], d.s[1]),
      tilt: between(-16, 16),
      rise: `${X}-r${i % 3}`,
      dur: dur.toFixed(1),
      delay: (-between(0, dur)).toFixed(2),
      sway: between(2.6, 4.4).toFixed(1),
      swayDelay: (-between(0, 4)).toFixed(2),
    };
  });
}
const FAR = flock("far"),
  MID = flock("mid"),
  NEAR = flock("near");

const GLINTS = Array.from({ length: 16 }, (_, i) => {
  const dur = between(5, 8);
  return {
    x: between(30, W - 30),
    y: between(H * 0.3, H * 0.95),
    s: between(4, 8),
    rise: `${X}-r${i % 3}`,
    dur: dur.toFixed(1),
    delay: (-between(0, dur)).toFixed(2),
  };
});

const CSS = `
.${X}-r0,.${X}-r1,.${X}-r2{animation-timing-function:linear;animation-iteration-count:infinite}
.${X}-r0{animation-name:${X}-r0}.${X}-r1{animation-name:${X}-r1}.${X}-r2{animation-name:${X}-r2}
@keyframes ${X}-r0{0%{transform:translate(0,220px);opacity:0}18%{opacity:1}70%{opacity:.8}100%{transform:translate(-14px,-260px);opacity:0}}
@keyframes ${X}-r1{0%{transform:translate(0,200px);opacity:0}15%{opacity:1}65%{opacity:.75}100%{transform:translate(12px,-300px);opacity:0}}
@keyframes ${X}-r2{0%{transform:translate(0,240px);opacity:0}20%{opacity:1}72%{opacity:.8}100%{transform:translate(-4px,-220px);opacity:0}}
.${X}-sw{animation:${X}-sw ease-in-out infinite alternate}
@keyframes ${X}-sw{0%{transform:translate(-11px,0) rotate(-9deg)}100%{transform:translate(11px,0) rotate(9deg)}}
.${X}-tw{animation:${X}-tw 1.8s ease-in-out infinite alternate;transform-box:fill-box;transform-origin:50% 50%}
@keyframes ${X}-tw{0%{transform:scale(.4) rotate(0)}100%{transform:scale(1) rotate(45deg)}}
.${X}-bl{animation:${X}-bl 4.8s ease-in-out infinite}
@keyframes ${X}-bl{0%,100%{opacity:.55}50%{opacity:1}}
@media (prefers-reduced-motion:reduce){*{animation:none!important}}
`;

function Heart({ h, depth }: { h: ReturnType<typeof flock>[number]; depth: Depth }) {
  return (
    <g transform={`translate(${f(h.x)} ${f(h.y)})`}>
      <g
        className={h.rise}
        style={{ animationDuration: `${h.dur}s`, animationDelay: `${h.delay}s` }}
      >
        <g
          className={`${X}-sw`}
          style={{ animationDuration: `${h.sway}s`, animationDelay: `${h.swayDelay}s` }}
        >
          <g
            transform={`rotate(${f(h.tilt)}) scale(${f(h.s)})`}
            opacity={DEPTH[depth].o}
          >
            <use href={`#${X}-${depth}`} />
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
        preserveAspectRatio="xMidYMid slice"
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          <path id={`${X}-h`} d={HEART} />
          {/* Candy gloss: light from the top left, deep rose at the tip. */}
          <radialGradient
            id={`${X}-candy`}
            cx="-0.35"
            cy="-0.45"
            r="1.7"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0" stopColor="#ffe6ef" />
            <stop offset="0.35" stopColor="#ff9cc0" />
            <stop offset="0.75" stopColor="#f2558c" />
            <stop offset="1" stopColor="#c42a64" />
          </radialGradient>
          <radialGradient id={`${X}-glow`}>
            <stop offset="0" stopColor="#ff7aa8" stopOpacity="0.5" />
            <stop offset="0.5" stopColor="#ff9cc0" stopOpacity="0.18" />
            <stop offset="1" stopColor="#ff9cc0" stopOpacity="0" />
          </radialGradient>
          <linearGradient id={`${X}-blush`} x1="0" y1="1" x2="0" y2="0">
            <stop offset="0" stopColor="#ff6f9f" stopOpacity="0.34" />
            <stop offset="0.5" stopColor="#ff9cc0" stopOpacity="0.1" />
            <stop offset="1" stopColor="#ff9cc0" stopOpacity="0" />
          </linearGradient>
          <g id={`${X}-far`}>
            <use href={`#${X}-h`} fill="#ffa8c9" />
          </g>
          <g id={`${X}-mid`}>
            <use href={`#${X}-h`} fill={`url(#${X}-candy)`} />
            <ellipse
              cx="-0.48"
              cy="-0.42"
              rx="0.22"
              ry="0.13"
              transform="rotate(-38 -.48 -.42)"
              fill="#ffffff"
              opacity="0.75"
            />
          </g>
          <g id={`${X}-near`}>
            <circle r="2.1" fill={`url(#${X}-glow)`} />
            <use
              href={`#${X}-h`}
              fill={`url(#${X}-candy)`}
              stroke="#ffd6e6"
              strokeOpacity="0.7"
              strokeWidth="0.05"
            />
            <path
              d="M-.78,-.3C-.8,-.62 -.56,-.76 -.34,-.72"
              fill="none"
              stroke="#ffffff"
              strokeOpacity="0.85"
              strokeWidth="0.12"
              strokeLinecap="round"
            />
            <circle cx="0.46" cy="-0.5" r="0.08" fill="#ffffff" opacity="0.7" />
          </g>
        </defs>

        {/* A warm blush where the hearts come from. */}
        <rect
          className={`${X}-bl`}
          x="0"
          y={H - 240}
          width={W}
          height="240"
          fill={`url(#${X}-blush)`}
        />

        {FAR.map((h, i) => (
          <Heart key={`f${i}`} h={h} depth="far" />
        ))}
        {GLINTS.map((g, i) => (
          <g key={`g${i}`} transform={`translate(${f(g.x)} ${f(g.y)})`}>
            <g
              className={g.rise}
              style={{ animationDuration: `${g.dur}s`, animationDelay: `${g.delay}s` }}
            >
              <g transform={`scale(${f(g.s)})`}>
                <path
                  className={`${X}-tw`}
                  d={STAR}
                  fill="#ffffff"
                  style={{ animationDelay: `${(-i * 0.37).toFixed(2)}s` }}
                />
              </g>
            </g>
          </g>
        ))}
        {MID.map((h, i) => (
          <Heart key={`m${i}`} h={h} depth="mid" />
        ))}
        {NEAR.map((h, i) => (
          <Heart key={`n${i}`} h={h} depth="near" />
        ))}
      </svg>
    </div>
  );
}
