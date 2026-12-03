/**
 * Lava Cracks: the card set in a frame of cooling basalt that has split
 * open, with the magma underneath bleeding in over the card's edges
 * (2026-12-02).
 *
 * The founder: "Lava Cracks needs a new pass. I want it to be similar to
 * the Ice one where it bleeds into the card." So it is drawn the way
 * Ice is - OVER the CSS edge and the rim of the card:
 *
 * - a thick band of black crust plates, each its own char, with molten
 *   rock glowing through every seam between them and a wave of heat
 *   running round the frame through those seams;
 * - a molten lip along the band's inner edge where the magma oozes out
 *   onto the card;
 * - glowing cracks creeping in from the frame over the card's edges,
 *   heaviest at the bottom corners, each a tapered fissure with a white
 *   hot core and magma pulsing inward along it;
 * - molten drips hanging from the top edge, stretching and letting go;
 * - a river of lava along the bottom with crust floating on it,
 *   bubbles bursting and heat haze rising off it;
 * - embers lifting off the edges and flares catching on the corners;
 * - a red heat inside the band, falling off into the card, breathing.
 *
 * The middle of the card is left alone: everything here lives in the
 * band, the corners and a short way in from the edges.
 *
 * GEOMETRY: a 630x880 box (the card's own 63:88) with
 * preserveAspectRatio "none" and no width or height, so the film,
 * drawn with object-fit `fill`, lays it exactly over any card. It is
 * clipped to the card's corners by the layer it sits in.
 *
 * Built by `npm run cosmetics:svg` into public/cosmetics/border-lava-cracks.svg;
 * tests/unit/launch-art.test.ts rebuilds it and fails if the two drift.
 */
const W = 630,
  H = 880,
  /* The band's depth into the card. */
  B = 28;

let seed = 11;
function rnd() {
  seed = (seed * 16807) % 2147483647;
  return (seed - 1) / 2147483646;
}
const between = (a: number, b: number) => a + rnd() * (b - a);
const f = (n: number) => Number(n.toFixed(1)).toString();
type P = [number, number];
const pt = ([x, y]: P) => `${f(x)},${f(y)}`;

/**
 * A point `s` along the perimeter of a rounded rectangle inset by `d`
 * with corner radius `rr`, clockwise from the top-left corner's end.
 */
function perimeter(s: number, d: number, rr: number): P {
  const w = W - 2 * d - 2 * rr,
    h = H - 2 * d - 2 * rr,
    arc = (Math.PI / 2) * rr;
  const total = 2 * w + 2 * h + 4 * arc;
  let t = ((s % total) + total) % total;
  const corner = (cx: number, cy: number, from: number, u: number): P => {
    const a = from + (u / arc) * (Math.PI / 2);
    return [cx + rr * Math.cos(a), cy + rr * Math.sin(a)];
  };
  if (t < w) return [d + rr + t, d];
  t -= w;
  if (t < arc) return corner(W - d - rr, d + rr, -Math.PI / 2, t);
  t -= arc;
  if (t < h) return [W - d, d + rr + t];
  t -= h;
  if (t < arc) return corner(W - d - rr, H - d - rr, 0, t);
  t -= arc;
  if (t < w) return [W - d - rr - t, H - d];
  t -= w;
  if (t < arc) return corner(d + rr, H - d - rr, Math.PI / 2, t);
  t -= arc;
  if (t < h) return [d, H - d - rr - t];
  t -= h;
  return corner(d + rr, d + rr, Math.PI, t);
}
const PERIM = (d: number, rr: number) =>
  2 * (W - 2 * d - 2 * rr) + 2 * (H - 2 * d - 2 * rr) + 2 * Math.PI * rr;
const ring = (d: number, rr: number, n = 160) =>
  `M${pt(perimeter(0, d, rr))}` +
  Array.from(
    { length: n },
    (_, i) => `L${pt(perimeter((i / n) * PERIM(d, rr), d, rr))}`,
  ).join("") +
  "Z";

/* ---- The band: crust plates between a straight outside and a jagged inside. */

const STEPS = 132;
const outerLen = PERIM(-6, 50);
const innerLen = PERIM(B, 30);
const outer = Array.from({ length: STEPS }, (_, i) =>
  perimeter((i / STEPS) * outerLen, -6, 50),
);
const inner = Array.from({ length: STEPS }, (_, i) => {
  const jut = i % 3 === 0 ? between(2, 7) : between(-3, 2);
  return perimeter((i / STEPS) * innerLen, B + jut, 30);
});
const innerEdge = `M${inner.map(pt).join("L")}Z`;
const band = ring(-8, 50) + innerEdge;

const lerp = (a: P, b: P, t: number): P => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
];

/** Pull a polygon in towards its middle, so a seam of magma shows round it. */
function shrink(poly: P[], gap: number): string {
  const cx = poly.reduce((s, p) => s + p[0], 0) / poly.length,
    cy = poly.reduce((s, p) => s + p[1], 0) / poly.length;
  return (
    "M" +
    poly
      .map(([x, y]) => {
        const dx = x - cx,
          dy = y - cy,
          len = Math.hypot(dx, dy) || 1;
        const k = Math.max(0, 1 - gap / len);
        return pt([cx + dx * k, cy + dy * k]);
      })
      .join("L") +
    "Z"
  );
}

/* Three chars of crust, each darkest in the middle and warming to its
   rim, where the magma underneath heats it. */
const CRUST = ["url(#lv-c0)", "url(#lv-c1)", "url(#lv-c2)"];
const plates: { d: string; c: string; hot: boolean }[] = [];
for (let i = 0; i < STEPS;) {
  const k = Math.min(STEPS - i, 1 + Math.floor(rnd() * 3));
  const j = (i + k) % STEPS;
  const outs: P[] = [];
  const ins: P[] = [];
  for (let s = i; s <= i + k; s++) {
    outs.push(outer[s % STEPS]);
    ins.push(inner[s % STEPS]);
  }
  /* Fill the gap the last outer step leaves before wrapping. */
  if (j === 0) outs[outs.length - 1] = outer[0];
  const split = rnd() < 0.45;
  if (split) {
    /* Broken across the band as well as along it. */
    const t = between(0.38, 0.6);
    const mid = outs.map((o, n) => lerp(o, ins[n], t + between(-0.08, 0.08)));
    plates.push({
      d: shrink([...outs, ...mid.slice().reverse()], 2.8),
      c: CRUST[Math.floor(rnd() * CRUST.length)],
      hot: rnd() < 0.12,
    });
    plates.push({
      d: shrink([...mid, ...ins.slice().reverse()], 2.8),
      c: CRUST[Math.floor(rnd() * CRUST.length)],
      hot: rnd() < 0.18,
    });
  } else {
    plates.push({
      d: shrink([...outs, ...ins.slice().reverse()], 3),
      c: CRUST[Math.floor(rnd() * CRUST.length)],
      hot: rnd() < 0.15,
    });
  }
  i += k;
}
const coldPlates = plates.filter((p) => !p.hot);
const hotPlates = plates.filter((p) => p.hot);

/* ---- Cracks creeping in from the frame. ---------------------------- */

type Fissure = { pts: P[]; w: number[] };

/** A jagged fissure from (x, y), tapering, throwing off smaller ones. */
function fissure(
  x: number,
  y: number,
  angle: number,
  len: number,
  width: number,
  out: Fissure[],
  depth: number,
) {
  const pts: P[] = [[x, y]];
  const ws: number[] = [width];
  let a = angle,
    travelled = 0,
    px = x,
    py = y;
  while (travelled < len) {
    const step = between(9, 17);
    /* Zig and zag about its heading, the way rock splits. */
    a = angle + (a > angle ? -1 : 1) * between(4, 22);
    const r = (a * Math.PI) / 180;
    px += Math.cos(r) * step;
    py += Math.sin(r) * step;
    travelled += step;
    pts.push([px, py]);
    const t = Math.min(1, travelled / len);
    ws.push(Math.max(0.25, width * Math.pow(1 - t, 0.85)));
  }
  ws[ws.length - 1] = 0;
  out.push({ pts, w: ws });
  if (depth === 0) return;
  const branches = depth > 1 ? 2 : 1;
  for (let b = 0; b < branches; b++) {
    const at = 1 + Math.floor(between(0.15, 0.7) * (pts.length - 2));
    const side = rnd() < 0.5 ? -1 : 1;
    fissure(
      pts[at][0],
      pts[at][1],
      angle + side * between(30, 60),
      len * between(0.3, 0.5) * (1 - at / pts.length + 0.3),
      ws[at] * 0.7,
      out,
      depth - 1,
    );
  }
}

/** A fissure as a filled, tapered outline `scale` times its width. */
function outline({ pts, w }: Fissure, scale: number, extra: number): string {
  const left: P[] = [],
    right: P[] = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[Math.max(0, i - 1)],
      b = pts[Math.min(pts.length - 1, i + 1)];
    const dx = b[0] - a[0],
      dy = b[1] - a[1],
      len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len,
      ny = dx / len;
    const half = (w[i] * scale + (w[i] > 0 ? extra : extra * 0.3)) / 2;
    left.push([pts[i][0] + nx * half, pts[i][1] + ny * half]);
    right.push([pts[i][0] - nx * half, pts[i][1] - ny * half]);
  }
  return `M${[...left, ...right.reverse()].map(pt).join("L")}Z`;
}

const CRACKS: [number, number, number, number, number, number][] = [
  /* x, y, angle, length, width, branching */
  [B - 4, H - B + 4, -46, 150, 14, 2],
  [112, H - B + 2, -84, 104, 10, 2],
  [B - 2, H - 168, -8, 92, 9, 1],
  [W - B + 4, H - B + 4, -134, 140, 14, 2],
  [W - 138, H - B + 2, -98, 96, 10, 2],
  [W - B + 2, H - 200, 186, 84, 8.5, 1],
  [B - 4, B - 4, 44, 104, 11, 2],
  [B - 2, 218, 6, 70, 7.5, 1],
  [W - B + 4, B - 4, 136, 96, 11, 2],
  [W - B + 2, 316, 174, 66, 7.5, 1],
  [B - 2, 486, -4, 78, 8, 1],
  [W - B + 2, 572, 182, 74, 8, 1],
  [318, B - 2, 94, 54, 7, 1],
  [336, H - B + 2, -91, 86, 9.5, 1],
];
const fissures: Fissure[] = [];
for (const [x, y, a, len, w, depth] of CRACKS)
  fissure(x, y, a, len, w, fissures, depth);
const crackGlow = fissures.map((c) => outline(c, 2.6, 10)).join("");
const crackHalo = fissures.map((c) => outline(c, 1.6, 4)).join("");
const crackMolten = fissures.map((c) => outline(c, 1, 0.8)).join("");
const crackCore = fissures.map((c) => outline(c, 0.42, 0)).join("");
/* Centre lines, frame first, so a dash run along them flows inward. */
const crackFlow = fissures
  .filter((c) => c.w[0] > 3)
  .map((c) => `M${c.pts.map(pt).join("L")}`)
  .join("");

/* ---- Drips hanging from the top edge. ------------------------------ */

const DRIPS = [
  { x: 74, len: 38, w: 15 },
  { x: 132, len: 22, w: 10 },
  { x: 188, len: 62, w: 18 },
  { x: 262, len: 28, w: 12 },
  { x: 404, len: 48, w: 15 },
  { x: 468, len: 20, w: 9 },
  { x: 532, len: 70, w: 19 },
];
const drips = DRIPS.map(({ x, len, w }) => {
  const top = B - 8,
    tip = top + len,
    hw = w / 2,
    bulb = hw * 0.62;
  return {
    d:
      `M${f(x - hw)},${f(top)}` +
      `C${f(x - hw * 0.5)},${f(top + len * 0.35)} ${f(x - bulb * 0.5)},${f(tip - bulb * 2.2)} ${f(x - bulb)},${f(tip - bulb)}` +
      `A${f(bulb)},${f(bulb)} 0 1 0 ${f(x + bulb)},${f(tip - bulb)}` +
      `C${f(x + bulb * 0.5)},${f(tip - bulb * 2.2)} ${f(x + hw * 0.5)},${f(top + len * 0.35)} ${f(x + hw)},${f(top)}Z`,
    tip: [x, tip] as P,
    bulb,
  };
});

/* ---- The river along the bottom. ---------------------------------- */

const RIVER_TOP = H - B - 6;
const RIVER_STEP = 22;
const river =
  `M-10,${H + 10}L-10,${RIVER_TOP}` +
  Array.from({ length: Math.ceil((W + 20) / RIVER_STEP) }, (_, i) => {
    const x = -10 + (i + 1) * RIVER_STEP;
    return `Q${f(x - RIVER_STEP / 2)},${f(RIVER_TOP - between(4, 12))} ${f(x)},${f(RIVER_TOP + between(-2, 4))}`;
  }).join("") +
  `L${W + 10},${H + 10}Z`;
/* Crust riding on it. */
const RAFTS = [58, 236, 410, 552].map((x, k) => {
  const y = H - between(6, 16),
    rw = between(16, 26),
    rh = between(5, 7);
  const poly: P[] = Array.from({ length: 7 }, (_, i) => {
    const a = (i / 7) * Math.PI * 2;
    const j = between(0.7, 1.1);
    return [x + Math.cos(a) * rw * j, y + Math.sin(a) * rh * j];
  });
  return { d: shrink(poly, 0), delay: `${(-k * 2.3).toFixed(1)}s` };
});
/* Bright streaks of flow on the surface. */
const STREAKS = Array.from({ length: 9 }, (_, i) => {
  const x = i * 78 - 40 + between(-10, 10),
    y = H - between(4, 20),
    l = between(30, 60);
  return `M${f(x)},${f(y)}q${f(l / 2)},${f(between(-5, 5))} ${f(l)},0`;
}).join("");
const BUBBLES = [
  { x: 96, y: H - 18, r: 6 },
  { x: 214, y: H - 14, r: 4.5 },
  { x: 322, y: H - 20, r: 5.5 },
  { x: 438, y: H - 15, r: 4 },
  { x: 556, y: H - 19, r: 6.5 },
].map((b, k) => ({ ...b, delay: `${(-k * 0.97).toFixed(2)}s` }));

/* ---- Embers, haze and flares. -------------------------------------- */

const EMBERS = [
  ...Array.from({ length: 10 }, () => ({
    x: between(20, W - 20),
    y: H - between(16, 34),
  })),
  ...Array.from({ length: 5 }, () => ({ x: between(8, 46), y: between(420, H - 60) })),
  ...Array.from({ length: 5 }, () => ({
    x: W - between(8, 46),
    y: between(420, H - 60),
  })),
  ...Array.from({ length: 3 }, () => ({ x: between(20, 70), y: between(60, 300) })),
  ...Array.from({ length: 3 }, () => ({ x: W - between(20, 70), y: between(60, 300) })),
].map((e, k) => ({
  ...e,
  r: f(between(1.4, 3.2)),
  kind: k % 3,
  dur: `${f(between(3.2, 5.6))}s`,
  delay: `${f(-between(0, 5.6))}s`,
}));

const HAZE = Array.from({ length: 11 }, (_, i) => {
  const side = i < 7 ? "bottom" : i < 9 ? "left" : "right";
  const x =
    side === "bottom"
      ? 30 + i * 92
      : side === "left"
        ? 18 + (i - 7) * 24
        : W - 18 - (i - 9) * 24;
  const y = side === "bottom" ? H - 24 : H - 120 - (i % 2) * 140;
  return {
    d: `M${f(x)},${f(y)}q7,-14 0,-28q-7,-14 0,-28q7,-14 0,-28`,
    delay: `${f(-i * 0.71)}s`,
  };
});

const FLARES = [
  { x: 34, y: 36, s: 1.3 },
  { x: W - 30, y: 34, s: 1 },
  { x: W - 38, y: H - 40, s: 1.5 },
  { x: 32, y: H - 44, s: 1.4 },
  { x: 10, y: H * 0.36, s: 0.9 },
  { x: W - 12, y: H * 0.55, s: 1 },
  { x: W * 0.52, y: 12, s: 0.8 },
  { x: drips[6].tip[0], y: drips[6].tip[1] - 3, s: 0.8 },
].map((g, k) => ({ ...g, delay: `${(-k * 1.13).toFixed(2)}s` }));

const CSS = `
.heat{animation:heat 3.2s ease-in-out infinite}
@keyframes heat{0%,100%{opacity:.7}50%{opacity:1}}
.cg{animation:cg 2.6s ease-in-out infinite}
@keyframes cg{0%,100%{opacity:.55}45%{opacity:1}60%{opacity:.8}}
.cc{animation:cc 1.7s ease-in-out infinite}
@keyframes cc{0%,100%{opacity:.75}50%{opacity:1}}
.flow{stroke-dasharray:10 26;animation:flow 1.6s linear infinite}
@keyframes flow{to{stroke-dashoffset:-36}}
.wave{stroke-dasharray:150 300;animation:wave 5s linear infinite}
@keyframes wave{to{stroke-dashoffset:-450}}
.wave2{stroke-dasharray:60 520;animation:wave 3.4s linear infinite reverse}
.hot{animation:hot 2.2s ease-in-out infinite}
@keyframes hot{0%,100%{opacity:.35}50%{opacity:.9}}
.drip{transform-box:fill-box;transform-origin:50% 0;animation:drip 4.2s ease-in-out infinite}
@keyframes drip{0%,100%{transform:scaleY(.86)}55%{transform:scaleY(1.12)}}
.drop{transform-box:fill-box;transform-origin:50% 0;animation:drop 4.2s ease-in infinite}
@keyframes drop{0%,50%{transform:translateY(0) scale(.3);opacity:0}58%{transform:translateY(0) scale(1);opacity:1}100%{transform:translateY(110px) scale(.6);opacity:0}}
.riv{animation:riv 6s linear infinite}
@keyframes riv{0%{transform:translateX(-60px);opacity:0}20%,80%{opacity:.9}100%{transform:translateX(60px);opacity:0}}
.raft{animation:raft 9s ease-in-out infinite alternate}
@keyframes raft{0%{transform:translateX(-14px)}100%{transform:translateX(14px)}}
.bub{transform-box:fill-box;transform-origin:50% 50%;animation:bub 4.9s ease-out infinite}
@keyframes bub{0%,70%{transform:scale(0);opacity:0}82%{transform:scale(1);opacity:1}88%{transform:scale(1.35);opacity:0}100%{transform:scale(1.35);opacity:0}}
.em{animation-timing-function:ease-out;animation-iteration-count:infinite}
.e0{animation-name:e0}.e1{animation-name:e1}.e2{animation-name:e2}
@keyframes e0{0%{transform:translate(0,0) scale(1);opacity:0}12%{opacity:1}100%{transform:translate(-22px,-150px) scale(.3);opacity:0}}
@keyframes e1{0%{transform:translate(0,0) scale(1);opacity:0}12%{opacity:1}100%{transform:translate(16px,-190px) scale(.3);opacity:0}}
@keyframes e2{0%{transform:translate(0,0) scale(1);opacity:0}12%{opacity:1}100%{transform:translate(-6px,-120px) scale(.4);opacity:0}}
.hz{animation:hz 3.6s ease-in infinite}
@keyframes hz{0%{transform:translate(0,0);opacity:0}30%{opacity:.5}100%{transform:translate(6px,-70px);opacity:0}}
.fl{animation:fl 4.4s ease-in-out infinite;transform-box:fill-box;transform-origin:50% 50%}
@keyframes fl{0%,60%,100%{opacity:0;transform:scale(.2) rotate(0deg)}70%{opacity:1;transform:scale(1) rotate(30deg)}84%{opacity:0;transform:scale(.3) rotate(70deg)}}
@media (prefers-reduced-motion:reduce){*{animation:none!important}}
`;

const STAR = "M0,-11L1.6,-1.6L11,0L1.6,1.6L0,11L-1.6,1.6L-11,0L-1.6,-1.6Z";
const MID = ring(B / 2 - 2, 42);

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
          {/* Heat inside the band, falling off into the card. */}
          <linearGradient id="lv-gt" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#ff5a14" stopOpacity="0.38" />
            <stop offset="1" stopColor="#ff2a00" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="lv-gb" x1="0" y1="1" x2="0" y2="0">
            <stop offset="0" stopColor="#ff7a1a" stopOpacity="0.55" />
            <stop offset="0.4" stopColor="#ff3a06" stopOpacity="0.16" />
            <stop offset="1" stopColor="#ff2a00" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="lv-gl" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#ff5a14" stopOpacity="0.5" />
            <stop offset="1" stopColor="#ff2a00" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="lv-gr" x1="1" y1="0" x2="0" y2="0">
            <stop offset="0" stopColor="#ff5a14" stopOpacity="0.5" />
            <stop offset="1" stopColor="#ff2a00" stopOpacity="0" />
          </linearGradient>
          <radialGradient id="lv-pool">
            <stop offset="0" stopColor="#ff8a1f" stopOpacity="0.45" />
            <stop offset="0.5" stopColor="#ff3d00" stopOpacity="0.14" />
            <stop offset="1" stopColor="#ff3d00" stopOpacity="0" />
          </radialGradient>
          {/* Char on the crust: light from the top left, heat from below. */}
          <linearGradient id="lv-sheen" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#8a6a5c" stopOpacity="0.35" />
            <stop offset="0.35" stopColor="#8a6a5c" stopOpacity="0.04" />
            <stop offset="0.75" stopColor="#ff4a10" stopOpacity="0.08" />
            <stop offset="1" stopColor="#ff5a14" stopOpacity="0.3" />
          </linearGradient>
          <linearGradient id="lv-drip" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#3a1208" />
            <stop offset="0.3" stopColor="#c2300a" />
            <stop offset="0.7" stopColor="#ff7a1a" />
            <stop offset="1" stopColor="#ffe08a" />
          </linearGradient>
          <linearGradient id="lv-river" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#fff0b8" />
            <stop offset="0.12" stopColor="#ffb340" />
            <stop offset="0.45" stopColor="#ff6a14" />
            <stop offset="1" stopColor="#c8300a" />
          </linearGradient>
          <radialGradient id="lv-c0">
            <stop offset="0.35" stopColor="#140705" />
            <stop offset="0.8" stopColor="#2a0f08" />
            <stop offset="1" stopColor="#6a1e08" />
          </radialGradient>
          <radialGradient id="lv-c1">
            <stop offset="0.3" stopColor="#1e0c08" />
            <stop offset="0.78" stopColor="#33140b" />
            <stop offset="1" stopColor="#8a2a0a" />
          </radialGradient>
          <radialGradient id="lv-c2">
            <stop offset="0.4" stopColor="#0f0605" />
            <stop offset="0.85" stopColor="#24100b" />
            <stop offset="1" stopColor="#5a1a08" />
          </radialGradient>
          <radialGradient id="lv-hot">
            <stop offset="0" stopColor="#3a1008" />
            <stop offset="0.6" stopColor="#8a2208" />
            <stop offset="1" stopColor="#e0480c" />
          </radialGradient>
          <clipPath id="lv-band">
            <path d={band} clipRule="evenodd" />
          </clipPath>
          <clipPath id="lv-riv">
            <path d={river} />
          </clipPath>
        </defs>

        {/* Heat inside the band, and pools of it in the corners. */}
        <g className="heat">
          <rect x="0" y={B} width={W} height="90" fill="url(#lv-gt)" />
          <rect x="0" y={H - B - 120} width={W} height="120" fill="url(#lv-gb)" />
          <rect x={B} y="0" width="64" height={H} fill="url(#lv-gl)" />
          <rect x={W - B - 64} y="0" width="64" height={H} fill="url(#lv-gr)" />
          <ellipse cx="20" cy={H - 20} rx="190" ry="190" fill="url(#lv-pool)" />
          <ellipse cx={W - 20} cy={H - 20} rx="180" ry="180" fill="url(#lv-pool)" />
          <ellipse cx="20" cy="20" rx="120" ry="120" fill="url(#lv-pool)" />
          <ellipse cx={W - 20} cy="20" rx="110" ry="110" fill="url(#lv-pool)" />
        </g>

        {/* Cracks creeping in over the card: a wide glow, a halo, the
            molten body, its white hot core, and magma pulsing inward. */}
        <g className="cg">
          <path d={crackGlow} fill="#ff2a00" opacity="0.16" />
          <path d={crackHalo} fill="#ff4a0a" opacity="0.38" />
        </g>
        <path d={crackMolten} fill="#ff7a1a" />
        <path d={crackCore} className="cc" fill="#fff0b0" />
        <path
          d={crackFlow}
          className="flow"
          fill="none"
          stroke="#fffbe6"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          opacity="0.9"
        />

        {/* Magma under the band, showing through every seam. */}
        <path d={band} fillRule="evenodd" fill="#ff5208" />
        <g clipPath="url(#lv-band)">
          <path
            d={MID}
            className="wave"
            fill="none"
            stroke="#ffc94a"
            strokeWidth={B + 20}
          />
          <path
            d={MID}
            className="wave2"
            fill="none"
            stroke="#fff4c8"
            strokeWidth={B + 20}
          />
        </g>

        {/* The crust. */}
        {coldPlates.map((plate, i) => (
          <path key={i} d={plate.d} fill={plate.c} />
        ))}
        <g className="hot">
          {hotPlates.map((plate, i) => (
            <path key={i} d={plate.d} fill="url(#lv-hot)" />
          ))}
        </g>
        <path d={band} fillRule="evenodd" fill="url(#lv-sheen)" />

        {/* The molten lip where it oozes onto the card. */}
        <path
          d={innerEdge}
          className="cg"
          fill="none"
          stroke="#ff3a06"
          strokeOpacity="0.45"
          strokeWidth="11"
          strokeLinejoin="round"
        />
        <path
          d={innerEdge}
          fill="none"
          stroke="#ff8a1f"
          strokeWidth="4"
          strokeLinejoin="round"
        />
        <path
          d={innerEdge}
          className="cc"
          fill="none"
          stroke="#ffe7a0"
          strokeWidth="1.4"
          strokeLinejoin="round"
        />

        {/* Drips from the top, stretching, and the longest letting go. */}
        {drips.map((drip, i) => (
          <path
            key={i}
            d={drip.d}
            className="drip"
            style={{ animationDelay: `${f(-i * 0.61)}s` }}
            fill="url(#lv-drip)"
          />
        ))}
        {[2, 6, 4].map((k) => (
          <circle
            key={k}
            className="drop"
            style={{ animationDelay: `${f(-k * 0.61)}s` }}
            cx={f(drips[k].tip[0])}
            cy={f(drips[k].tip[1] - drips[k].bulb)}
            r={f(drips[k].bulb * 0.8)}
            fill="#ffd27a"
          />
        ))}

        {/* The river along the bottom. */}
        <path d={river} fill="url(#lv-river)" />
        <g clipPath="url(#lv-riv)">
          <path
            d={STREAKS}
            className="riv"
            fill="none"
            stroke="#fff4c8"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
          {RAFTS.map((raft, i) => (
            <path
              key={i}
              d={raft.d}
              className="raft"
              style={{ animationDelay: raft.delay }}
              fill="url(#lv-c1)"
              stroke="#ffb340"
              strokeWidth="1.2"
            />
          ))}
        </g>
        {BUBBLES.map((b, i) => (
          <circle
            key={i}
            className="bub"
            style={{ animationDelay: b.delay }}
            cx={b.x}
            cy={b.y}
            r={b.r}
            fill="none"
            stroke="#fff0b8"
            strokeWidth="2"
          />
        ))}

        {/* Heat haze rising off the edges. */}
        {HAZE.map((h, i) => (
          <path
            key={i}
            d={h.d}
            className="hz"
            style={{ animationDelay: h.delay }}
            fill="none"
            stroke="#ffb066"
            strokeWidth="3"
            strokeLinecap="round"
          />
        ))}

        {/* Embers lifting off. */}
        {EMBERS.map((e, i) => (
          <g key={i} transform={`translate(${f(e.x)} ${f(e.y)})`}>
            <g
              className={`em e${e.kind}`}
              style={{ animationDuration: e.dur, animationDelay: e.delay }}
            >
              <circle r={f(Number(e.r) * 2.6)} fill="#ff5a14" opacity="0.35" />
              <circle r={e.r} fill="#ffd27a" />
            </g>
          </g>
        ))}

        {FLARES.map((g, i) => (
          <g key={i} transform={`translate(${f(g.x)} ${f(g.y)}) scale(${g.s})`}>
            <path
              className="fl"
              d={STAR}
              fill="#fff2c4"
              style={{ animationDelay: g.delay }}
            />
          </g>
        ))}
      </svg>
    </div>
  );
}
