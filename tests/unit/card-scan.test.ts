import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  collectorValue,
  rankScan,
  scanReadLine,
  scanScore,
  suggestedPrinting,
} from "@/lib/cards/scan-rules";

/**
 * The card scanner: a photo is read by a vision model, the catalogue
 * decides which card it is, and only admins (then Pro) may ask. The
 * founder (2026-10-09): "We can make that a pro feature to cover the
 * cost."
 */

const root = resolve(import.meta.dirname, "../..");
const read = (path: string) => readFileSync(join(root, path), "utf8");

describe("reading a collector number", () => {
  it("finds the card's own number in every game's way of printing it", () => {
    expect(collectorValue("199/165")).toBe(199);
    expect(collectorValue("OP01-001")).toBe(1);
    expect(collectorValue("WTR001")).toBe(1);
    expect(collectorValue("OGN-001/298")).toBe(1);
    expect(collectorValue("0123")).toBe(123);
    expect(collectorValue("mkm-123")).toBe(123);
    expect(collectorValue("")).toBeNull();
  });

  it("ranks the number over the name, and the set code over a shared number", () => {
    const read = { number: "025/198", setCode: "SVI" };
    const ranked = rankScan(read, [
      { id: "a", canonicalCardNumber: "MEW-025" },
      { id: "b", canonicalCardNumber: "PAL-063" },
      { id: "c", canonicalCardNumber: "SVI-025" },
    ]);
    expect(ranked.map((card) => card.id)).toEqual(["c", "a", "b"]);
    expect(scanScore({ number: "OP01-001", setCode: "" }, "OP01-001")).toBe(5);
  });

  it("suggests a printing only when the set code names one", () => {
    const printings = [
      { id: "p1", setCode: "OP01" },
      { id: "p2", setCode: "EB01" },
    ];
    expect(suggestedPrinting("EB01", printings)).toBe("p2");
    expect(suggestedPrinting("", printings)).toBeNull();
    expect(suggestedPrinting("ZZZ", printings)).toBeNull();
  });

  it("says what it read, so a wrong read is plain", () => {
    expect(scanReadLine({ name: "Charizard ex", number: "199/165" })).toBe(
      "Read: Charizard ex · 199/165",
    );
    expect(scanReadLine({ name: "", number: "" })).toBe("");
  });
});

/* ---- The server, with the database and Scrydex faked --------------- */

const adminRow = vi.fn();
const playerRow = vi.fn();
const recognise = vi.fn();
const inserted: unknown[] = [];

/* Cards already read for this account, as the card_scans count returns it. */
let used = 0;
let sinceAsked: string | null = null;

function chain(result: () => unknown) {
  const self: Record<string, unknown> = {};
  for (const name of ["select", "eq", "in", "order"]) self[name] = () => self;
  self.gte = (_column: string, value: string) => {
    sinceAsked = value;
    return self;
  };
  self.insert = async (rows: unknown) => {
    inserted.push(rows);
    return { error: null };
  };
  self.then = (resolve: (value: unknown) => unknown) =>
    resolve({ count: used, data: [] });
  self.maybeSingle = async () => result();
  return self;
}

vi.mock("@/lib/supabase/admin", () => ({
  isSupabaseConfigured: () => true,
  getSupabaseAdmin: () => ({
    from: (table: string) =>
      table === "admin_users"
        ? chain(adminRow)
        : table === "players"
          ? chain(playerRow)
          : chain(() => ({ data: null, error: null })),
  }),
}));

let configured = true;
vi.mock("@/lib/cards/scrydex-vision", () => ({
  visionConfigured: () => configured,
  recogniseCard: (bytes: Uint8Array, mediaType: string) => recognise(bytes, mediaType),
}));

const scan = await import("@/lib/cards/scan");

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 5, 6, 7, 8]);
const who = { playerId: "player-1", userId: "user-1" };

const zoro = {
  card: {
    id: "card-op",
    exactName: "Roronoa Zoro",
    canonicalCardNumber: "OP01-025",
    printings: [],
  },
  printingId: null,
};
const seen = (over: Record<string, unknown> = {}) => ({
  matches: [zoro],
  sure: true,
  printingSettled: true,
  read: {
    found: true,
    game: "one-piece",
    name: "Roronoa Zoro",
    englishName: "Roronoa Zoro",
    number: "OP01-025",
    setCode: "",
  },
  paid: true,
  ...over,
});

beforeEach(() => {
  configured = true;
  used = 0;
  sinceAsked = null;
  inserted.length = 0;
  vi.stubEnv("CARD_SCANNER_OPEN", "");
  vi.stubEnv("CARD_SCANNER_FOR_PRO", "");
  for (const fn of [adminRow, playerRow, recognise]) fn.mockReset();
  adminRow.mockReturnValue({ data: { user_id: "user-1" }, error: null });
  playerRow.mockReturnValue({ data: { tier: "free" }, error: null });
  recognise.mockResolvedValue(seen());
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("who may scan", () => {
  it("is nobody without Scrydex, so no button is ever drawn that cannot work", async () => {
    configured = false;
    expect(await scan.scannerAccess(who)).toBeNull();
  });

  it("is admins only until the scanner is opened", async () => {
    expect(await scan.scannerAccess(who)).toBe("on");
    adminRow.mockReturnValue({ data: null, error: null });
    playerRow.mockReturnValue({ data: { tier: "pro" }, error: null });
    expect(await scan.scannerAccess(who)).toBeNull();
  });

  it("opens with one setting: pages for Pro, the door for everyone else", async () => {
    vi.stubEnv("CARD_SCANNER_OPEN", "on");
    adminRow.mockReturnValue({ data: null, error: null });
    playerRow.mockReturnValue({ data: { tier: "pro" }, error: null });
    expect(await scan.scannerAccess(who)).toBe("on");
    playerRow.mockReturnValue({ data: { tier: "free" }, error: null });
    expect(await scan.scannerAccess(who)).toBe("pro-door");
  });

  it("refuses a scan from someone who may not, before Scrydex is asked", async () => {
    adminRow.mockReturnValue({ data: null, error: null });
    expect(await scan.scanCard(who, JPEG)).toEqual({
      ok: false,
      reason: "not-allowed",
    });
    expect(recognise).not.toHaveBeenCalled();
  });
});

describe("a scan", () => {
  it("refuses bytes that are not a photo without asking Scrydex", async () => {
    expect(await scan.scanCard(who, new Uint8Array([1, 2, 3, 4]))).toEqual({
      ok: false,
      reason: "no-card",
    });
    expect(recognise).not.toHaveBeenCalled();
  });

  it("is Scrydex's answer: its cards, sure or not, for the player to confirm", async () => {
    const outcome = await scan.scanCard(who, JPEG);
    expect(recognise).toHaveBeenCalledWith(JPEG, "image/jpeg");
    expect(outcome).toMatchObject({ ok: true, sure: true, matches: [zoro] });
    recognise.mockResolvedValue(seen({ sure: false }));
    expect(await scan.scanCard(who, JPEG)).toMatchObject({ ok: true, sure: false });
  });

  it("says it could not tell when Scrydex saw nothing we carry", async () => {
    recognise.mockResolvedValue(
      seen({
        matches: [],
        sure: false,
        read: {
          found: false,
          game: "other",
          name: "",
          englishName: "",
          number: "",
          setCode: "",
        },
      }),
    );
    expect(await scan.scanCard(who, JPEG)).toMatchObject({
      ok: false,
      reason: "not-found",
    });
  });

  it("answers unavailable when Scrydex cannot be reached", async () => {
    recognise.mockResolvedValue("failed");
    expect(await scan.scanCard(who, JPEG)).toEqual({
      ok: false,
      reason: "unavailable",
    });
  });

  it("never asks an AI reader", () => {
    const source = read("src/lib/cards/scan.ts");
    expect(source).not.toContain("@anthropic-ai/sdk");
    expect(source).not.toContain("readCard(");
  });
});

describe("the boundaries", () => {
  it("keeps the keys on the server", () => {
    const source = read("src/lib/cards/scan.ts");
    expect(source.startsWith('import "server-only";')).toBe(true);
    expect(read("src/lib/cards/scan-rules.ts")).not.toMatch(/import /);
  });

  it("asks the gate before the app sends a single piece, and drops the pieces after", () => {
    const route = read("src/app/api/v1/cards/scan/route.ts");
    const begin = route.slice(route.indexOf('if (body.action === "begin")'));
    expect(begin.indexOf("scanRights(player)")).toBeLessThan(
      begin.indexOf("randomUUID"),
    );
    expect(route).toContain("removeUploads(pathsOf.flat())");
  });

  it("is a Pro capability", () => {
    expect(read("src/lib/tiers/pro/index.ts")).toContain("cardScanner: true");
  });
});

describe("the key", () => {
  it("never reaches a log, whatever the error quotes", () => {
    const quoted =
      'Headers.append: "sk-ant-usr-abc_DEF-123\nghi-456" is an invalid header value.';
    const cleaned = scan.withoutKeys(quoted);
    expect(cleaned).not.toContain("abc_DEF");
    expect(cleaned).not.toContain("ghi-456");
    expect(cleaned).toContain("sk-ant-[hidden]");
  });
});

describe("the allowance", () => {
  beforeEach(() => {
    vi.stubEnv("CARD_SCANNER_OPEN", "on");
    adminRow.mockReturnValue({ data: null, error: null });
    playerRow.mockReturnValue({ data: { tier: "free" }, error: null });
  });

  it("gives a free player three scans, once ever, and pages behind Pro", async () => {
    expect(await scan.scanRights(who)).toMatchObject({
      singles: "on",
      singlesLeft: 3,
      pages: "pro-door",
      monthLeft: null,
    });
    /* Ever: no window on the count. */
    expect(sinceAsked).toBeNull();
    used = 3;
    expect(await scan.scanRights(who)).toMatchObject({
      singles: "used-up",
      singlesLeft: 0,
    });
    expect(await scan.scanCard(who, JPEG)).toEqual({
      ok: false,
      reason: "daily-singles",
    });
    expect(recognise).not.toHaveBeenCalled();
  });

  it("gives Pro 300 a month, counted over thirty days", async () => {
    playerRow.mockReturnValue({ data: { tier: "pro" }, error: null });
    used = 120;
    expect(await scan.scanRights(who)).toMatchObject({
      singles: "on",
      singlesLeft: null,
      pages: "on",
      monthLeft: 180,
    });
    const days = (Date.now() - Date.parse(sinceAsked ?? "")) / 86_400_000;
    expect(Math.round(days)).toBe(30);
    used = 300;
    expect(await scan.scanCard(who, JPEG)).toEqual({
      ok: false,
      reason: "monthly-scans",
    });
  });

  it("gives admins everything, with no count", async () => {
    adminRow.mockReturnValue({ data: { user_id: "user-1" }, error: null });
    expect(await scan.scanRights(who)).toMatchObject({
      singles: "on",
      singlesLeft: null,
      pages: "on",
      monthLeft: null,
    });
  });

  it("counts a paid read, and not an answer kept from the same photo", async () => {
    await scan.scanCard(who, JPEG);
    expect(inserted).toEqual([[{ player_id: "player-1" }]]);
    recognise.mockResolvedValue(seen({ paid: false }));
    await scan.scanCard(who, JPEG);
    expect(inserted).toHaveLength(1);
  });

  it("keeps the count: the free scans are once, not once a day", () => {
    const jobs = read("src/lib/cards/page-jobs.ts");
    expect(jobs).not.toMatch(/from\("card_scans"\)\s*\.delete\(\)/);
  });
});
