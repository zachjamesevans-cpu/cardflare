import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Two people tap at the same moment, and a tap is sent again after a
 * dropped answer. Against a small table store that answers every request
 * a little later than it was asked, so the two confirms really do
 * interleave, and that refuses a second row with the same id the way the
 * database does.
 */

type Row = Record<string, unknown>;
type Answer = { data: unknown; error: { code: string; message: string } | null };

const db: Record<string, Row[]> = {};
let unique: Record<string, (row: Row, other: Row) => boolean> = {};
let clock = 0;
/* A different number of ticks each time, the same on every run. */
let seed = 1;
const jitter = async () => {
  seed = (seed * 48271) % 2147483647;
  for (let tick = seed % 7; tick >= 0; tick -= 1) await Promise.resolve();
};

class Query implements PromiseLike<Answer> {
  private tests: ((row: Row) => boolean)[] = [];
  private write: ["insert" | "update" | "delete", Row | Row[]] | null = null;
  private returning = false;
  private one = false;
  private most = Infinity;
  private sort: { column: string; up: boolean } | null = null;
  constructor(private table: string) {}
  select() {
    this.returning = true;
    return this;
  }
  insert(rows: Row | Row[]) {
    this.write = ["insert", rows];
    return this;
  }
  update(fields: Row) {
    this.write = ["update", fields];
    return this;
  }
  delete() {
    this.write = ["delete", {}];
    return this;
  }
  private where(test: (row: Row) => boolean) {
    this.tests.push(test);
    return this;
  }
  eq = (column: string, value: unknown) => this.where((row) => row[column] === value);
  in = (column: string, values: unknown[]) =>
    this.where((row) => values.includes(row[column]));
  is = (column: string, value: unknown) =>
    this.where((row) => (row[column] ?? null) === value);
  not = (column: string, _is: string, value: unknown) =>
    this.where((row) => (row[column] ?? null) !== value);
  gt = (column: string, value: number) =>
    this.where((row) => (row[column] as number) > value);
  /* Only ever "owned by this player", by account or by session. */
  or = (filter: string) =>
    this.where((row) =>
      filter.includes(String(row.player_id ?? row.player_session_id)),
    );
  order(column: string, options?: { ascending?: boolean }) {
    this.sort ??= { column, up: options?.ascending !== false };
    return this;
  }
  limit(count: number) {
    this.most = count;
    return this;
  }
  maybeSingle() {
    this.one = true;
    return this;
  }
  single = () => this.maybeSingle();

  private run(): Answer {
    const rows = (db[this.table] ??= []);
    const hits = rows.filter((row) => this.tests.every((test) => test(row)));
    let out: Row[] = hits;
    if (this.write?.[0] === "insert") {
      const added = [this.write[1]].flat().map((row) => ({
        id: `${this.table}-${(clock += 1)}`,
        acknowledged_at: null,
        paid_at: null,
        disputed_at: null,
        binder_settled_at: null,
        wants_settled_at: null,
        closed_at: null,
        confirmed_at: new Date().toISOString(),
        created_at: new Date().toISOString(),
        ...row,
      }));
      const clash = added.some((row) =>
        rows.some(
          (other) => other.id === row.id || unique[this.table]?.(row, other) === true,
        ),
      );
      if (clash)
        return { data: null, error: { code: "23505", message: "duplicate key" } };
      rows.push(...added);
      out = added;
    } else if (this.write?.[0] === "update") {
      for (const row of hits) Object.assign(row, this.write[1]);
    } else if (this.write?.[0] === "delete") {
      db[this.table] = rows.filter((row) => !hits.includes(row));
    }
    if (this.sort) {
      const { column, up } = this.sort;
      out = [...out].sort(
        (a, b) => String(a[column]).localeCompare(String(b[column])) * (up ? 1 : -1),
      );
    }
    out = out.slice(0, this.most).map((row) => ({ ...row }));
    if (this.write && !this.returning) return { data: null, error: null };
    return { data: this.one ? (out[0] ?? null) : out, error: null };
  }

  then<A, B>(
    done?: ((value: Answer) => A | PromiseLike<A>) | null,
    failed?: ((reason: unknown) => B | PromiseLike<B>) | null,
  ) {
    return jitter()
      .then(() => this.run())
      .then(done, failed);
  }
}

const moved = vi.fn();
const sent = vi.fn();
const told = vi.fn();

vi.mock("@/lib/supabase/admin", () => ({
  isSupabaseConfigured: () => true,
  getSupabaseAdmin: () => ({ from: (table: string) => new Query(table) }),
}));
vi.mock("@/lib/notifications/notify", () => ({
  notifyThreadTrade: async (...args: unknown[]) => void told(...args),
}));
vi.mock("@/lib/players/embers", () => ({ awardTradeEmbers: async () => {} }));
vi.mock("@/lib/players/hunts", () => ({ recordTradeFound: async () => {} }));
vi.mock("@/lib/players/safety", () => ({ blockedBetween: async () => false }));
vi.mock("@/lib/local/pairs", () => ({ conversationIdFor: async (id: string) => id }));
vi.mock("@/lib/local/threads", () => ({
  sendCardsMessage: async (...args: unknown[]) => void sent(...args),
}));
vi.mock("@/lib/players/accounts", () => ({
  sessionsForPlayers: async (ids: string[]) =>
    new Map(ids.map((id) => [`session-${id}`, id])),
}));
vi.mock("@/lib/players/wants", () => ({
  doneWantKeys: async () => new Set<string>(),
  wantKey: (card: string, printing: string | null) => `${card}|${printing ?? ""}`,
}));
vi.mock("@/lib/trades/repository", () => ({ disputeTrade: async () => true }));
vi.mock("@/lib/binder/binder", () => ({
  adjustBinderCard: async (
    player: string,
    _name: string,
    change: { cardId: string; delta: number },
  ) => {
    moved(player, change.cardId, change.delta);
    return change.delta;
  },
  listBinders: async () => [],
  tradeBinderFor: async () => "trades",
  tradeHoldings: async (player: string, cardId: string) => [
    { binderId: `binder-${player}`, cardId, printingId: null, quantity: 5 },
  ],
}));

const { proposeThreadTrade } = await import("@/lib/trades/thread-trades");
const { haveItBody } = await import("@/lib/local/offer-message");

const CHAT = "chat";
const MAYA = "maya";
const ZACH = "zach";

beforeEach(() => {
  for (const table of Object.keys(db)) delete db[table];
  unique = {
    /* trades_one_pending_per_thread_idx */
    trades: (row, other) =>
      row.thread_id === other.thread_id &&
      !row.acknowledged_at &&
      !other.acknowledged_at &&
      !other.disputed_at,
  };
  for (const spy of [moved, sent, told]) spy.mockClear();
  db.flare_threads = [
    {
      id: CHAT,
      flare_id: null,
      want_id: null,
      author_player_id: MAYA,
      responder_player_id: ZACH,
      closed_at: null,
    },
  ];
  db.players = [
    { id: MAYA, display_name: "Maya" },
    { id: ZACH, display_name: "Zach" },
  ];
  db.cards = ["luffy", "zoro"].map((id) => ({
    id,
    exact_name: id,
    canonical_card_number: "OP01-001",
  }));
});

const offerUp = () => {
  db.binder_cards = [
    { id: "e1", binder_id: "bm", card_id: "luffy", printing_id: null, quantity: 1 },
    { id: "e2", binder_id: "bz", card_id: "zoro", printing_id: null, quantity: 1 },
  ];
  db.trade_offers = [
    {
      id: "offer",
      thread_id: CHAT,
      proposer_id: ZACH,
      receiver_id: MAYA,
      status: "agreed",
      proposer_gets: [{ entryId: "e1", quantity: 1 }],
      receiver_gets: [{ entryId: "e2", quantity: 1 }],
      trade_id: null,
      round: 2,
    },
  ];
};

const haveUp = (cards: string[]) => {
  db.flare_messages = [
    {
      id: "message",
      thread_id: CHAT,
      sender_player_id: MAYA,
      body: haveItBody(cards, [], null),
      created_at: new Date(Date.now() - 60_000).toISOString(),
      card_id: cards[0],
      card_ids: cards,
      printing_ids: cards.map(() => null),
      give_count: null,
    },
  ];
};

/** What "Confirm trade" sends: the first card they get, as their screen has it. */
const confirmOffer = (viewer: string) =>
  proposeThreadTrade(CHAT, viewer, {
    cardId: viewer === MAYA ? "zoro" : "luffy",
    got: true,
    quantity: 2,
    offerId: "offer",
  });

/** One trade: one row, every card moved once, one line in the chat. */
function tradedOnce(cardsOut: [string, string][]) {
  expect(db.trades).toHaveLength(1);
  expect(db.trades[0].acknowledged_at).toBeTruthy();
  expect(
    moved.mock.calls.map(([player, card, by]) => [player, card, by]).sort(),
  ).toEqual(cardsOut.map(([player, card]) => [player, card, -1]).sort());
  expect(sent).toHaveBeenCalledTimes(1);
  expect(told.mock.calls.length).toBeLessThanOrEqual(1);
}

describe("confirming an agreed offer", () => {
  it.each(Array.from({ length: 40 }, (_, round) => round + 1))(
    "is one trade when both tap at once (run %i)",
    async (round) => {
      seed = round * 7919;
      offerUp();
      const [first, second] = await Promise.all([
        confirmOffer(MAYA),
        confirmOffer(ZACH),
      ]);
      expect(first.ok && second.ok).toBe(true);
      if (first.ok && second.ok) {
        expect(first.trade.id).toBe(second.trade.id);
        expect(second.trade.status).toBe("confirmed");
      }
      tradedOnce([
        [MAYA, "luffy"],
        [ZACH, "zoro"],
      ]);
      expect(db.trade_offers[0].trade_id).toBe(db.trades[0].id);
    },
  );

  it("hands a retry the trade that stands and moves nothing more", async () => {
    offerUp();
    const first = await confirmOffer(MAYA);
    const again = await confirmOffer(MAYA);
    expect(first.ok && again.ok && first.trade.id === again.trade.id).toBe(true);
    tradedOnce([
      [MAYA, "luffy"],
      [ZACH, "zoro"],
    ]);
  });

  it("refuses an offer that is not agreed, or not theirs", async () => {
    offerUp();
    db.trade_offers[0].status = "open";
    await expect(confirmOffer(MAYA)).resolves.toEqual({
      ok: false,
      reason: "not-found",
    });
    expect(db.trades ?? []).toHaveLength(0);
    expect(moved).not.toHaveBeenCalled();
  });
});

describe('"We traded" on an "I have it"', () => {
  it.each(Array.from({ length: 40 }, (_, round) => round + 1))(
    "is one trade for all its cards when both tap at once (run %i)",
    async (round) => {
      seed = round * 104729;
      haveUp(["luffy", "zoro"]);
      const answers = await Promise.all([
        proposeThreadTrade(CHAT, MAYA, { messageId: "message", quantity: 1 }),
        proposeThreadTrade(CHAT, ZACH, { messageId: "message", quantity: 1 }),
      ]);
      expect(answers.map((answer) => answer.ok)).toEqual([true, true]);
      /* Both cards leave whoever said "I have it", whoever tapped. */
      tradedOnce([
        [MAYA, "luffy"],
        [MAYA, "zoro"],
      ]);
      expect(
        db.trade_binder_moves
          .filter((move) => move.kind === "in")
          .map((move) => move.player_id),
      ).toEqual([ZACH, ZACH]);
    },
  );

  it("takes the card off the receiver's Flare and saved want, once", async () => {
    haveUp(["luffy"]);
    db.flares = [
      {
        id: "flare",
        player_id: ZACH,
        card_id: "luffy",
        printing_id: null,
        status: "open",
        intent: "want",
        quantity: 1,
        found_quantity: 0,
        hunt_request_id: null,
        created_at: "2026-12-01",
      },
    ];
    db.player_wants = [
      { id: "want", player_id: ZACH, card_id: "luffy", printing_id: null, quantity: 1 },
    ];
    await Promise.all([
      proposeThreadTrade(CHAT, ZACH, { messageId: "message", quantity: 1 }),
      proposeThreadTrade(CHAT, MAYA, { messageId: "message", quantity: 1 }),
    ]);
    expect(db.flares[0]).toMatchObject({ status: "traded", found_quantity: 1 });
    expect(db.player_wants).toHaveLength(0);
    expect(db.trade_closures).toHaveLength(1);

    const { undoClosures } = await import("@/lib/trades/trade-closures");
    await Promise.all([
      undoClosures(db.trades[0].id as string, ZACH),
      undoClosures(db.trades[0].id as string, ZACH),
    ]);
    expect(db.flares[0]).toMatchObject({ status: "open", found_quantity: 0 });
    expect(db.player_wants).toHaveLength(1);
  });

  it("will not confirm somebody else's message, or one that is an offer", async () => {
    haveUp(["luffy"]);
    db.flare_messages[0].give_count = 1;
    await expect(
      proposeThreadTrade(CHAT, ZACH, { messageId: "message", quantity: 1 }),
    ).resolves.toEqual({ ok: false, reason: "not-found" });
    expect(moved).not.toHaveBeenCalled();
  });
});
