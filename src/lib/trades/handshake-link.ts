/**
 * The trade handshake's link: what the QR code on one phone says, and
 * how the other phone reads it back.
 *
 * The founder (2026-11-29): "we need a better way to confirm trades",
 * then "when the qr code opens, it should show a countdown of 30
 * seconds before the qr code changes." The side who said "We traded"
 * shows the code; the other side scans it, with the app's scanner or
 * any phone camera, and the trade is confirmed face to face.
 *
 * The code is a cardflare.gg link so a phone camera opens the website
 * (/t/TOKEN) where the app is not installed. The token is the trade,
 * the 30-second window it belongs to, and a signature only the server
 * can make (handshake.ts), so a screenshot is stale inside a minute.
 *
 * Free of imports so the app carries a word-for-word twin
 * (mobile/src/handshake-link.ts).
 */

/** How long one code lives before the next replaces it. */
export const HANDSHAKE_SECONDS = 30;

/** A token: 32 hex of the trade, the window in base 36, a signature. */
const TOKEN = /^[0-9a-f]{32}[0-9a-z]{4,9}\.[A-Za-z0-9_-]{16}$/;

const OUR_URL = /^https?:\/\/(?:www\.)?cardflare\.gg\/t\/([^/?#\s]+)\/?(?:[?#].*)?$/i;

/** The link a code carries. */
export function handshakeUrl(token: string): string {
  return `https://cardflare.gg/t/${token}`;
}

/** The token in a scanned code, or null when it is not a handshake. */
export function readHandshake(raw: string): string | null {
  const data = raw.trim();
  const match = OUR_URL.exec(data);
  const token = match ? match[1] : data;
  return TOKEN.test(token) ? token : null;
}

/** Whether a token has the handshake's shape. */
export function isHandshakeToken(token: string): boolean {
  return TOKEN.test(token);
}
