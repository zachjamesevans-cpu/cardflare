import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { beforeAll, describe, expect, it } from "vitest";

import { mintHandshake, readHandshakeToken } from "@/lib/trades/handshake";
import {
  HANDSHAKE_SECONDS,
  handshakeUrl,
  isHandshakeToken,
  readHandshake,
} from "@/lib/trades/handshake-link";

/**
 * The trade handshake (2026-11-29). The founder: "we need a better way
 * to confirm trades", yes to a QR code one side shows and the other
 * scans, then "it should show a countdown of 30 seconds before the qr
 * code changes ... a cool quick animation once trade has been
 * confirmed and how much." These pin the code itself, who may show and
 * scan it, and the two platforms saying it the same way.
 */

const read = (path: string) =>
  readFileSync(resolve(import.meta.dirname, "../..", path), "utf8");

const TRADE = "3f2a9c1e-7b4d-4e8f-9a01-23456789abcd";
const T0 = Date.UTC(2026, 10, 29, 12, 0, 5);

beforeAll(() => {
  process.env.SUPABASE_SERVICE_ROLE_KEY ??= "test-key";
});

describe("the code", () => {
  it("names its trade, and reads back to it inside its window", async () => {
    const code = await mintHandshake(TRADE, T0);
    expect(isHandshakeToken(code.token)).toBe(true);
    expect(code.url).toBe(`https://cardflare.gg/t/${code.token}`);
    expect(readHandshakeToken(code.token, T0)).toBe(TRADE);
    expect(readHandshakeToken(code.token, T0 + 20_000)).toBe(TRADE);
  });

  it("counts down to the next thirty-second window", async () => {
    expect(HANDSHAKE_SECONDS).toBe(30);
    const code = await mintHandshake(TRADE, T0);
    expect(code.expiresInMs).toBe(25_000);
  });

  it("is honoured one window late, so a scan at zero lands, then never again", async () => {
    const code = await mintHandshake(TRADE, T0);
    expect(readHandshakeToken(code.token, T0 + 30_000)).toBe(TRADE);
    expect(readHandshakeToken(code.token, T0 + 60_000)).toBeNull();
  });

  it("refuses a forged or edited code", async () => {
    const code = await mintHandshake(TRADE, T0);
    const [head, sig] = code.token.split(".");
    const otherTrade = `${"0".repeat(32)}${head.slice(32)}.${sig}`;
    expect(readHandshakeToken(otherTrade, T0)).toBeNull();
    const flipped = `${head}.${sig[0] === "A" ? "B" : "A"}${sig.slice(1)}`;
    expect(readHandshakeToken(flipped, T0)).toBeNull();
  });

  it("carries a QR code the screens draw themselves", async () => {
    const { rows } = await mintHandshake(TRADE, T0);
    expect(rows.length).toBeGreaterThan(20);
    expect(rows.every((row) => row.length === rows.length && /^[01]+$/.test(row))).toBe(
      true,
    );
  });
});

describe("reading a scan", () => {
  it("takes the link or the bare token, and nothing else", async () => {
    const { token } = await mintHandshake(TRADE, T0);
    expect(readHandshake(handshakeUrl(token))).toBe(token);
    expect(readHandshake(`https://www.cardflare.gg/t/${token}`)).toBe(token);
    expect(readHandshake(token)).toBe(token);
    expect(readHandshake(`https://evil.example/t/${token}`)).toBeNull();
    expect(readHandshake("https://cardflare.gg/e/ABC123")).toBeNull();
  });

  it("is word for word the same module in the app", () => {
    expect(read("mobile/src/handshake-link.ts")).toBe(
      read("src/lib/trades/handshake-link.ts"),
    );
    expect(read("mobile/src/check-in-copy.ts")).toBe(
      read("src/lib/stores/check-in-copy.ts"),
    );
  });

  it("opens in the app from a phone's camera, and on the website otherwise", () => {
    expect(read("mobile/App.tsx")).toContain('Handshake: "t/:token"');
    expect(read("src/app/t/[token]/page.tsx")).toContain("<RedeemHandshake");
  });
});

describe("who shows it, who scans it", () => {
  const lib = read("src/lib/trades/thread-trades.ts");

  it("is shown only by the side who said it, and scanned only by the other", () => {
    expect(lib).toContain("trade.proposed_by !== viewerId");
    expect(lib).toContain(
      'if (trade.proposed_by === viewerId) return { ok: false, reason: "own-code" };',
    );
  });

  it("marks a scanned trade in person, which is what pays the full amount", () => {
    expect(lib).toContain("inPerson ? { acknowledged_at: at, in_person_at: at }");
    expect(read("src/lib/players/embers.ts")).toContain(
      "inPerson: trade.thread_id ? Boolean(trade.in_person_at) : true,",
    );
    expect(read("supabase/migrations/20261129120000_trade_in_person.sql")).toContain(
      "add column if not exists in_person_at timestamptz",
    );
  });
});

describe("both platforms", () => {
  it("count down beside the code and celebrate with what it paid", () => {
    for (const path of [
      "src/components/trades/handshake.tsx",
      "mobile/src/handshake.tsx",
    ]) {
      const source = read(path);
      expect(source, path).toMatch(/New code in \$?\{seconds\}s/);
      expect(source, path).toContain("tradeBurst(done)");
    }
    for (const path of [
      "src/components/trades/ember-burst.tsx",
      "mobile/src/ember-burst.tsx",
    ]) {
      const source = read(path);
      expect(source, path).toContain('title: "Trade confirmed"');
      expect(source, path).toContain('"CardFlare Ultra store · 5×"');
      expect(source, path).toContain("const SPARKS = 12;");
    }
  });

  it("check in at a store: by being there, from the store banner on both", () => {
    expect(read("src/app/nights/page.tsx")).toContain("<StoreBanner signedIn=");
    expect(read("src/components/stores/store-banner.tsx")).toContain(
      "checkInAction(found.latitude, found.longitude)",
    );
    expect(read("mobile/src/youre-here.tsx")).toContain(
      "checkInHere(position.latitude",
    );
  });
});
