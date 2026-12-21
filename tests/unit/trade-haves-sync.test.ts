import { beforeEach, describe, expect, it, vi } from "vitest";

import { FakeDb } from "../helpers/fake-supabase";

/**
 * The Have list is what matching reads, and it is derived from the
 * binders up for trade. It stopped at 200 cards while a player can put
 * 4000 up, so the rest matched nobody. Now it is kept as a set, whole.
 */

const db = new FakeDb();
const looked: { playerId: string; cards: string[] | undefined }[] = [];
const found: string[] = [];
const later: Promise<unknown>[] = [];

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/admin", () => ({
  isSupabaseConfigured: () => true,
  getSupabaseAdmin: () => ({ from: db.from }),
}));
vi.mock("@/lib/nearby/matching", () => ({
  afterHolderChanged: async (playerId: string, cards?: string[]) => {
    looked.push({ playerId, cards });
  },
}));
vi.mock("@/lib/players/found", () => ({
  markCardFound: async (_playerId: string, cardId: string) => {
    found.push(cardId);
    return 1;
  },
}));
vi.mock("@/lib/players/accounts", () => ({
  sessionForPlayer: async (id: string) =>
    db.rows("player_sessions").find((row) => row.player_id === id) ?? null,
  linkSessionToPlayer: async () => {},
}));
vi.mock("@/lib/after-response", () => ({
  afterResponse: (task: () => Promise<unknown>) => later.push(task()),
}));

const binders = await import("@/lib/binder/binder");
const { heldCards, listBinder } = await import("@/lib/lists/repository");
const { MAX_HAVES } = await import("@/lib/lists/schema");

let me = 0;
let player = "";

const settle = async () => {
  while (later.length) await later.shift();
};

function binder(id: string, forTrade: boolean, cards: Record<string, number>[] = []) {
  db.add("binders", {
    id,
    player_id: player,
    name: id,
    for_trade: forTrade,
    is_public: forTrade,
    cover: "charcoal",
    position: 0,
    created_at: "2026-01-01T00:00:00Z",
  });
  let pocket = 0;
  for (const card of cards)
    for (const [cardId, quantity] of Object.entries(card))
      db.add("binder_cards", {
        binder_id: id,
        card_id: cardId,
        printing_id: null,
        quantity,
        position: pocket++,
        note: null,
        created_at: "2026-02-01T00:00:00Z",
      });
}

const many = (from: number, count: number) =>
  Array.from({ length: count }, (_, at) => ({ [`c${from + at}`]: 1 }));
const haves = () => db.rows("player_cards");

beforeEach(() => {
  /* A fresh player each time: the check remembers who it has seen. */
  player = `p${++me}`;
  db.tables = {};
  db.calls = [];
  looked.length = 0;
  found.length = 0;
  later.length = 0;
  db.add("players", { id: player, display_name: "Maya" });
  db.add("player_sessions", { id: "s1", player_id: player });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("the Have list as a set", () => {
  it("allows everything the binders can hold", () => {
    expect(MAX_HAVES).toBe(binders.MAX_BINDERS * binders.MAX_BINDER_CARDS);
  });

  it("takes every card of a binder put up for trade, past the old 200", async () => {
    for (let at = 0; at < 260; at += 1)
      db.add("player_cards", {
        player_session_id: "s1",
        card_id: `old${at}`,
        printing_id: null,
        quantity: 1,
        local_trade: true,
      });
    binder("trades", true, [{ x: 1 }]);
    binder("big", false, many(0, 200));
    db.calls = [];

    await binders.saveBinderSettings(player, "Maya", { forTrade: true }, "big");
    await settle();

    expect(haves()).toHaveLength(460);
    /* One read and one write of the list, however many cards. */
    expect(db.count("player_cards.upsert")).toBeLessThanOrEqual(2);
    expect(db.count("player_cards.select")).toBeLessThanOrEqual(4);
    /* And one look for people nearby, not two hundred. */
    expect(looked).toHaveLength(1);
    expect(looked[0]!.cards).toHaveLength(200);
  });

  it("adds up a binder's pockets, takes the most any one binder holds, and dates it", async () => {
    binder("a", true, [{ luffy: 2 }, { luffy: 1 }]);
    binder("b", true, [{ luffy: 2 }]);
    await binders.addBinderCards(player, "Maya", "b", [
      { cardId: "luffy", printingId: null, quantity: 5 },
    ]);
    expect(haves()).toMatchObject([
      { card_id: "luffy", quantity: 7, local_trade: true },
    ]);
    expect(haves()[0]!.created_at).toBe("2026-02-01T00:00:00Z");
  });

  it("takes cards off when the last binder with them goes, and keeps the rest", async () => {
    binder("a", true, [{ shared: 1 }]);
    binder("b", true, [{ shared: 1 }, { only: 1 }, { offered: 1 }]);
    db.rows("binders")[0]!.created_at = "2025-01-01T00:00:00Z";
    for (const card_id of ["shared", "only", "offered", "posted"])
      db.add("player_cards", {
        player_session_id: "s1",
        card_id,
        printing_id: null,
        quantity: 1,
        local_trade: true,
        note: "NM",
      });
    db.add("flares", {
      player_id: player,
      player_session_id: null,
      card_id: "offered",
      status: "open",
      intent: "showcase",
    });
    await binders.saveBinderSettings(player, "Maya", { forTrade: false }, "b");
    await settle();

    /* "posted" is on the list for another reason, and stays. */
    expect(
      haves()
        .map((row) => row.card_id)
        .sort(),
    ).toEqual(["posted", "shared"]);
    expect(haves().find((row) => row.card_id === "shared")!.note).toBe("NM");
    /* Only the card that was actually offered reads as gone. */
    expect(found).toEqual(["offered"]);
  });

  it("never reads a failed look at the binders as an empty one", async () => {
    binder("a", true, [{ luffy: 1 }, { zoro: 1 }]);
    db.add("player_cards", {
      player_session_id: "s1",
      card_id: "zoro",
      printing_id: null,
      quantity: 1,
      local_trade: true,
    });
    const zoro = db.rows("binder_cards")[1]!;
    db.fail("binder_cards", "select");
    await binders.setBinderCardQuantity(player, "Maya", String(zoro.id), "a", 3);
    expect(haves()).toHaveLength(1);
  });
});

describe("lists that were cut off before", () => {
  it("are filled in when the owner next opens their binders, once and quietly", async () => {
    for (let at = 0; at < 6; at += 1) binder(`b${at}`, true, many(at * 200, 200));
    for (const [at, card] of many(0, 200).entries())
      db.add("player_cards", {
        player_session_id: "s1",
        card_id: Object.keys(card)[0],
        printing_id: null,
        quantity: 1,
        /* One switched off by hand: "Not trading this anymore". */
        local_trade: at !== 7,
      });

    await binders.listBinders(player, player);
    await settle();
    expect(haves()).toHaveLength(1200);
    expect(haves().filter((row) => !row.local_trade)).toHaveLength(1);
    expect(looked).toEqual([]);
    /* Dated by the binder, not by today. */
    expect(haves()[900]!.created_at).toBe("2026-02-01T00:00:00Z");

    db.calls = [];
    await binders.listBinders(player, player);
    await settle();
    expect(db.count("player_cards.select")).toBe(0);
  });

  it("looks again next time when it could not finish", async () => {
    binder("a", true, many(0, 3));
    db.fail("player_cards", "upsert");
    expect(await binders.repairTradeHaves(player)).toBe(0);
    expect(await binders.repairTradeHaves(player)).toBe(3);
    expect(await binders.repairTradeHaves(player)).toBe(0);
  });

  it("is not run for somebody else looking", async () => {
    binder("a", true, many(0, 3));
    await binders.listBinders(player, "stranger");
    await settle();
    expect(haves()).toEqual([]);
  });
});

describe("reading a long Have list", () => {
  it("returns every card, past the 1000-row answer", async () => {
    for (let at = 0; at < 2300; at += 1)
      db.add("player_cards", {
        player_session_id: "s1",
        card_id: `c${at}`,
        printing_id: null,
        quantity: 1,
        local_trade: true,
        created_at: "2026-02-01T00:00:00Z",
      });
    expect(new Set((await heldCards("s1")).map((card) => card.cardId)).size).toBe(2300);
    expect(new Set((await listBinder("s1")).map((card) => card.cardId)).size).toBe(
      2300,
    );
  });
});
