/**
 * Inferno: the picture is on fire.
 *
 * A Discord-style avatar decoration rather than a band. Flame tongues of
 * every height lick up and around the circle - tallest along the bottom
 * and the sides, shorter over the top - in four layers from deep crimson
 * through orange and yellow to a white-hot core at their roots. A few
 * licks curl IN over the picture's rim, and embers drift up off the top.
 * Every tongue flickers on its own clock, so nothing pulses in step.
 *
 * Built by `npm run cosmetics:svg` into public/cosmetics/ring-inferno.svg,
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
  return Math.abs(Math.sin(n * 91.7 + 47.3) * 43758.5453) % 1;
}

function f(n: number) {
  return Number(n.toFixed(1)).toString();
}

/** A flame tongue in local space: base on y=0, tip at (lean, -h). */
function tongue(w: number, h: number, lean: number) {
  const hw = w / 2;
  /* A fat body that pinches into a curling tip: S-shaped on one side,
     bellied on the other, the way a real tongue of fire tears off. */
  return (
    `M${f(-hw)},0` +
    `C${f(-hw * 1.25)},${f(-h * 0.3)} ${f(-hw * 0.2 + lean * 0.2)},${f(-h * 0.5)} ${f(-hw * 0.25 + lean * 0.55)},${f(-h * 0.72)}` +
    `C${f(-hw * 0.3 + lean * 0.8)},${f(-h * 0.86)} ${f(lean * 0.9)},${f(-h * 0.92)} ${f(lean)},${f(-h)}` +
    `C${f(lean * 0.4 + hw * 0.55)},${f(-h * 0.78)} ${f(hw * 0.35 + lean * 0.25)},${f(-h * 0.62)} ${f(hw * 0.75)},${f(-h * 0.4)}` +
    `C${f(hw * 1.15)},${f(-h * 0.22)} ${f(hw * 1.05)},${f(-h * 0.06)} ${f(hw)},0` +
    `Q0,${f(w * 0.28)} ${f(-hw)},0Z`
  );
}

/** Where a tongue sits: its root on the circle, pointing out and up. */
function place(angleDeg: number, r: number, tilt = 0) {
  const a = (angleDeg * Math.PI) / 180;
  const x = CX + r * Math.cos(a);
  const y = CY + r * Math.sin(a);
  /* Fire rises: side flames lean upward, the bottom and top stay radial. */
  const rise = -30 * Math.cos(a);
  return `translate(${f(x)} ${f(y)}) rotate(${f(angleDeg + 90 + rise + tilt)})`;
}

/** How tall the fire is at this angle: tallest below, tall at the sides. */
function reach(angleDeg: number) {
  const a = (angleDeg * Math.PI) / 180;
  return 22 + 34 * Math.max(0, Math.sin(a)) + 24 * Math.abs(Math.cos(a));
}

interface Flame {
  t: string;
  d: string;
  c: string;
}

function ringOf(
  count: number,
  seed: number,
  root: number,
  scale: number,
  width: number,
  anims: string[],
): Flame[] {
  return Array.from({ length: count }, (_, i) => {
    const angle = (360 * i) / count + (sr(seed + i) - 0.5) * (240 / count) - 90;
    /* Every third tongue is a tall one; the rest vary underneath it. */
    const tall = i % 3 === 0 ? 1 : 0.55 + sr(seed + i * 3 + 1) * 0.35;
    const h = Math.min(reach(angle) * tall * scale, 200 - root - 2);
    const w = width * (0.8 + sr(seed + i * 5 + 2) * 0.4);
    const lean = (sr(seed + i * 7 + 3) - 0.5) * w * 1.1;
    return {
      t: place(angle, root),
      d: tongue(w, h, lean),
      c: `${anims[i % anims.length]} d${Math.floor(sr(seed + i * 11 + 4) * 6)}`,
    };
  });
}

/* Back to front: crimson, orange, yellow, white-hot. */
/*
 * The tall ones that make it a blaze rather than a fringe: tongues
 * rooted low on each side and swept up the circle, the way fire
 * climbs whatever it is burning. Fixed, not scattered, so the
 * silhouette is the same on every avatar.
 */
const HERO = [
  { angle: 150, tilt: 38, h: 58, w: 40 },
  { angle: 30, tilt: -38, h: 58, w: 40 },
  { angle: 178, tilt: 30, h: 52, w: 34 },
  { angle: 2, tilt: -30, h: 52, w: 34 },
  { angle: 112, tilt: 16, h: 54, w: 36 },
  { angle: 68, tilt: -16, h: 54, w: 36 },
];
const hero = (scale: number, width: number, anims: string[]): Flame[] =>
  HERO.map(({ angle, tilt, h, w }, i) => ({
    t: place(angle, 144, tilt),
    d: tongue(w * width, h * scale, (i % 2 ? 1 : -1) * w * 0.25),
    c: `${anims[i % anims.length]} d${(i * 2) % 6}`,
  }));

const crimson = [
  ...hero(1, 1, ["fb", "fa"]),
  ...ringOf(26, 10, 143, 1, 38, ["fa", "fb", "fc"]),
];
const orange = [
  ...hero(0.74, 0.78, ["fa", "fc"]),
  ...ringOf(24, 200, 145, 0.78, 30, ["fb", "fc", "fa"]),
];
const yellow = ringOf(22, 400, 147, 0.55, 20, ["fc", "fa", "fb"]);
const white = ringOf(16, 600, 148, 0.3, 12, ["fa", "fc"]);

/*
 * Licks that lap in over the picture's rim, more of them low down where
 * the fire is fiercest. Rooted just outside the picture, pointing in and
 * swept sideways, so each reads as a flame folding over the edge.
 */
const LAPS = [90, 58, 122, 28, 152, 8, 172, 104, 74, -20, 200, 40, 140];
const laps = LAPS.map((angle, i) => {
  const a = (angle * Math.PI) / 180;
  const low = Math.max(0, Math.sin(a));
  const h = 26 + low * 12 + sr(900 + i) * 6;
  const w = 17 + sr(910 + i) * 6;
  const side = i % 2 ? 1 : -1;
  const x = CX + 154 * Math.cos(a);
  const y = CY + 154 * Math.sin(a);
  return {
    t: `translate(${f(x)} ${f(y)}) rotate(${f(angle - 90 + side * 34)})`,
    d: tongue(w, h, side * -6),
    inner: tongue(w * 0.55, h * 0.6, side * -4),
    c: `${["fb", "fc", "fa"][i % 3]} d${i % 6}`,
  };
});

/* Embers drifting up off the fire. */
const EMBER_AT = [-120, -100, -80, -60, -140, -40, -160, -20, 200, -5];
const embers = EMBER_AT.map((angle, i) => {
  const a = (angle * Math.PI) / 180;
  const r = 168 + sr(1000 + i) * 14;
  return {
    x: f(CX + r * Math.cos(a)),
    y: f(CY + r * Math.sin(a)),
    r: f(1.4 + sr(1010 + i) * 1.6),
    delay: `${(-sr(1020 + i) * 4).toFixed(2)}s`,
    dur: `${(3 + sr(1030 + i) * 2.2).toFixed(2)}s`,
    drift: i % 2 ? "ea" : "eb",
  };
});

const CSS = `
.fl path{transform-box:fill-box;transform-origin:50% 92%}
.fa{animation:fa 1.25s ease-in-out infinite}
.fb{animation:fb 1.6s ease-in-out infinite}
.fc{animation:fc .95s ease-in-out infinite}
.d0{animation-delay:0s}.d1{animation-delay:-.21s}.d2{animation-delay:-.43s}
.d3{animation-delay:-.64s}.d4{animation-delay:-.86s}.d5{animation-delay:-1.07s}
@keyframes fa{0%,100%{transform:scale(1,1) skewX(0deg)}35%{transform:scale(.93,1.12) skewX(-6deg)}70%{transform:scale(1.05,.9) skewX(5deg)}}
@keyframes fb{0%,100%{transform:scale(1,.94) skewX(3deg)}45%{transform:scale(.95,1.1) skewX(-5deg)}}
@keyframes fc{0%,100%{transform:scale(1,1.06) skewX(-3deg)}25%{transform:scale(1.04,.92) skewX(2deg)}60%{transform:scale(.94,1.1) skewX(6deg)}}
.halo{animation:halo 3.2s ease-in-out infinite}
@keyframes halo{0%,100%{opacity:.8}50%{opacity:1}}
.core{animation:core 1.9s ease-in-out infinite}
@keyframes core{0%,100%{opacity:.85}40%{opacity:1}70%{opacity:.7}}
.ea{animation:ea linear infinite}
.eb{animation:eb linear infinite}
@keyframes ea{0%{transform:translate(0,0);opacity:0}15%{opacity:1}100%{transform:translate(9px,-44px);opacity:0}}
@keyframes eb{0%{transform:translate(0,0);opacity:0}15%{opacity:1}100%{transform:translate(-8px,-40px);opacity:0}}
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
          {/* Colour by distance from the centre: hot at the roots, dark at the tips. */}
          <radialGradient
            id="ig-crimson"
            gradientUnits="userSpaceOnUse"
            cx={CX}
            cy={CY}
            r="200"
          >
            <stop offset="0.72" stopColor="#ff7a1f" />
            <stop offset="0.82" stopColor="#f0481a" />
            <stop offset="0.92" stopColor="#c8240a" />
            <stop offset="1" stopColor="#8c1405" />
          </radialGradient>
          <radialGradient
            id="ig-orange"
            gradientUnits="userSpaceOnUse"
            cx={CX}
            cy={CY}
            r="200"
          >
            <stop offset="0.72" stopColor="#ffc04a" />
            <stop offset="0.86" stopColor="#ff8a24" />
            <stop offset="1" stopColor="#f0541a" />
          </radialGradient>
          <radialGradient
            id="ig-yellow"
            gradientUnits="userSpaceOnUse"
            cx={CX}
            cy={CY}
            r="200"
          >
            <stop offset="0.72" stopColor="#fff3c8" />
            <stop offset="0.84" stopColor="#ffd36a" />
            <stop offset="0.95" stopColor="#ffb03a" />
          </radialGradient>
          <radialGradient
            id="ig-halo"
            gradientUnits="userSpaceOnUse"
            cx={CX}
            cy={CY}
            r="200"
          >
            <stop offset="0.6" stopColor="#ff5a14" stopOpacity="0" />
            <stop offset="0.74" stopColor="#ff5a14" stopOpacity="0.55" />
            <stop offset="0.86" stopColor="#c8240a" stopOpacity="0.28" />
            <stop offset="1" stopColor="#7a0d02" stopOpacity="0" />
          </radialGradient>
          <radialGradient
            id="ig-curl"
            gradientUnits="userSpaceOnUse"
            cx={CX}
            cy={CY}
            r="200"
          >
            <stop offset="0.6" stopColor="#ff5a14" />
            <stop offset="0.68" stopColor="#ff8a24" />
            <stop offset="0.76" stopColor="#ffb03a" />
          </radialGradient>
          {/* Ragged, living edges, then a glow off the result. */}
          <filter
            id="ig-fire"
            x="0"
            y="0"
            width="400"
            height="400"
            filterUnits="userSpaceOnUse"
          >
            <feTurbulence
              type="fractalNoise"
              baseFrequency="0.07"
              numOctaves="2"
              seed="7"
              result="n"
            />
            <feDisplacementMap
              in="SourceGraphic"
              in2="n"
              scale="8"
              xChannelSelector="R"
              yChannelSelector="G"
              result="d"
            />
            <feGaussianBlur in="d" stdDeviation="4" result="b" />
            <feMerge>
              <feMergeNode in="b" />
              <feMergeNode in="d" />
            </feMerge>
          </filter>
          {/* The bed the fire burns from: hot at the rim, not a hard ring. */}
          <radialGradient
            id="ig-bed"
            gradientUnits="userSpaceOnUse"
            cx={CX}
            cy={CY}
            r="200"
          >
            <stop offset="0.66" stopColor="#ffd36a" stopOpacity="0" />
            <stop offset="0.71" stopColor="#ffe08a" stopOpacity="0.85" />
            <stop offset="0.745" stopColor="#ff9a2a" />
            <stop offset="0.785" stopColor="#e2380f" stopOpacity="0.85" />
            <stop offset="0.83" stopColor="#a8180a" stopOpacity="0" />
          </radialGradient>
          {/* The face stays a face: nothing inside the wrap hole, ever. */}
          <mask
            id="ig-hole"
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

        <g mask="url(#ig-hole)">
          <circle className="halo" cx={CX} cy={CY} r="200" fill="url(#ig-halo)" />

          <g filter="url(#ig-fire)">
            <g className="fl" fill="url(#ig-crimson)">
              {crimson.map((flame, i) => (
                <g key={i} transform={flame.t}>
                  <path className={flame.c} d={flame.d} />
                </g>
              ))}
            </g>

            <circle className="core" cx={CX} cy={CY} r="166" fill="url(#ig-bed)" />

            <g className="fl" fill="url(#ig-orange)">
              {orange.map((flame, i) => (
                <g key={i} transform={flame.t}>
                  <path className={flame.c} d={flame.d} />
                </g>
              ))}
            </g>

            <g className="fl" fill="url(#ig-yellow)">
              {yellow.map((flame, i) => (
                <g key={i} transform={flame.t}>
                  <path className={flame.c} d={flame.d} />
                </g>
              ))}
            </g>

            <g className="fl" fill="#fff0c0">
              {white.map((flame, i) => (
                <g key={i} transform={flame.t}>
                  <path className={flame.c} d={flame.d} opacity="0.75" />
                </g>
              ))}
            </g>

            {/* Licks lapping in over the rim. */}
            <g className="fl">
              {laps.map((flame, i) => (
                <g key={i} transform={flame.t}>
                  <path
                    className={flame.c}
                    d={flame.d}
                    fill="url(#ig-curl)"
                    opacity="0.92"
                  />
                  <path
                    className={flame.c}
                    d={flame.inner}
                    fill="#ffe9a8"
                    opacity="0.8"
                  />
                </g>
              ))}
            </g>
          </g>

          <g fill="#ffd56a">
            {embers.map((ember, i) => (
              <circle
                key={i}
                className={ember.drift}
                cx={ember.x}
                cy={ember.y}
                r={ember.r}
                style={{ animationDuration: ember.dur, animationDelay: ember.delay }}
              />
            ))}
          </g>
        </g>
      </svg>
    </div>
  );
}
