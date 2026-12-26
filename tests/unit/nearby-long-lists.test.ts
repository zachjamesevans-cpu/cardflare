import { beforeEach, describe, expect, it, vi } from "vitest";

import { FakeDb } from "../helpers/fake-supabase";
import { everyRow, everyRowIn, ROW_CAP } from "@/lib/supabase/every-row";

/**
 * Matching with lists longer than one answer from the database holds.
 * The web API stops at 1000 rows without a word, so a big trader's later
 * cards, and a wanted card's older askers, were never compared.
 */

const db = new FakeDb();
const rung: string[] = [];

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/admin", () => ({
  isSupabaseConfigured: () => true,
  getSupabaseAdmin: () => ({ from: db.from }),
}));
vi.mock("@/lib/notifications/notify", () => ({
  /* Production keeps per-match rows off (the digest is the one notice);
     the matching behind them is kept, and tested here switched on. */
  NEARBY_MATCH_NOTICES: true,
  notifyNearbyMatch: async (match: { askKey: string; haveEntryId: string }) => {
    rung.push(match.askKey);
    db.add("notifications", {
      player_id: "holder",
      kind: "nearby-match",
      dedupe_key: `nearby:${match.askKey}:${match.haveEntryId}`,
    });
  },
}));
vi.mock("@/lib/players/accounts", () => ({
  sessionForPlayer: async (id: string) => ({ id: `session-${id}` }),
}));
vi.mock("@/lib/players/equips", () => ({ avatarWearFor: async () => new Map() }));
vi.mock("@/lib/players/safety", () => ({ blockedSet: async () => new Set() }));

const { afterHolderChanged, nearbyMatchesForHolder } =
  await import("@/lib/nearby/matching");

const uuid = (kind: string, at: number) =>
  `${kind}0000000-0000-4000-8000-${String(at).padStart(12, "0")}`;

function person(id: string, zip = "10001") {
  db.add("players", {
    id,
    display_name: id,
    postal_code: zip,
    nearby_matching: true,
    local_radius_miles: 25,
    avatar_url: null,
  });
}

const has = (at: number, card: string, printing: string | null = null) =>
  db.add("player_cards", {
    id: uuid("a", at),
    player_session_id: "session-holder",
    card_id: card,
    printing_id: printing,
    local_trade: true,
  });

beforeEach(() => {
  db.tables = {};
  rung.length = 0;
  person("holder");
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("nearby matching", () => {
  it("compares every card a big trader has up, not the first thousand", async () => {
    for (let at = 0; at < 2500; at += 1) has(at, `c${at}`);
    person("wanter", "10011");
    db.add("cards", {
      id: "c2499",
      exact_name: "Shanks",
      canonical_card_number: "OP09-004",
    });
    db.add("player_wants", { player_id: "wanter", card_id: "c2499", note: null });
    const matches = await nearbyMatchesForHolder("holder");
    expect(matches.map((match) => match.card.cardId)).toEqual(["c2499"]);
  });

  it("finds the person near you behind a thousand far away", async () => {
    has(1, "luffy");
    db.add("cards", { id: "luffy", exact_name: "Luffy", canonical_card_number: "1" });
    person("near", "10011");
    db.add("player_wants", {
      player_id: "near",
      card_id: "luffy",
      created_at: "2020-01-01T00:00:00Z",
    });
    for (let at = 0; at < 1100; at += 1) {
      person(`far${at}`, "90210");
      db.add("player_wants", { player_id: `far${at}`, card_id: "luffy" });
    }
    const matches = await nearbyMatchesForHolder("holder");
    expect(matches.map((match) => match.wanter.playerId)).toEqual(["near"]);
  });

  it("rings once per person per card, whatever printings are added later", async () => {
    has(5, "luffy");
    db.add("cards", { id: "luffy", exact_name: "Luffy", canonical_card_number: "1" });
    person("maya", "10011");
    db.add("player_wants", {
      id: uuid("b", 1),
      player_id: "maya",
      card_id: "luffy",
      printing_id: null,
    });
    await afterHolderChanged("holder", ["luffy"]);
    has(9, "luffy", "alt-art");
    await afterHolderChanged("holder", ["luffy"]);
    await afterHolderChanged("holder");
    expect(rung).toEqual([`want:${uuid("b", 1)}`]);
  });
});

describe("reading every row", () => {
  it("asks once for a short list and pages a full one", async () => {
    for (let at = 0; at < ROW_CAP - 1; at += 1) db.add("things", { n: at });
    db.calls = [];
    const read = () => db.from("things").select() as never;
    expect((await everyRow(read)).data).toHaveLength(ROW_CAP - 1);
    expect(db.count("things.select")).toBe(1);

    for (let at = 0; at < ROW_CAP + 1; at += 1) db.add("things", { n: at });
    const all = (await everyRow<{ id: string }>(read)).data;
    expect(new Set(all.map((row) => row.id)).size).toBe(2 * ROW_CAP);
  });

  it("keeps the rest when one slice fails, and says so", async () => {
    for (let at = 0; at < 10; at += 1) db.add("things", { n: at });
    const ids = db.rows("things").map((row) => String(row.id));
    db.fail("things", "select");
    const read = await everyRowIn(
      ids,
      (slice) => db.from("things").select().in("id", slice) as never,
      5,
    );
    expect(read.data).toHaveLength(5);
    expect(read.error).toEqual({ code: "XX000" });
    expect((await everyRowIn([], () => db.from("things") as never)).data).toEqual([]);
  });
});
