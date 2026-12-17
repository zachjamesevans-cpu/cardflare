/**
 * Hearts: small hearts floating up around your picture (Heartbeat,
 * 2026-12-17). Epic, the same bar as the Heart ring it pairs with:
 * layered, lit and alive, a step below a Legendary.
 *
 * - a soft rose-to-lilac glow breathing around the picture;
 * - glossy hearts in rose, pink and lilac rising up both sides of the
 *   picture along its curve, each one staying upright, swelling as it
 *   climbs and fading out over the top;
 * - three larger hearts holding their places round the circle with a
 *   slow heartbeat and a glow of their own;
 * - glints twinkling in the air between them.
 *
 * GEOMETRY: an aura film is a 400x400 box laid over the avatar with an
 * inset of -22% (src/components/players/player-avatar.tsx), so the
 * picture fills the middle out to radius 400 / 1.44 / 2 = 139. Unlike a
 * ring there is no mask on that layer, so the drawing keeps off the face
 * itself: nothing is drawn inside radius 140 and the drawing masks its
 * own middle out there too. The hearts keep mostly beyond radius 158,
 * where a worn ring's band ends, so the two mix without colliding.
 *
 * Built by `npm run cosmetics:svg` into public/cosmetics/aura-hearts.svg;
 * tests/unit/launch-art.test.ts rebuilds it and fails if the two drift.
 */
const CX = 200,
  CY = 200,
  /* The picture's radius in this box, and a hair more. */
  HOLE = 140;
/* Class and id prefix, so two drawings on one page never collide. */
const X = "ah";

let seed = 37;
function rnd() {
  seed = (seed * 16807) % 2147483647;
  return (seed - 1) / 2147483646;
}
const between = (a: number, b: number) => a + rnd() * (b - a);
const f = (n: number) => Number(n.toFixed(2)).toString();

const HEART =
  "M0,.95C-.35,.66 -1,.24 -1,-.3C-1,-.66 -.74,-.88 -.46,-.88C-.24,-.88 -.08,-.76 0,-.56" +
  "C.08,-.76 .24,-.88 .46,-.88C.74,-.88 1,-.66 1,-.3C1,.24 .35,.66 0,.95Z";
const STAR = "M0,-1L.16,-.16L1,0L.16,.16L0,1L-.16,.16L-1,0L-.16,-.16Z";

/*
 * Rising hearts. Each climbs one side of the circle from where it is
 * drawn to just past the top (-80 degrees on the right, 260 on the
 * left). Three lengths of climb, so even a still frame (reduced motion)
 * has hearts low, halfway and high on both sides.
 */
const SPANS = [165, 120, 75];
const TINTS = ["rose", "pink", "lilac"] as const;
const RISERS = Array.from({ length: 20 }, (_, i) => {
  const right = i % 2 === 0;
  const span = SPANS[Math.floor(i / 2) % 3];
  const start = -80 + span + between(-6, 6);
  const dur = (span / 165) * between(8, 10.5);
  return {
    a0: right ? start : 180 - start,
    r: between(160, 190),
    s: between(5, 10.5),
    cls: `${right ? "r" : "l"}${span}`,
    tint: TINTS[i % 3],
    dur: dur.toFixed(2),
    delay: (-between(0, dur)).toFixed(2),
  };
});

const HEROES = [
  { a: -42, s: 15, tint: "rose" },
  { a: 196, s: 13, tint: "lilac" },
  { a: 62, s: 12, tint: "pink" },
].map((h, i) => {
  const a = (h.a * Math.PI) / 180;
  return {
    ...h,
    x: CX + 178 * Math.cos(a),
    y: CY + 178 * Math.sin(a),
    delay: `${(-i * 0.55).toFixed(2)}s`,
  };
});

const GLINTS = Array.from({ length: 16 }, (_, i) => {
  const a = ((i / 16) * 360 + between(-8, 8)) * (Math.PI / 180);
  const r = between(150, 194);
  return {
    x: CX + r * Math.cos(a),
    y: CY + r * Math.sin(a),
    s: between(2.6, 5.2),
    delay: `${(-between(0, 3)).toFixed(2)}s`,
    dur: `${between(2, 3.4).toFixed(1)}s`,
  };
});

/* The climb: the arm turns round the centre, the heart turns back so it
   stays upright, swelling in and fading out. */
const climbs = SPANS.map(
  (s) => `
@keyframes ${X}-r${s}{to{transform:rotate(-${s}deg)}}
@keyframes ${X}-l${s}{to{transform:rotate(${s}deg)}}
@keyframes ${X}-ur${s}{0%{transform:rotate(0) scale(.5);opacity:0}18%{opacity:1}78%{opacity:.9}100%{transform:rotate(${s}deg) scale(1.05);opacity:0}}
@keyframes ${X}-ul${s}{0%{transform:rotate(0) scale(.5);opacity:0}18%{opacity:1}78%{opacity:.9}100%{transform:rotate(-${s}deg) scale(1.05);opacity:0}}
.${X}-r${s}{animation-name:${X}-r${s}}.${X}-l${s}{animation-name:${X}-l${s}}
.${X}-ur${s}{animation-name:${X}-ur${s}}.${X}-ul${s}{animation-name:${X}-ul${s}}`,
).join("");

const CSS = `
.${X}-arm,.${X}-up{animation-timing-function:linear;animation-iteration-count:infinite}
.${X}-arm{transform-origin:200px 200px}
${climbs}
.${X}-halo{animation:${X}-halo 4.4s ease-in-out infinite}
@keyframes ${X}-halo{0%,100%{opacity:.6}50%{opacity:1}}
.${X}-beat{animation:${X}-beat 1.8s ease-in-out infinite;transform-box:fill-box;transform-origin:50% 55%}
@keyframes ${X}-beat{0%,45%,100%{transform:scale(1)}12%{transform:scale(1.15)}24%{transform:scale(1.03)}34%{transform:scale(1.1)}}
.${X}-bob{animation:${X}-bob 5s ease-in-out infinite alternate}
@keyframes ${X}-bob{0%{transform:translate(0,3px)}100%{transform:translate(0,-4px)}}
.${X}-tw{animation:${X}-tw ease-in-out infinite;transform-box:fill-box;transform-origin:50% 50%}
@keyframes ${X}-tw{0%,100%{opacity:0;transform:scale(.3) rotate(0)}50%{opacity:1;transform:scale(1) rotate(45deg)}}
@media (prefers-reduced-motion:reduce){*{animation:none!important}}
`;

const tintStops: Record<(typeof TINTS)[number], [string, string, string]> = {
  rose: ["#ffe8f0", "#ff7aa8", "#d22f68"],
  pink: ["#fff2f7", "#ffa9c9", "#ee5b93"],
  lilac: ["#f7ecff", "#d3a8ff", "#9a5fe0"],
};

export default function App() {
  return (
    <div>
      <style>{CSS}</style>
      <svg
        viewBox="0 0 400 400"
        preserveAspectRatio="xMidYMid meet"
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          <path id={`${X}-h`} d={HEART} />
          {TINTS.map((t) => (
            <radialGradient
              key={t}
              id={`${X}-${t}`}
              cx="-0.35"
              cy="-0.45"
              r="1.7"
              gradientUnits="userSpaceOnUse"
            >
              <stop offset="0" stopColor={tintStops[t][0]} />
              <stop offset="0.45" stopColor={tintStops[t][1]} />
              <stop offset="1" stopColor={tintStops[t][2]} />
            </radialGradient>
          ))}
          {TINTS.map((t) => (
            <g key={t} id={`${X}-g${t}`}>
              <use
                href={`#${X}-h`}
                fill={`url(#${X}-${t})`}
                stroke="#ffffff"
                strokeOpacity="0.55"
                strokeWidth="0.06"
              />
              <path
                d="M-.78,-.3C-.8,-.62 -.56,-.76 -.34,-.72"
                fill="none"
                stroke="#ffffff"
                strokeOpacity="0.85"
                strokeWidth="0.13"
                strokeLinecap="round"
              />
            </g>
          ))}
          <radialGradient
            id={`${X}-halo`}
            gradientUnits="userSpaceOnUse"
            cx={CX}
            cy={CY}
            r="200"
          >
            <stop offset="0.69" stopColor="#ff7aa8" stopOpacity="0.55" />
            <stop offset="0.8" stopColor="#ff8fb3" stopOpacity="0.28" />
            <stop offset="0.9" stopColor="#c08cff" stopOpacity="0.12" />
            <stop offset="1" stopColor="#c08cff" stopOpacity="0" />
          </radialGradient>
          <radialGradient id={`${X}-glow`}>
            <stop offset="0" stopColor="#ff6f9f" stopOpacity="0.6" />
            <stop offset="1" stopColor="#ff6f9f" stopOpacity="0" />
          </radialGradient>
          {/* The face stays a face: nothing inside the picture, ever. */}
          <mask
            id={`${X}-hole`}
            maskUnits="userSpaceOnUse"
            x="0"
            y="0"
            width="400"
            height="400"
          >
            <rect width="400" height="400" fill="#fff" />
            <circle cx={CX} cy={CY} r={HOLE} fill="#000" />
          </mask>
        </defs>

        <g mask={`url(#${X}-hole)`}>
          <circle
            className={`${X}-halo`}
            cx={CX}
            cy={CY}
            r="200"
            fill={`url(#${X}-halo)`}
          />

          {GLINTS.map((g, i) => (
            <g key={i} transform={`translate(${f(g.x)} ${f(g.y)}) scale(${f(g.s)})`}>
              <path
                className={`${X}-tw`}
                d={STAR}
                fill="#ffffff"
                style={{ animationDelay: g.delay, animationDuration: g.dur }}
              />
            </g>
          ))}

          {RISERS.map((h, i) => (
            <g key={i} transform={`rotate(${f(h.a0)} ${CX} ${CY})`}>
              <g
                className={`${X}-arm ${X}-${h.cls}`}
                style={{
                  animationDuration: `${h.dur}s`,
                  animationDelay: `${h.delay}s`,
                }}
              >
                <g transform={`translate(${f(CX + h.r)} ${CY}) rotate(${f(-h.a0)})`}>
                  <g
                    className={`${X}-up ${X}-u${h.cls}`}
                    style={{
                      animationDuration: `${h.dur}s`,
                      animationDelay: `${h.delay}s`,
                    }}
                  >
                    <use href={`#${X}-g${h.tint}`} transform={`scale(${f(h.s)})`} />
                  </g>
                </g>
              </g>
            </g>
          ))}

          {HEROES.map((h, i) => (
            <g key={i} transform={`translate(${f(h.x)} ${f(h.y)})`}>
              <g className={`${X}-bob`} style={{ animationDelay: h.delay }}>
                <circle r={h.s * 1.5} fill={`url(#${X}-glow)`} />
                <g className={`${X}-beat`} style={{ animationDelay: h.delay }}>
                  <use href={`#${X}-g${h.tint}`} transform={`scale(${h.s})`} />
                </g>
              </g>
            </g>
          ))}
        </g>
      </svg>
    </div>
  );
}
