import "server-only";

import { createHash, createHmac, timingSafeEqual } from "node:crypto";

import QRCode from "qrcode";

import { HANDSHAKE_SECONDS, handshakeUrl, isHandshakeToken } from "./handshake-link";

/**
 * Minting and reading the trade handshake's code (handshake-link.ts
 * says what it is for).
 *
 * Stateless: a token is the trade, the 30-second window it was made
 * in, and an HMAC over both, so nothing is stored per code and a code
 * from a minute ago cannot be replayed. The window before the current
 * one is still honoured, so a scan that lands as the countdown hits
 * zero is not refused. Scanning it is what confirms the trade, which
 * happens once, so a code is single-use by construction.
 */

const WINDOW_MS = HANDSHAKE_SECONDS * 1000;

/** The signing key: derived from the server's own secret, never sent. */
function key(): Buffer {
  return createHash("sha256")
    .update("cardflare:trade-handshake:")
    .update(process.env.SUPABASE_SERVICE_ROLE_KEY ?? "")
    .digest();
}

function signature(tradeHex: string, window: number): string {
  return createHmac("sha256", key())
    .update(`${tradeHex}.${window}`)
    .digest("base64url")
    .slice(0, 16);
}

export interface MintedCode {
  token: string;
  url: string;
  /** Until the next code: the countdown starts here. */
  expiresInMs: number;
  /** The QR code's modules, one string of 0 and 1 per row. */
  rows: string[];
}

/** A code for this trade, now. */
export async function mintHandshake(
  tradeId: string,
  now: number = Date.now(),
): Promise<MintedCode> {
  const tradeHex = tradeId.replace(/-/g, "").toLowerCase();
  const window = Math.floor(now / WINDOW_MS);
  const token = `${tradeHex}${window.toString(36)}.${signature(tradeHex, window)}`;
  const url = handshakeUrl(token);
  return {
    token,
    url,
    expiresInMs: (window + 1) * WINDOW_MS - now,
    rows: qrRows(url),
  };
}

/** The trade a token names, or null when it is forged or out of date. */
export function readHandshakeToken(
  token: string,
  now: number = Date.now(),
): string | null {
  if (!isHandshakeToken(token)) return null;
  const [head, sig] = token.split(".");
  const tradeHex = head.slice(0, 32);
  const window = parseInt(head.slice(32), 36);
  if (!Number.isFinite(window)) return null;

  const current = Math.floor(now / WINDOW_MS);
  if (window !== current && window !== current - 1) return null;

  const expected = Buffer.from(signature(tradeHex, window));
  const given = Buffer.from(sig);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) {
    return null;
  }
  return [
    tradeHex.slice(0, 8),
    tradeHex.slice(8, 12),
    tradeHex.slice(12, 16),
    tradeHex.slice(16, 20),
    tradeHex.slice(20),
  ].join("-");
}

/** The QR code as rows of modules, drawn by each platform its own way. */
function qrRows(text: string): string[] {
  const { modules } = QRCode.create(text, { errorCorrectionLevel: "M" });
  const rows: string[] = [];
  for (let y = 0; y < modules.size; y += 1) {
    let row = "";
    for (let x = 0; x < modules.size; x += 1) row += modules.get(x, y) ? "1" : "0";
    rows.push(row);
  }
  return rows;
}
