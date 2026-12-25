/**
 * Dragon's Lair's picture in demo mode (2026-12-24): a dragon's eye,
 * drawn here, so nothing is fetched and nobody's logo is borrowed. An
 * SVG data URI, which expo-image draws like any picture, and plain text
 * so the unit tests can still load the demo modules.
 */
const SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256">
<defs>
<radialGradient id="bg" cx="50%" cy="42%" r="70%">
<stop offset="0" stop-color="#3a0d0d"/><stop offset="1" stop-color="#120404"/>
</radialGradient>
<radialGradient id="iris" cx="50%" cy="50%" r="55%">
<stop offset="0" stop-color="#ffe27a"/><stop offset="0.55" stop-color="#f5a623"/><stop offset="1" stop-color="#b4400f"/>
</radialGradient>
</defs>
<rect width="256" height="256" fill="url(#bg)"/>
<g fill="none" stroke="#5c1a14" stroke-width="5" opacity="0.9">
<path d="M-10 52 q30 -26 60 0 q30 -26 60 0 q30 -26 60 0 q30 -26 60 0 q30 -26 60 0"/>
<path d="M-40 214 q30 -26 60 0 q30 -26 60 0 q30 -26 60 0 q30 -26 60 0 q30 -26 60 0"/>
<path d="M-10 238 q30 -26 60 0 q30 -26 60 0 q30 -26 60 0 q30 -26 60 0 q30 -26 60 0"/>
</g>
<path d="M28 128 C70 66 186 66 228 128 C186 190 70 190 28 128 Z" fill="url(#iris)" stroke="#1a0606" stroke-width="7"/>
<path d="M128 80 C142 104 142 152 128 176 C114 152 114 104 128 80 Z" fill="#120404"/>
<ellipse cx="146" cy="108" rx="9" ry="6" fill="#fff6d6" opacity="0.85"/>
<path d="M22 118 L6 100 M234 118 L250 100" stroke="#5c1a14" stroke-width="6" stroke-linecap="round"/>
</svg>`;

export const DRAGONS_LAIR_LOGO = `data:image/svg+xml;utf8,${encodeURIComponent(SVG)}`;
