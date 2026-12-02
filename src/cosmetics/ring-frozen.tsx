/**
 * Frozen: the picture is frozen solid.
 *
 * A Discord-style avatar decoration rather than a band. A faceted crust
 * of ice grows round the picture's rim, with clusters of jagged shards
 * breaking out of it - the big ones low on the left and high on the
 * right, the way frost never grows evenly - and a few shards jutting in
 * over the picture's edge. White rime feathers creep onto the rim, light
 * runs slowly round the facets, glints catch and twinkle on the shard
 * tips, and a couple of snowflakes drift past.
 *
 * Built by `npm run cosmetics:svg` into public/cosmetics/ring-frozen.svg,
 * which is what ships; tests/unit/figma-tsx.test.ts rebuilds it and fails
 * if the two drift.
 *
 * Geometry is the profile-border convention: a 400x400 box, the picture
 * filling the middle out to radius 148. This is a WRAP ring
 * (src/lib/players/wrap-rings.ts): it is allowed onto the picture's
 * outer rim, and only that. Nothing is drawn inside radius WRAP_HOLE,
 * and the drawing masks itself there too, so a phone (which has no CSS
 * mask) gets the same promise as the website.
 */
const CX = 200,
  CY = 200,
  WRAP_HOLE = 119;

function sr(n: number) {
  return Math.abs(Math.sin(n * 57.3 + 19.1) * 43758.5453) % 1;
}

function f(n: number) {
  return Number(n.toFixed(1)).toString();
}

function at(angleDeg: number, r: number): [number, number] {
  const a = (angleDeg * Math.PI) / 180;
  return [CX + r * Math.cos(a), CY + r * Math.sin(a)];
}

function pt([x, y]: [number, number]) {
  return `${f(x)},${f(y)}`;
}

/** How much frost has built up at this angle: heaviest bottom-left and top-right. */
function build(angleDeg: number) {
  const near = (centre: number, spread: number) => {
    let d = Math.abs(((angleDeg - centre + 540) % 360) - 180);
    d = Math.min(d, 360 - d);
    return Math.max(0, 1 - d / spread);
  };
  return Math.max(near(135, 55), near(-45, 50) * 0.85, near(200, 30) * 0.35);
}

/* ---- The crust: a ring of hard facets on the rim. -------------------- */

const STEPS = 60;
const inner = Array.from({ length: STEPS }, (_, i) => {
  const angle = (360 * i) / STEPS;
  return at(angle, 141 - sr(i * 3) * 4 - build(angle) * 7);
});
const outer = Array.from({ length: STEPS }, (_, i) => {
  const angle = (360 * (i + 0.5)) / STEPS;
  /* Every other point juts: a jagged crust, not a smooth band. */
  const jut = i % 2 ? 6 + sr(i * 5 + 1) * 7 : sr(i * 5 + 1) * 3;
  return at(angle, 151 + jut + build(angle) * 10);
});
const ICE = [
  "#eaf8ff",
  "#b9e2fb",
  "#8ccdf3",
  "#ffffff",
  "#6db7e8",
  "#cdeeff",
  "#3f8fcf",
  "#5aa7de",
  "#a7dbf8",
];
const facets = Array.from({ length: STEPS }, (_, i) => {
  const next = (i + 1) % STEPS;
  return [
    {
      d: `M${pt(inner[i])}L${pt(outer[i])}L${pt(inner[next])}Z`,
      c: ICE[Math.floor(sr(i * 7 + 2) * ICE.length)],
    },
    {
      d: `M${pt(outer[i])}L${pt(outer[next])}L${pt(inner[next])}Z`,
      c: ICE[Math.floor(sr(i * 11 + 3) * ICE.length)],
    },
  ];
}).flat();
const crustOutline =
  `M${pt(outer[0])}` +
  outer
    .slice(1)
    .map((p) => `L${pt(p)}`)
    .join("") +
  "Z" +
  `M${pt(inner[0])}` +
  [...inner]
    .reverse()
    .map((p) => `L${pt(p)}`)
    .join("") +
  "Z";

/* ---- Shards: hexagonal crystals with a light face and a dark face. --- */

interface Shard {
  t: string;
  light: string;
  dark: string;
  ridge: string;
  tip: [number, number];
  delay: string;
}

function shard(
  angleDeg: number,
  root: number,
  wanted: number,
  w: number,
  tilt: number,
  i: number,
): Shard {
  const [x, y] = at(angleDeg, root);
  const hw = w / 2;
  /* Long shards only where the box has room for them: the corners. */
  const rotRad = ((angleDeg + 90 + tilt) * Math.PI) / 180;
  const inside = (l: number) => {
    const tx = x + l * Math.sin(rotRad),
      ty = y - l * Math.cos(rotRad);
    return tx > 6 && tx < 394 && ty > 6 && ty < 394;
  };
  let len = wanted;
  while (len > 8 && !inside(len)) len -= 1;
  const shoulder = -len * (0.62 + sr(i * 13) * 0.14);
  const rot = angleDeg + 90 + tilt;
  const a = (rot * Math.PI) / 180;
  return {
    t: `translate(${f(x)} ${f(y)}) rotate(${f(rot)})`,
    light: `M${f(-hw)},2L${f(-hw)},${f(shoulder)}L0,${f(-len)}L0,2Z`,
    dark: `M0,2L0,${f(-len)}L${f(hw)},${f(shoulder * 1.04)}L${f(hw)},2Z`,
    ridge: `M0,0L0,${f(-len)}`,
    /* Where the tip lands in the drawing, for its glint. */
    tip: [x + len * Math.sin(a), y - len * Math.cos(a)],
    delay: `${(-((angleDeg + 360) % 360) / 60).toFixed(2)}s`,
  };
}

const shards: Shard[] = [];
/* The two big clusters, fanned out like frost growing from one seed. */
const CLUSTERS = [
  { centre: 135, spread: 42, count: 9, len: 74 },
  { centre: -45, spread: 34, count: 7, len: 62 },
  { centre: 200, spread: 12, count: 3, len: 26 },
];
for (const [ci, cluster] of CLUSTERS.entries()) {
  for (let k = 0; k < cluster.count; k++) {
    const i = ci * 20 + k;
    const t = cluster.count === 1 ? 0 : k / (cluster.count - 1) - 0.5;
    const angle = cluster.centre + t * cluster.spread * 2 + (sr(i) - 0.5) * 6;
    const centreness = 1 - Math.abs(t) * 1.3;
    const len = cluster.len * (0.35 + centreness * 0.6 + sr(i + 1) * 0.2);
    const w = 7 + centreness * 9 + sr(i + 2) * 3;
    shards.push(shard(angle, 150, len, w, t * 40 + (sr(i + 3) - 0.5) * 14, i));
  }
}
/* Small ones scattered round the rest of the crust. */
const SCATTER = [-160, -130, -100, -78, -12, 12, 34, 58, 82, 98, 172, 244, 262, 284];
for (const [k, angle] of SCATTER.entries()) {
  const i = 100 + k;
  shards.push(
    shard(angle, 154, 12 + sr(i) * 12, 5 + sr(i + 1) * 4, (sr(i + 2) - 0.5) * 40, i),
  );
}

/* A few shards jutting in over the picture's edge. */
const INWARD = [
  { angle: 124, len: 30 },
  { angle: 150, len: 24 },
  { angle: -38, len: 27 },
  { angle: 178, len: 16 },
  { angle: 62, len: 15 },
];
const inward = INWARD.map(({ angle, len }, k) => {
  const i = 200 + k;
  const [x, y] = at(angle, 144);
  const w = 7 + sr(i) * 3;
  const tilt = (sr(i + 1) - 0.5) * 30;
  const hw = w / 2;
  const shoulder = -len * 0.66;
  return {
    t: `translate(${f(x)} ${f(y)}) rotate(${f(angle - 90 + tilt)})`,
    light: `M${f(-hw)},2L${f(-hw)},${f(shoulder)}L0,${f(-len)}L0,2Z`,
    dark: `M0,2L0,${f(-len)}L${f(hw)},${f(shoulder)}L${f(hw)},2Z`,
    ridge: `M0,0L0,${f(-len)}`,
  };
});

/* ---- Rime: white frost feathers creeping in over the rim. ------------ */

const rime = Array.from({ length: 44 }, (_, i) => {
  const angle = (360 * i) / 44 + (sr(i + 300) - 0.5) * 5;
  const len = 6 + sr(i + 310) * 6 + build(angle) * 10;
  const base = at(angle, 141);
  const tip = at(angle + (sr(i + 320) - 0.5) * 4, 141 - len);
  const mid = at(angle, 141 - len * 0.5);
  const l = at(angle - 3.2, 141 - len * 0.78);
  const r = at(angle + 3.2, 141 - len * 0.78);
  return `M${pt(base)}L${pt(tip)}M${pt(mid)}L${pt(l)}M${pt(mid)}L${pt(r)}`;
}).join("");

/* ---- Glints on the biggest tips, and drifting snow. ------------------ */

const glints = shards
  .map((s, i) => ({ s, i }))
  .filter(({ i }) => [2, 4, 6, 10, 12, 17, 21, 27].includes(i))
  .map(({ s }, k) => ({
    x: f(s.tip[0]),
    y: f(s.tip[1]),
    size: k % 3 === 0 ? 1.25 : 0.9,
    delay: `${(-k * 0.83).toFixed(2)}s`,
  }));

const FLAKES = [
  { angle: -112, r: 178, delay: "0s" },
  { angle: -60, r: 186, delay: "-4.5s" },
  { angle: 24, r: 182, delay: "-2.2s" },
];
const flakes = FLAKES.map(({ angle, r, delay }) => {
  const [x, y] = at(angle, r);
  return { x: f(x), y: f(y), delay };
});
const FLAKE = Array.from({ length: 3 }, (_, k) => {
  const a = (k * Math.PI) / 3;
  const dx = 4 * Math.cos(a),
    dy = 4 * Math.sin(a);
  return `M${f(-dx)},${f(-dy)}L${f(dx)},${f(dy)}`;
}).join("");

const CSS = `
.sh{animation:sh 6s ease-in-out infinite}
@keyframes sh{0%,100%{opacity:.25}12%{opacity:1}26%{opacity:.25}}
.gl{animation:gl 4.2s ease-in-out infinite;transform-box:fill-box;transform-origin:50% 50%}
@keyframes gl{0%,58%,100%{opacity:0;transform:scale(.2) rotate(0deg)}70%{opacity:1;transform:scale(1) rotate(45deg)}84%{opacity:0;transform:scale(.3) rotate(90deg)}}
.cold{animation:cold 5s ease-in-out infinite}
@keyframes cold{0%,100%{opacity:.75}50%{opacity:1}}
.sw{animation:sw 7s ease-in-out infinite}
@keyframes sw{0%,100%{opacity:.55}50%{opacity:.9}}
.fk{animation:fk 9s linear infinite}
@keyframes fk{0%{transform:translate(0,0) rotate(0deg);opacity:0}15%{opacity:.9}85%{opacity:.9}100%{transform:translate(-6px,26px) rotate(120deg);opacity:0}}
.fk path{transform-box:fill-box}
@media (prefers-reduced-motion:reduce){*{animation:none!important}}
`;

export default function App() {
  return (
    <div>
      <style>{CSS}</style>
      <svg
        width="400"
        height="400"
        viewBox="0 0 400 400"
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          <radialGradient
            id="fz-halo"
            gradientUnits="userSpaceOnUse"
            cx={CX}
            cy={CY}
            r="200"
          >
            <stop offset="0.62" stopColor="#8ccdf3" stopOpacity="0" />
            <stop offset="0.76" stopColor="#8ccdf3" stopOpacity="0.45" />
            <stop offset="0.9" stopColor="#3f8fcf" stopOpacity="0.16" />
            <stop offset="1" stopColor="#3f8fcf" stopOpacity="0" />
          </radialGradient>
          {/* Frosted rim: milky over the picture's edge, clear by the middle. */}
          <radialGradient
            id="fz-rime"
            gradientUnits="userSpaceOnUse"
            cx={CX}
            cy={CY}
            r="148"
          >
            <stop offset="0.8" stopColor="#eaf8ff" stopOpacity="0" />
            <stop offset="0.93" stopColor="#eaf8ff" stopOpacity="0.38" />
            <stop offset="1" stopColor="#ffffff" stopOpacity="0.6" />
          </radialGradient>
          <linearGradient id="fz-light" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#ffffff" />
            <stop offset="1" stopColor="#b9e2fb" />
          </linearGradient>
          <linearGradient id="fz-dark" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#8ccdf3" />
            <stop offset="1" stopColor="#2f73b5" />
          </linearGradient>
          <filter
            id="fz-glow"
            x="0"
            y="0"
            width="400"
            height="400"
            filterUnits="userSpaceOnUse"
          >
            <feGaussianBlur stdDeviation="3" result="b" />
            <feMerge>
              <feMergeNode in="b" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
          {/* The face stays a face: nothing inside the wrap hole, ever. */}
          <mask
            id="fz-hole"
            maskUnits="userSpaceOnUse"
            x="0"
            y="0"
            width="400"
            height="400"
          >
            <rect width="400" height="400" fill="#fff" />
            <circle cx={CX} cy={CY} r={WRAP_HOLE} fill="#000" />
          </mask>
        </defs>

        <g mask="url(#fz-hole)">
          <circle className="cold" cx={CX} cy={CY} r="200" fill="url(#fz-halo)" />
          <circle cx={CX} cy={CY} r="148" fill="url(#fz-rime)" />

          {/* Rime feathers on the picture's rim. */}
          <path
            className="sw"
            d={rime}
            fill="none"
            stroke="#ffffff"
            strokeWidth="1.3"
            strokeLinecap="round"
          />

          {/* Shards behind the crust grow out of it. */}
          <g filter="url(#fz-glow)">
            {shards.map((s, i) => (
              <g key={i} transform={s.t}>
                <path d={s.light} fill="url(#fz-light)" />
                <path d={s.dark} fill="url(#fz-dark)" />
                <path
                  className="sh"
                  d={s.ridge}
                  stroke="#ffffff"
                  strokeWidth="1"
                  style={{ animationDelay: s.delay }}
                />
              </g>
            ))}
          </g>

          {/* The crust. */}
          <g opacity="0.95">
            {facets.map((facet, i) => (
              <path key={i} d={facet.d} fill={facet.c} />
            ))}
          </g>
          <path
            d={crustOutline}
            fill="none"
            stroke="#ffffff"
            strokeWidth="1.2"
            strokeLinejoin="round"
            opacity="0.8"
          />

          {/* Shards jutting in over the picture's edge. */}
          {inward.map((s, i) => (
            <g key={i} transform={s.t} opacity="0.92">
              <path d={s.light} fill="url(#fz-light)" />
              <path d={s.dark} fill="url(#fz-dark)" />
              <path d={s.ridge} stroke="#ffffff" strokeWidth="1" />
            </g>
          ))}

          {glints.map((g, i) => (
            <g key={i} transform={`translate(${g.x} ${g.y}) scale(${g.size})`}>
              <path
                className="gl"
                d="M0,-9L1.4,-1.4L9,0L1.4,1.4L0,9L-1.4,1.4L-9,0L-1.4,-1.4Z"
                fill="#ffffff"
                style={{ animationDelay: g.delay }}
              />
            </g>
          ))}

          {flakes.map((flake, i) => (
            <g key={i} transform={`translate(${flake.x} ${flake.y})`}>
              <g className="fk" style={{ animationDelay: flake.delay }}>
                <path
                  d={FLAKE}
                  stroke="#eaf8ff"
                  strokeWidth="1.2"
                  strokeLinecap="round"
                />
              </g>
            </g>
          ))}
        </g>
      </svg>
    </div>
  );
}
