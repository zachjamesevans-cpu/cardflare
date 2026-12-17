/**
 * Shooting Stars: a clear night sky over a whole profile (Starfall,
 * 2026-12-17). Legendary, the family's hero piece, on the level of Snow
 * and Falling Embers:
 *
 * - a deep night washed over the top of the block, indigo into violet,
 *   with the Milky Way laid across it as a band of soft colour and fine
 *   star dust;
 * - three layers of stars at three depths, a far powder, a middle field
 *   and a few bright near stars with long cross-flares, each layer
 *   drifting at its own pace so the sky has parallax, every star
 *   twinkling on its own clock;
 * - shooting stars streaking across now and then, each a bright head
 *   with a long tail that burns out, at their own angles and times, so
 *   two never fall together in step;
 * - everything fades out before the bottom of the drawing, so the cut a
 *   tall profile makes at 4:3 never shows and the cards below stay
 *   clear.
 *
 * It is laid over the cover and under the picture and the name, so the
 * night is translucent: the cover shows through it, darker, as if seen
 * at night.
 *
 * GEOMETRY: a 480x640 box drawn with `xMidYMin slice` and NO width or
 * height, so whatever box the film is laid in, the sky covers it from
 * the TOP at one scale, never stretched. The film draws it with
 * object-fit `fill`, which hands the box to the drawing and lets this
 * attribute decide.
 *
 * Built by `npm run cosmetics:svg` into
 * public/cosmetics/scene-shooting-stars.svg; tests/unit/launch-art.test.ts
 * rebuilds it and fails if the two drift. Transform and opacity only,
 * no filters: soft edges are gradients and the fade is a mask.
 */
const W = 480,
  H = 640;

let seed = 71;
function rnd() {
  seed = (seed * 16807) % 2147483647;
  return (seed - 1) / 2147483646;
}
const between = (a: number, b: number) => a + rnd() * (b - a);
const f = (n: number) => Number(n.toFixed(1)).toString();

/* Stars thin out with depth down the sky: more near the top. */
const skyY = (max: number) => Math.pow(rnd(), 1.35) * max;

/* The Milky Way: a band from upper left to lower right. */
const BAND = { x0: -40, y0: 40, x1: W + 40, y1: 300, w: 70 };
function inBand(): [number, number] {
  const t = rnd();
  const x = BAND.x0 + (BAND.x1 - BAND.x0) * t,
    y = BAND.y0 + (BAND.y1 - BAND.y0) * t;
  /* Gaussian-ish across the band, so it is dense in the middle. */
  const off = (rnd() + rnd() + rnd() - 1.5) * BAND.w;
  const len = Math.hypot(BAND.x1 - BAND.x0, BAND.y1 - BAND.y0);
  return [x - (off * (BAND.y1 - BAND.y0)) / len, y + (off * (BAND.x1 - BAND.x0)) / len];
}
const BAND_ANGLE = (Math.atan2(BAND.y1 - BAND.y0, BAND.x1 - BAND.x0) * 180) / Math.PI;

const CLOUDS = Array.from({ length: 9 }, (_, i) => {
  const t = (i + between(0.1, 0.9)) / 9;
  return {
    x: BAND.x0 + (BAND.x1 - BAND.x0) * t + between(-20, 20),
    y: BAND.y0 + (BAND.y1 - BAND.y0) * t + between(-14, 14),
    rx: between(70, 120),
    ry: between(22, 40),
    c: i % 3,
    o: between(0.5, 0.9),
  };
});

/* Far: a powder, much of it in the band. Six twinkle groups. */
const FAR = Array.from({ length: 300 }, (_, i) => {
  const [x, y] = i < 150 ? inBand() : [between(-30, W + 30), skyY(H * 0.72)];
  return { x, y, r: between(0.35, 0.8), g: Math.floor(rnd() * 6) };
});
/* Middle: the body of the sky. */
const MID = Array.from({ length: 90 }, () => ({
  x: between(-30, W + 30),
  y: skyY(H * 0.66),
  r: between(0.8, 1.5),
  g: Math.floor(rnd() * 6),
  hue: Math.floor(rnd() * 3),
}));
/* Near: a few bright stars with long cross-flares. */
const NEAR = [
  { x: 72, y: 58, r: 1 },
  { x: 402, y: 36, r: 1.25 },
  { x: 318, y: 132, r: 0.75 },
  { x: 156, y: 176, r: 0.85 },
  { x: 446, y: 212, r: 0.7 },
  { x: 28, y: 262, r: 0.65 },
  { x: 236, y: 22, r: 0.7 },
  { x: 372, y: 300, r: 0.6 },
].map((s, k) => ({
  ...s,
  hue: k % 3,
  dur: f(between(2.6, 4.6)),
  delay: f(-between(0, 4.6)),
}));
const HUES = ["#ffffff", "#ffe6b0", "#cfe0ff"];
const FLARE = "M0,-15Q.7,-.7 15,0Q.7,.7 0,15Q-.7,.7 -15,0Q-.7,-.7 0,-15Z";
const FLARE_X = "M0,-6Q.5,-.5 6,0Q.5,.5 0,6Q-.5,.5 -6,0Q-.5,-.5 0,-6Z";

/*
 * Shooting stars: each starts somewhere along the top, at its own
 * angle down and across, streaks for a moment and burns out; the rest
 * of its cycle it is gone. Cycles differ so the sky never repeats in
 * a beat you can feel.
 */
const METEORS = [
  { x: 60, y: 30, a: 28, len: 150, run: 300, cyc: 7.5, at: 0.4 },
  { x: 300, y: 10, a: 36, len: 120, run: 250, cyc: 11, at: 3.9 },
  { x: 180, y: 70, a: 22, len: 170, run: 340, cyc: 13.5, at: 7.2 },
  { x: 420, y: 40, a: 148, len: 130, run: 260, cyc: 9.5, at: 5.6 },
  { x: 20, y: 150, a: 18, len: 110, run: 230, cyc: 16, at: 10.8 },
  { x: 360, y: 120, a: 156, len: 100, run: 200, cyc: 12.5, at: 1.8 },
  { x: 120, y: 0, a: 52, len: 120, run: 220, cyc: 10, at: 8.4 },
  { x: 470, y: 90, a: 140, len: 160, run: 320, cyc: 14.5, at: 12.6 },
];
/* The streak takes this share of a cycle; the rest is dark sky. */
const STREAK = 0.13;

const CSS = `
.ss-tw{animation:ss-tw 3.4s ease-in-out infinite}
@keyframes ss-tw{0%,100%{opacity:.25}50%{opacity:1}}
${[
  [60, 8],
  [45, 18],
  [34, 32],
]
  .map(
    ([dur, d], i) =>
      `.ss-p${i + 1}{animation:ss-p${i + 1} ${dur}s ease-in-out infinite alternate}@keyframes ss-p${i + 1}{from{transform:translateX(${d / 2}px)}to{transform:translateX(-${d / 2}px)}}`,
  )
  .join("\n")}
.ss-fl{animation:ss-fl ease-in-out infinite;transform-box:fill-box;transform-origin:50% 50%}
@keyframes ss-fl{0%,100%{opacity:.55;transform:scale(.7) rotate(0deg)}50%{opacity:1;transform:scale(1.1) rotate(8deg)}}
.ss-mw{animation:ss-mw 12s ease-in-out infinite}
@keyframes ss-mw{0%,100%{opacity:.75}50%{opacity:1}}
${METEORS.map(
  (m, i) =>
    `.ss-m${i}{animation:ss-m${i} ${m.cyc}s linear infinite;animation-delay:-${m.at}s}@keyframes ss-m${i}{0%{transform:translateX(0);opacity:0}${f(STREAK * 100 * 0.12)}%{opacity:1}${f(STREAK * 100 * 0.7)}%{opacity:1}${f(STREAK * 100)}%,100%{transform:translateX(${m.run}px);opacity:0}}`,
).join("\n")}
@media (prefers-reduced-motion:reduce){*{animation:none!important}.ss-mt{display:none}}
`;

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
          {/* The night: deep at the top, thinning to nothing. */}
          <linearGradient id="ss-sky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#03051a" stopOpacity="0.8" />
            <stop offset="0.28" stopColor="#0b0c34" stopOpacity="0.66" />
            <stop offset="0.55" stopColor="#1a1144" stopOpacity="0.4" />
            <stop offset="0.78" stopColor="#1a1144" stopOpacity="0.12" />
            <stop offset="0.92" stopColor="#1a1144" stopOpacity="0" />
          </linearGradient>
          {/* A faint violet glow low in the sky, like the last of dusk. */}
          <radialGradient id="ss-dusk">
            <stop offset="0" stopColor="#6a3cc8" stopOpacity="0.3" />
            <stop offset="0.6" stopColor="#6a3cc8" stopOpacity="0.1" />
            <stop offset="1" stopColor="#6a3cc8" stopOpacity="0" />
          </radialGradient>
          {["#7a5cff", "#3f7cff", "#d25fd0"].map((c, i) => (
            <radialGradient key={i} id={`ss-n${i}`}>
              <stop offset="0" stopColor={c} stopOpacity="0.42" />
              <stop offset="0.5" stopColor={c} stopOpacity="0.14" />
              <stop offset="1" stopColor={c} stopOpacity="0" />
            </radialGradient>
          ))}
          <linearGradient id="ss-core" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#e8e4ff" stopOpacity="0" />
            <stop offset="0.5" stopColor="#f2eeff" stopOpacity="0.2" />
            <stop offset="1" stopColor="#e8e4ff" stopOpacity="0" />
          </linearGradient>
          {HUES.map((c, i) => (
            <radialGradient key={i} id={`ss-h${i}`}>
              <stop offset="0" stopColor={c} stopOpacity="0.9" />
              <stop offset="0.25" stopColor={c} stopOpacity="0.3" />
              <stop offset="1" stopColor={c} stopOpacity="0" />
            </radialGradient>
          ))}
          {/* A meteor's tail: nothing at the far end, white at the head. */}
          <linearGradient id="ss-tail" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#9db8ff" stopOpacity="0" />
            <stop offset="0.7" stopColor="#dfe8ff" stopOpacity="0.55" />
            <stop offset="1" stopColor="#ffffff" />
          </linearGradient>
          <radialGradient id="ss-head">
            <stop offset="0" stopColor="#ffffff" />
            <stop offset="0.3" stopColor="#e6eeff" stopOpacity="0.8" />
            <stop offset="1" stopColor="#9db8ff" stopOpacity="0" />
          </radialGradient>
          {/* Everything fades out before the bottom edge. */}
          <linearGradient id="ss-fade" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#fff" />
            <stop offset="0.5" stopColor="#fff" />
            <stop offset="0.86" stopColor="#000" />
          </linearGradient>
          <mask
            id="ss-mask"
            maskUnits="userSpaceOnUse"
            x="-50"
            y="-50"
            width={W + 100}
            height={H + 100}
          >
            <rect
              x="-50"
              y="-50"
              width={W + 100}
              height={H + 100}
              fill="url(#ss-fade)"
            />
          </mask>
        </defs>

        <rect width={W} height={H} fill="url(#ss-sky)" />
        <g mask="url(#ss-mask)">
          <ellipse
            cx={W / 2}
            cy={H * 0.5}
            rx={W * 0.8}
            ry={H * 0.2}
            fill="url(#ss-dusk)"
          />

          {/* The Milky Way: soft colour, a pale core and its dust. */}
          <g className="ss-mw">
            {CLOUDS.map((c, i) => (
              <ellipse
                key={i}
                cx="0"
                cy="0"
                rx={f(c.rx)}
                ry={f(c.ry)}
                transform={`translate(${f(c.x)} ${f(c.y)}) rotate(${f(BAND_ANGLE)})`}
                fill={`url(#ss-n${c.c})`}
                opacity={f(c.o)}
              />
            ))}
            <rect
              x="-60"
              y={-BAND.w * 0.6}
              width={f(Math.hypot(BAND.x1 - BAND.x0, BAND.y1 - BAND.y0) + 120)}
              height={f(BAND.w * 1.2)}
              transform={`translate(${BAND.x0} ${BAND.y0}) rotate(${f(BAND_ANGLE)})`}
              fill="url(#ss-core)"
            />
          </g>

          {/* Far powder. */}
          <g className="ss-p1">
            {[0, 1, 2, 3, 4, 5].map((g) => (
              <g
                key={g}
                className="ss-tw"
                fill={g % 3 === 1 ? "#ffeecc" : g % 3 === 2 ? "#dbe6ff" : "#ffffff"}
                style={{
                  animationDelay: `${f(-g * 0.57)}s`,
                  animationDuration: `${f(3 + g * 0.4)}s`,
                }}
              >
                {FAR.filter((s) => s.g === g).map((s, i) => (
                  <circle key={i} cx={f(s.x)} cy={f(s.y)} r={f(s.r)} />
                ))}
              </g>
            ))}
          </g>

          {/* The middle field, each star with a little glow. */}
          <g className="ss-p2">
            {[0, 1, 2, 3, 4, 5].map((g) => (
              <g
                key={g}
                className="ss-tw"
                style={{
                  animationDelay: `${f(-g * 0.7)}s`,
                  animationDuration: `${f(2.6 + g * 0.5)}s`,
                }}
              >
                {MID.filter((s) => s.g === g).map((s, i) => (
                  <g key={i}>
                    <circle
                      cx={f(s.x)}
                      cy={f(s.y)}
                      r={f(s.r * 3.2)}
                      fill={`url(#ss-h${s.hue})`}
                    />
                    <circle
                      cx={f(s.x)}
                      cy={f(s.y)}
                      r={f(s.r * 0.7)}
                      fill={HUES[s.hue]}
                    />
                  </g>
                ))}
              </g>
            ))}
          </g>

          {/* Near: bright stars with cross-flares. */}
          <g className="ss-p3">
            {NEAR.map((s, i) => (
              <g key={i} transform={`translate(${f(s.x)} ${f(s.y)}) scale(${f(s.r)})`}>
                <circle r="12" fill={`url(#ss-h${s.hue})`} />
                <g
                  className="ss-fl"
                  style={{
                    animationDuration: `${s.dur}s`,
                    animationDelay: `${s.delay}s`,
                  }}
                >
                  <path d={FLARE} fill={HUES[s.hue]} opacity="0.85" />
                  <path
                    d={FLARE_X}
                    transform="rotate(45)"
                    fill={HUES[s.hue]}
                    opacity="0.55"
                  />
                </g>
                <circle r="1.8" fill="#ffffff" />
              </g>
            ))}
          </g>

          {/* Shooting stars. */}
          <g className="ss-mt">
            {METEORS.map((m, i) => (
              <g key={i} transform={`translate(${m.x} ${m.y}) rotate(${m.a})`}>
                <g className={`ss-m${i}`}>
                  {/* A wide faint glow round the tail, then the tail. */}
                  <path
                    d={`M${-m.len * 1.1},0L0,-5A5,5 0 0 1 0,5Z`}
                    fill="url(#ss-tail)"
                    opacity="0.3"
                  />
                  <path
                    d={`M${-m.len},0L0,-2.2A2.2,2.2 0 0 1 0,2.2Z`}
                    fill="url(#ss-tail)"
                  />
                  <path
                    d={`M${f(-m.len * 0.6)},0L0,-0.9L0,0.9Z`}
                    fill="#ffffff"
                    opacity="0.8"
                  />
                  <circle r="11" fill="url(#ss-head)" />
                  <circle r="2.2" fill="#ffffff" />
                </g>
              </g>
            ))}
          </g>
        </g>
      </svg>
    </div>
  );
}
