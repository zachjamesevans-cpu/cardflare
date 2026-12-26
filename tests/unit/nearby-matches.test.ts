import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * NEARBY MATCHES (2026-12-26): one ranked list of people near you who
 * match you, either or both ways, in place of Near you's two tabs.
 * Agreed with the founder after a design review: mutual first, New and
 * Earlier, the row opens the conversation, no prices.
 */

type Row = Record<string, unknown>;
const db: Record<string, Row[]> = {};
let blocked = new Set<string>();
/** The seen column before its migration has run. */
let noSeenColumn = false;

function query(table: string) {
  const filters: ((row: Row) => boolean)[] = [];
  let columns = "";
  let update: Row | null = null;
  let limit = Infinity;
  const rows = () => db[table] ?? [];
  const missing = () =>
    noSeenColumn &&
    table === "players" &&
    (columns.includes("nearby_matches_seen_at") ||
      Boolean(update && "nearby_matches_seen_at" in update));
  const result = () => {
    if (missing()) {
      return {
        data: null,
        error: {
          code: "42703",
          message: "column nearby_matches_seen_at does not exist",
        },
      };
    }
    const matching = rows().filter((row) => filters.every((keep) => keep(row)));
    if (update) {
      for (const row of matching) Object.assign(row, update);
      return { data: null, error: null };
    }
    return { data: matching.slice(0, limit), error: null };
  };
  const builder: Record<string, unknown> = {
    select: (cols?: string) => {
      columns = cols ?? "";
      return builder;
    },
    update: (values: Row) => {
      update = values;
      return builder;
    },
    eq: (column: string, value: unknown) => {
      filters.push((row) => row[column] === value);
      return builder;
    },
    neq: (column: string, value: unknown) => {
      filters.push((row) => row[column] !== value);
      return builder;
    },
    in: (column: string, values: unknown[]) => {
      filters.push((row) => values.includes(row[column]));
      return builder;
    },
    is: (column: string, value: unknown) => {
      filters.push((row) => (row[column] ?? null) === value);
      return builder;
    },
    not: (column: string, _op: string, value: unknown) => {
      filters.push((row) => (row[column] ?? null) !== value);
      return builder;
    },
    gt: (column: string, value: string) => {
      filters.push((row) => String(row[column]) > value);
      return builder;
    },
    or: () => builder,
    order: () => builder,
    limit: (count: number) => {
      limit = count;
      return builder;
    },
    maybeSingle: () => {
      const outcome = result();
      return Promise.resolve({
        data: Array.isArray(outcome.data) ? (outcome.data[0] ?? null) : outcome.data,
        error: outcome.error,
      });
    },
    then: (resolve: (value: unknown) => unknown) =>
      Promise.resolve(result()).then(resolve),
  };
  return builder;
}

vi.mock("@/lib/supabase/admin", () => ({
  isSupabaseConfigured: () => true,
  getSupabaseAdmin: () => ({ from: query }),
}));
vi.mock("@/lib/players/safety", () => ({
  blockedBetween: async (a: string, b: string) => blocked.has(a) || blocked.has(b),
  blockedSet: async () => new Set(blocked),
}));
vi.mock("@/lib/players/equips", () => ({ avatarWearFor: async () => new Map() }));
vi.mock("@/lib/api/auth", () => ({
  apiPlayer: async (request: Request) =>
    request.headers.get("authorization") ? { playerId: "viewer" } : null,
  unauthorized: () => new Response("{}", { status: 401 }),
}));
vi.mock("@/components/players/player-avatar", () => ({
  PlayerAvatar: ({ displayName }: { displayName: string }) =>
    createElement("span", { "data-face": displayName }),
}));

const rank = await import("@/lib/nearby/matches-rank");
const { nearbyMatchesFor, markMatchesSeen } = await import("@/lib/nearby/matches");
const { digestCopy } = await import("@/lib/nearby/digest-copy");
const { digestPeopleSince } = await import("@/lib/notifications/nearby-digest");
const shared = await import("@/lib/nearby/shared");
const { MatchesEntryRow } = await import("@/components/nearby/matches-entry");

const NOW = new Date("2026-12-26T12:00:00.000Z");
const RECENT = "2026-12-26T08:00:00.000Z";
const OLD = "2026-12-20T08:00:00.000Z";
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

const face = (playerId: string): import("@/lib/nearby/matches-rank").MatchFace => ({
  playerId,
  displayName: playerId[0].toUpperCase() + playerId.slice(1),
  avatarUrl: null,
  frame: null,
  ring: null,
  aura: null,
  ringArt: null,
  auraArt: null,
});
const card = (cardId: string, matchedAt: string, extra: Partial<Row> = {}) => ({
  cardId,
  printingId: null,
  cardName: cardId[0].toUpperCase() + cardId.slice(1),
  cardNumber: "OP01-001",
  printingLabel: null,
  imageUrl: null,
  matchedAt,
  ...extra,
});
const pairing = (
  who: string,
  miles: number,
  c: ReturnType<typeof card>,
  note?: string,
) => ({
  player: face(who),
  miles,
  card: c,
  note,
});

describe("merging both directions per person", () => {
  const since = "2026-12-25T12:00:00.000Z";
  const people = rank.mergeMatches({
    wants: [
      pairing("kaito", 3, card("perona", OLD), "for my deck"),
      pairing("jordan", 1, card("shanks", OLD)),
      pairing("ana", 8, card("nami", RECENT)),
    ],
    has: [
      pairing("kaito", 3, card("shanks", OLD)),
      pairing("maya", 5, card("luffy", OLD)),
      pairing("maya", 5, card("zoro", OLD)),
      pairing("leo", 9, card("law", RECENT)),
    ],
    since,
    threads: new Map([["maya", "t-maya"]]),
  });
  const by = (id: string) => people.find((p) => p.player.playerId === id)!;

  it("makes one row per person, with the kind from both sides", () => {
    expect(people).toHaveLength(5);
    expect(by("kaito").kind).toBe("mutual");
    expect(by("maya").kind).toBe("have");
    expect(by("jordan").kind).toBe("want");
    expect(
      by("maya")
        .has.map((c) => c.cardId)
        .sort(),
    ).toEqual(["luffy", "zoro"]);
    expect(by("kaito").note).toBe("for my deck");
    expect(by("maya").threadId).toBe("t-maya");
    expect(by("kaito").threadId).toBeNull();
  });

  it("ranks New first, then mutual, have, want, then closest", () => {
    expect(people.map((p) => p.player.playerId)).toEqual([
      /* New: a have before a want, though the want is closer. */
      "leo",
      "ana",
      /* Earlier: mutual, have, then the want, though it is closest. */
      "kaito",
      "maya",
      "jordan",
    ]);
    expect(people.filter((p) => p.isNew).map((p) => p.player.playerId)).toEqual([
      "leo",
      "ana",
    ]);
  });

  it("breaks a tie on distance by the most recent match", () => {
    const tied = rank.mergeMatches({
      wants: [
        pairing("a", 2, card("x", "2026-12-01T00:00:00.000Z")),
        pairing("b", 2, card("y", "2026-12-02T00:00:00.000Z")),
      ],
      has: [],
      since: NOW.toISOString(),
    });
    expect(tied.map((p) => p.player.playerId)).toEqual(["b", "a"]);
  });

  it("keeps a card once per side", () => {
    const once = rank.mergeMatches({
      wants: [pairing("a", 2, card("x", OLD)), pairing("a", 2, card("x", RECENT))],
      has: [],
      since: NOW.toISOString(),
    });
    expect(once[0].wants).toHaveLength(1);
    expect(once[0].wants[0].matchedAt).toBe(RECENT);
  });

  it("measures New from the last look, or the last 24 hours without one", () => {
    const seen = "2026-12-26T10:00:00.000Z";
    expect(rank.newSinceFrom(seen, NOW)).toBe(seen);
    /* No column yet (undefined) or never opened (null): a day back. */
    expect(rank.newSinceFrom(undefined, NOW)).toBe("2026-12-25T12:00:00.000Z");
    expect(rank.newSinceFrom(null, NOW)).toBe("2026-12-25T12:00:00.000Z");
  });

  it("sends counts and faces in summary mode, and no times anywhere", () => {
    const summary = rank.matchesPage(people, true);
    expect(summary.people).toEqual([]);
    expect(summary.newCount).toBe(2);
    expect(summary.total).toBe(5);
    expect(summary.faces.map((f) => f.playerId)).toEqual(["leo", "ana", "kaito"]);
    expect(Object.keys(summary.faces[0]).sort()).toEqual([
      "avatarUrl",
      "displayName",
      "frame",
      "playerId",
    ]);
    const full = rank.matchesPage(people);
    expect(full.people).toHaveLength(5);
    expect(Object.keys(full.people[0]).sort()).toEqual([
      "has",
      "isNew",
      "kind",
      "miles",
      "note",
      "player",
      "threadId",
      "wants",
    ]);
    expect(Object.keys(full.people[0].has[0]).sort()).toEqual([
      "cardId",
      "cardName",
      "cardNumber",
      "imageUrl",
      "printingId",
      "printingLabel",
    ]);
    expect(JSON.stringify(full)).not.toMatch(/price|matchedAt/i);
  });

  it("puts up to two cards on the row: one from each side for a mutual, no +N", () => {
    const kaito = rank.rowCards(by("kaito"));
    expect(kaito.map((c) => c.cardId)).toEqual(["shanks", "perona"]);
    const three = rank.rowCards({
      has: [card("a", OLD), card("b", OLD), card("c", OLD)],
      wants: [],
    });
    expect(three).toHaveLength(2);
  });

  it("writes the first line with the cards as @ mentions", () => {
    const draft = rank.draftForMatch({
      player: { ...face("kaito"), displayName: "Kaito Arai" },
      has: [
        card("shanks", OLD, {
          cardId: uuid(1),
          cardName: "Shanks",
          printingLabel: "OP01 · SEC · Alt art",
          printingId: uuid(2),
        }),
      ],
      wants: [card("perona", OLD, { cardId: uuid(3), cardName: "Perona" })],
    });
    expect(draft.text).toBe(
      "Hey Kaito! Still have your @Shanks (AA)? I've got the @Perona you're after.",
    );
    expect(draft.mentions).toEqual([
      { label: "Shanks (AA)", cardId: uuid(1), printingId: uuid(2) },
      { label: "Perona", cardId: uuid(3), printingId: null },
    ]);
  });
});

describe("the words", () => {
  it("are the shared ones", () => {
    expect(shared.matchesEntryLine(3, 12)).toBe("Matches · 3 new");
    expect(shared.matchesEntryLine(0, 12)).toBe("Matches · 12");
    expect(shared.hasLine([{ cardName: "Shanks", cardNumber: "OP09-120" }])).toBe(
      "Has Shanks · OP09-120",
    );
    expect(
      shared.wantsLine([
        { cardName: "Perona", cardNumber: "EB03-045" },
        { cardName: "Nami", cardNumber: "OP01-016" },
      ]),
    ).toBe("Wants your Perona and 1 more");
    for (const gone of [
      "TAB_HAVE",
      "TAB_WANT",
      "tabLabel",
      "NEAR_YOU_TITLE",
      "HAVE_PATH",
    ]) {
      expect(gone in shared, gone).toBe(false);
    }
  });
});

/* Live reads, through an in-memory database. */
function player(id: string, zip: string, extra: Row = {}): Row {
  return {
    id,
    display_name: id[0].toUpperCase() + id.slice(1),
    postal_code: zip,
    nearby_matching: true,
    local_radius_miles: 25,
    avatar_url: null,
    tier: "free",
    equipped_avatar_frame: null,
    ...extra,
  };
}

function seed() {
  for (const key of Object.keys(db)) delete db[key];
  db.players = [
    player("viewer", "10001"),
    player("kaito", "10002"),
    player("maya", "10003"),
    player("priv", "10002"),
    player("hidden", "10002"),
    player("far", "02108"),
    player("off", "10002", { nearby_matching: false }),
  ];
  db.player_sessions = [
    { id: "s-viewer", player_id: "viewer", expires_at: "2099-01-01", created_at: OLD },
  ];
  /* The viewer's Have list: Perona, up for trade. */
  db.player_cards = [
    {
      id: "pc-perona",
      player_session_id: "s-viewer",
      card_id: "perona",
      printing_id: null,
      local_trade: true,
      created_at: OLD,
    },
  ];
  /* Wants: Kaito, far and off want Perona; the viewer wants Shanks and Luffy. */
  db.player_wants = [
    {
      id: "w-k",
      player_id: "kaito",
      card_id: "perona",
      printing_id: null,
      note: "for my deck",
      created_at: OLD,
    },
    {
      id: "w-f",
      player_id: "far",
      card_id: "perona",
      printing_id: null,
      note: null,
      created_at: OLD,
    },
    {
      id: "w-o",
      player_id: "off",
      card_id: "perona",
      printing_id: null,
      note: null,
      created_at: OLD,
    },
    {
      id: "w-v1",
      player_id: "viewer",
      card_id: "shanks",
      printing_id: null,
      note: null,
      created_at: OLD,
    },
    {
      id: "w-v2",
      player_id: "viewer",
      card_id: "luffy",
      printing_id: null,
      note: null,
      created_at: OLD,
    },
  ];
  db.flares = [];
  db.binders = [
    { id: "b-kaito", player_id: "kaito", for_trade: true, is_public: true },
    { id: "b-maya", player_id: "maya", for_trade: true, is_public: true },
    { id: "b-priv", player_id: "priv", for_trade: true, is_public: false },
    { id: "b-hidden", player_id: "hidden", for_trade: true, is_public: true },
  ];
  db.binder_cards = [
    { binder_id: "b-kaito", card_id: "shanks", printing_id: null, created_at: OLD },
    { binder_id: "b-maya", card_id: "luffy", printing_id: null, created_at: RECENT },
    { binder_id: "b-priv", card_id: "luffy", printing_id: null, created_at: RECENT },
    { binder_id: "b-hidden", card_id: "shanks", printing_id: null, created_at: RECENT },
  ];
  db.cards = [
    { id: "perona", exact_name: "Perona", canonical_card_number: "EB03-045" },
    { id: "shanks", exact_name: "Shanks", canonical_card_number: "OP09-120" },
    { id: "luffy", exact_name: "Luffy", canonical_card_number: "OP01-024" },
  ];
  db.card_printings = [];
  db.flare_threads = [
    {
      id: "t-maya",
      flare_id: null,
      want_id: null,
      author_player_id: "maya",
      responder_player_id: "viewer",
    },
  ];
  db.notifications = [];
  blocked = new Set(["hidden"]);
  noSeenColumn = false;
}

describe("the live list", () => {
  beforeEach(() => {
    seed();
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("merges the want side and the public have side, minus blocks, private binders, the far and the opted out", async () => {
    const people = await nearbyMatchesFor("viewer", NOW);
    expect(people.map((p) => [p.player.playerId, p.kind])).toEqual([
      /* Maya's Luffy went up this morning: New. */
      ["maya", "have"],
      ["kaito", "mutual"],
    ]);
    const kaito = people[1];
    expect(kaito.has.map((c) => c.cardName)).toEqual(["Shanks"]);
    expect(kaito.wants.map((c) => c.cardName)).toEqual(["Perona"]);
    expect(kaito.wants[0].cardNumber).toBe("EB03-045");
    expect(kaito.note).toBe("for my deck");
    expect(people[0].threadId).toBe("t-maya");
    expect(people[0].isNew).toBe(true);
    expect(kaito.isNew).toBe(false);
  });

  it("is empty with the viewer's Nearby switch off", async () => {
    (db.players[0] as Row).nearby_matching = false;
    expect(await nearbyMatchesFor("viewer", NOW)).toEqual([]);
  });

  it("measures New from the seen column, and the last day without it", async () => {
    (db.players[0] as Row).nearby_matches_seen_at = "2026-12-26T09:00:00.000Z";
    let people = await nearbyMatchesFor("viewer", NOW);
    expect(people.every((p) => !p.isNew)).toBe(true);

    expect(await markMatchesSeen("viewer", NOW)).toBe(true);
    expect((db.players[0] as Row).nearby_matches_seen_at).toBe(NOW.toISOString());

    noSeenColumn = true;
    people = await nearbyMatchesFor("viewer", NOW);
    expect(people.find((p) => p.player.playerId === "maya")?.isNew).toBe(true);
    expect(await markMatchesSeen("viewer", NOW)).toBe(false);
  });

  it("answers the API, summary and full, signed in only", async () => {
    const { GET } = await import("@/app/api/v1/nearby/matches/route");
    const { POST } = await import("@/app/api/v1/nearby/matches/seen/route");
    expect((await GET(new Request("http://x/api/v1/nearby/matches"))).status).toBe(401);
    expect((await POST(new Request("http://x", { method: "POST" }))).status).toBe(401);
    const auth = { headers: { authorization: "Bearer t" } };
    const summary = await (
      await GET(new Request("http://x/api/v1/nearby/matches?summary=1", auth))
    ).json();
    expect(summary.people).toEqual([]);
    expect(summary.total).toBe(2);
    expect(summary.faces).toHaveLength(2);
    const full = await (
      await GET(new Request("http://x/api/v1/nearby/matches", auth))
    ).json();
    expect(full.people).toHaveLength(2);
    expect(full.people[1].player).toMatchObject({
      playerId: "kaito",
      ring: null,
      aura: null,
    });
    const seen = await POST(new Request("http://x", { method: "POST", ...auth }));
    expect(await seen.json()).toEqual({ ok: true });
  });

  it("feeds the digest the same list: mutual named both ways", async () => {
    const people = await nearbyMatchesFor("viewer", NOW);
    const { people: fresh, leadId } = digestPeopleSince(
      people,
      "2026-12-01T00:00:00.000Z",
    );
    /* Both are news since the first: the mutual leads. */
    expect(leadId).toBe("kaito");
    expect(digestCopy(fresh)).toMatchObject({
      title: "Kaito has the Shanks you want and is looking for your Perona.",
      body: "And 1 more match nearby.",
    });
    expect(digestCopy(fresh.filter((p) => p.name === "Kaito"))?.title).toBe(
      "Kaito has the Shanks you want and is looking for your Perona.",
    );
    /* Only Maya's is newer than yesterday. */
    const today = digestPeopleSince(people, "2026-12-25T12:00:00.000Z");
    expect(digestCopy(today.people)?.title).toBe(
      "Maya has the Luffy you're looking for.",
    );
  });
});

describe("the website", () => {
  it("draws the Nearby row with faces, lime only on the new count, hidden when empty", () => {
    const html = renderToStaticMarkup(
      createElement(MatchesEntryRow, {
        summary: {
          people: [],
          newCount: 3,
          total: 12,
          faces: [face("a"), face("b"), face("c")],
        },
      }),
    );
    expect(html).toContain('href="/feed/wanted"');
    expect(html).toContain("Matches");
    expect(html).toContain(" · 3 new");
    expect(html.match(/data-face=/g)).toHaveLength(3);
    expect(html.match(/text-accent/g)).toHaveLength(1);
    const quiet = renderToStaticMarkup(
      createElement(MatchesEntryRow, {
        summary: { people: [], newCount: 0, total: 0, faces: [] },
      }),
    );
    expect(quiet).toBe("");
    const page = readFileSync("src/app/nearby/page.tsx", "utf8");
    expect(page).toContain("<MatchesEntryRow summary={matches} />");
    expect(page).toContain("nearbyMatchesPage(playerId, true)");
  });

  it("turns the Feed's Wanted near you card off behind a flag, code kept", () => {
    const repo = readFileSync("src/lib/feed/repository.ts", "utf8");
    expect(repo).toContain("export const WANTED_SUMMARY_ON_FEED = false;");
    expect(repo).toContain("WANTED_SUMMARY_ON_FEED && nearby.length > 0");
    expect(readFileSync("src/components/feed/feed-items.tsx", "utf8")).toContain(
      "<WantedSummaryCard",
    );
  });

  it("is one list, New then Earlier, the row into the conversation with the draft, no prices", () => {
    const list = readFileSync("src/components/nearby/nearby-matches.tsx", "utf8");
    expect(list).toContain("heading={MATCHES_NEW}");
    expect(list).toContain("heading={MATCHES_EARLIER}");
    expect(list).toContain("openDirectThreadAction(player.playerId)");
    expect(list).toContain("startDraft(threadId, draft.text, draft.mentions)");
    expect(list).toContain("href={`/cards/${card.cardId}`}");
    /* No prices anywhere (the header comment says so in words). */
    expect(list).not.toMatch(/price\b|formatPrice|tablist|MessageButton|text-accent/);
    expect(list).not.toMatch(/import[^;]*price/i);
    const page = readFileSync("src/app/feed/wanted/page.tsx", "utf8");
    expect(page).toContain("title: NEARBY_MATCHES");
    expect(page).toContain("after(() => markMatchesSeen(playerId))");
    /* The composer sends the draft's mentions with it. */
    const screen = readFileSync("src/components/local/local-screen.tsx", "utf8");
    expect(screen).toContain("draftMentionsFor(threadId)");
  });

  it("files the seen column with a rollback", () => {
    const sql = readFileSync(
      "supabase/migrations/20261226120000_nearby_matches_seen.sql",
      "utf8",
    );
    expect(sql).toContain(
      "add column if not exists nearby_matches_seen_at timestamptz",
    );
    expect(sql).toContain("To roll back");
    expect(sql).toContain("drop column if exists nearby_matches_seen_at");
  });
});

/*
 * One visit (2026-12-26): coming back to the list by a link or Back
 * after the page marked it seen keeps this visit's New people under
 * New, for thirty minutes after they last left.
 */
describe("the website keeps one visit's New", () => {
  const list = () => import("@/components/nearby/nearby-matches");
  const who = (
    id: string,
    isNew: boolean,
    kind: "mutual" | "have" | "want" = "have",
  ) => ({
    player: face(id),
    miles: 1,
    kind,
    isNew,
    has: [],
    wants: [],
    note: null,
    threadId: null,
  });

  it("carries the first view's New ids through a return within the visit", async () => {
    const { continueVisit, VISIT_MS } = await list();
    const first = continueVisit(null, ["kaito", "maya"], 1000);
    expect(first).toEqual({ at: 1000, ids: ["kaito", "maya"] });
    /* Back ten minutes later: the server says nobody is new now. */
    const back = continueVisit(first, [], 1000 + 10 * 60 * 1000);
    expect(back.ids).toEqual(["kaito", "maya"]);
    /* Somebody new since joins them. */
    expect(continueVisit(back, ["jordan"], back.at + 1).ids).toEqual([
      "kaito",
      "maya",
      "jordan",
    ]);
    /* Away longer than the visit: a fresh one. */
    expect(continueVisit(back, [], back.at + VISIT_MS).ids).toEqual([]);
  });

  it("puts this visit's people back under New, in the list's order", async () => {
    const { withVisit } = await list();
    const people = [
      who("ivy", true, "want"),
      who("kaito", false, "mutual"),
      who("ana", false),
    ];
    expect(
      withVisit(people, new Set(["kaito"])).map((p) => [p.player.playerId, p.isNew]),
    ).toEqual([
      ["kaito", true],
      ["ivy", true],
      ["ana", false],
    ]);
  });

  it("reads and writes sessionStorage only inside try/catch", () => {
    const source = readFileSync("src/components/nearby/nearby-matches.tsx", "utf8");
    expect(source).toContain("window.sessionStorage.getItem(VISIT_KEY)");
    for (const name of ["readVisit", "writeVisit"]) {
      const start = source.indexOf(`function ${name}(`);
      const body = source.slice(start, source.indexOf("\n}\n", start));
      expect(body).toContain("try {");
      expect(body).toContain("} catch");
    }
  });
});
