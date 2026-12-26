import { readFileSync } from "node:fs";

import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The daily nearby digest (founder, 2026-12-25): "i say we just have a
 * daily notification of matches nearby or whatever so people can click
 * the notification then message people from there."
 *
 * One push a day, in the 18:00 hour where the player is, only when
 * something is new; no push per match any more.
 */

type Row = Record<string, unknown>;
const db: Record<string, Row[]> = {};
const pushes: { title: string; body?: string; url: string; to: string }[] = [];
let blocked = new Set<string>();
/** Kinds the database refuses (23514), as before a migration has run. */
let refusedKinds = new Set<string>();
let nextId = 0;

/* An in-memory database that filters, orders, inserts and deletes. */
function query(table: string) {
  const filters: ((row: Row) => boolean)[] = [];
  let mode: "select" | "delete" | "insert" = "select";
  let head = false;
  let inserted: Row | null = null;
  let insertError: unknown = null;
  let limit = Infinity;
  let order: { column: string; ascending: boolean } | null = null;
  const rows = () => db[table] ?? [];

  const result = () => {
    let matching = rows().filter((row) => filters.every((keep) => keep(row)));
    if (mode === "delete") {
      db[table] = rows().filter((row) => !matching.includes(row));
      return { data: null, error: null };
    }
    if (mode === "insert") return { data: inserted, error: insertError };
    if (order) {
      const { column, ascending } = order;
      matching = [...matching].sort(
        (a, b) =>
          String(a[column]).localeCompare(String(b[column])) * (ascending ? 1 : -1),
      );
    }
    const data = matching.slice(0, limit);
    return head
      ? { data: null, error: null, count: matching.length }
      : { data, error: null, count: matching.length };
  };

  const builder: Record<string, unknown> = {
    select: (_columns?: string, options?: { head?: boolean }) => {
      head = Boolean(options?.head);
      return builder;
    },
    insert: (row: Row) => {
      mode = "insert";
      if (refusedKinds.has(String(row.kind))) {
        insertError = { code: "23514" };
        return builder;
      }
      const clash = rows().some(
        (other) => row.dedupe_key && other.dedupe_key === row.dedupe_key,
      );
      if (clash) {
        insertError = { code: "23505" };
      } else {
        inserted = {
          id: `row-${++nextId}`,
          created_at: new Date().toISOString(),
          ...row,
        };
        (db[table] ??= []).push(inserted);
      }
      return builder;
    },
    delete: () => {
      mode = "delete";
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
    gte: (column: string, value: string) => {
      filters.push((row) => String(row[column]) >= value);
      return builder;
    },
    like: (column: string, pattern: string) => {
      const prefix = pattern.replace(/%$/, "");
      filters.push((row) => String(row[column] ?? "").startsWith(prefix));
      return builder;
    },
    or: () => builder,
    order: (column: string, options?: { ascending?: boolean }) => {
      order = { column, ascending: options?.ascending ?? true };
      return builder;
    },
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

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/admin", () => ({
  isSupabaseConfigured: () => true,
  getSupabaseAdmin: () => ({ from: query }),
}));
vi.mock("@/lib/players/safety", () => ({
  blockedBetween: async (a: string, b: string) => blocked.has(a) || blocked.has(b),
  blockedSet: async () => new Set(blocked),
}));
vi.mock("@/lib/notifications/push-prefs-server", () => ({
  pushPrefsFor: async () => ({
    offers: true,
    messages: true,
    nights: true,
    social: true,
  }),
}));
vi.mock("@/lib/players/equips", () => ({ avatarWearFor: async () => new Map() }));

const copy = await import("@/lib/nearby/digest-copy");
const { WANTED_PATH } = await import("@/lib/nearby/shared");
const { notifyNearbyMatch } = await import("@/lib/notifications/notify");
const { haveNearYou } = await import("@/lib/nearby/have-near-you");
const { pickTimeZone, runNearbyDigest, timeZonesFor } =
  await import("@/lib/notifications/nearby-digest");

/* 23:30 UTC on Christmas: 18:30 in New York, 15:30 in Los Angeles. */
const SIX_PM_EAST = new Date("2026-12-25T23:30:00Z");
const RECENT = "2026-12-25T20:00:00.000Z";
const OLD = "2026-12-20T20:00:00.000Z";

const WANT = "11111111-1111-4111-8111-111111111111";
const HAVE = "44444444-4444-4444-8444-444444444444";

function player(id: string, zip: string, extra: Row = {}): Row {
  return {
    id,
    display_name: id[0].toUpperCase() + id.slice(1),
    postal_code: zip,
    nearby_matching: true,
    local_radius_miles: 50,
    avatar_url: null,
    tier: "free",
    equipped_avatar_frame: null,
    ...extra,
  };
}

beforeEach(() => {
  for (const key of Object.keys(db)) delete db[key];
  db.player_devices = [
    { id: "d1", player_id: "holder", push_token: "ExponentPushToken[h]" },
  ];
  db.notifications = [];
  db.stores = [];
  db.player_home_store = [];
  db.player_locals = [];
  blocked = new Set();
  refusedKinds = new Set();
  pushes.length = 0;
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, init: { body: string }) => {
      for (const message of JSON.parse(init.body)) {
        pushes.push({
          title: message.title,
          body: message.body,
          url: message.data?.url,
          to: message.to,
        });
      }
      return new Response(JSON.stringify({ data: [] }));
    }),
  );
});

/**
 * A holder in Manhattan with Kaito's want answered by their Shanks: the
 * live Nearby matches list (2026-12-26), not the old match notices.
 */
function seedSideA(createdAt = RECENT) {
  db.players = [player("holder", "10001"), player("kaito", "10002")];
  db.player_sessions = [
    {
      id: "s-holder",
      player_id: "holder",
      expires_at: "2099-01-01T00:00:00.000Z",
      created_at: OLD,
    },
  ];
  db.player_wants = [
    {
      id: WANT,
      player_id: "kaito",
      card_id: "shanks",
      printing_id: null,
      note: null,
      created_at: createdAt,
    },
  ];
  db.flares = [];
  db.player_cards = [
    {
      id: HAVE,
      player_session_id: "s-holder",
      card_id: "shanks",
      printing_id: null,
      local_trade: true,
      created_at: OLD,
    },
  ];
  db.cards = [
    { id: "shanks", exact_name: "Shanks", canonical_card_number: "OP09-004" },
  ];
  db.card_printings = [];
  db.flare_threads = [];
}

describe("the per-match buzz is gone", () => {
  it("records the notice quietly and pushes nothing", async () => {
    await notifyNearbyMatch({
      holderId: "holder",
      askKey: `want:${WANT}`,
      haveEntryId: HAVE,
      wanterId: "kaito",
      wanterName: "Kaito",
      cardName: "Shanks",
      milesLabel: "Under 2 mi away",
    });
    expect(pushes).toEqual([]);
    expect(db.notifications).toHaveLength(1);
    expect(db.notifications[0].kind).toBe("nearby-match");
    const notify = readFileSync("src/lib/notifications/notify.ts", "utf8");
    expect(notify).not.toContain("PUSHES_PER_DAY");
    expect(notify).not.toMatch(/deliverByPush\([^)]*"nearby-match"/);
  });

  it("writes no row per match either: the digest is the one notice (2026-12-25)", async () => {
    const { NEARBY_MATCH_NOTICES } = await import("@/lib/notifications/notify");
    expect(NEARBY_MATCH_NOTICES).toBe(false);
    const matching = readFileSync("src/lib/nearby/matching.ts", "utf8");
    const tell = matching.indexOf("async function tellHolder(");
    expect(matching.slice(tell, tell + 300)).toContain(
      "if (!NEARBY_MATCH_NOTICES) return;",
    );
    for (const entry of [
      "afterHolderChanged",
      "afterLocationChanged",
      "afterWantSaved",
    ]) {
      const at = matching.indexOf(`export async function ${entry}(`);
      expect(matching.slice(at, at + 400)).toContain("!NEARBY_MATCH_NOTICES");
    }
    /* Old rows still clear. */
    expect(readFileSync("src/lib/notifications/nearby-digest.ts", "utf8")).toContain(
      "await pruneStaleNearbyNotices(playerId);",
    );
  });

  it("the demo inbox has no per-match rows, only the digest", async () => {
    const DEMO_WORLD = "../../mobile/src/demo/demo-world";
    const world = (await import(/* @vite-ignore */ DEMO_WORLD)) as {
      demoNotifications: () => { notifications: { kind: string }[] };
    };
    const kinds = world.demoNotifications().notifications.map((n) => n.kind);
    expect(kinds).not.toContain("nearby-match");
    expect(kinds.filter((kind) => kind === "nearby-digest")).toHaveLength(1);
  });
});

describe("the clock: 18:00 where the player is", () => {
  it("picks the 18:00 hour in each zone, and New York when none is known", () => {
    expect(copy.isDigestHour(SIX_PM_EAST, "America/New_York")).toBe(true);
    expect(copy.isDigestHour(SIX_PM_EAST, "America/Los_Angeles")).toBe(false);
    expect(
      copy.isDigestHour(new Date("2026-12-26T02:15:00Z"), "America/Los_Angeles"),
    ).toBe(true);
    expect(copy.isDigestHour(SIX_PM_EAST, null)).toBe(true);
    expect(copy.isDigestHour(SIX_PM_EAST, "UTC")).toBe(true);
    expect(copy.isDigestHour(SIX_PM_EAST, "Not/AZone")).toBe(true);
    expect(copy.FALLBACK_TIME_ZONE).toBe("America/New_York");
    expect(copy.DIGEST_HOUR).toBe(18);
  });

  it("names the local day, not the UTC one", () => {
    expect(copy.localDay(new Date("2026-12-26T02:15:00Z"), "America/Los_Angeles")).toBe(
      "2026-12-25",
    );
    expect(copy.digestKey("p1", "2026-12-25")).toBe("nearby-digest:p1:2026-12-25");
  });

  it("prefers the home store, then a followed store, then the nearest store", () => {
    expect(
      pickTimeZone({
        home: "America/Chicago",
        followed: "America/Denver",
        nearest: "X",
      }),
    ).toEqual({ zone: "America/Chicago", source: "home-store" });
    expect(pickTimeZone({ home: "UTC", followed: "America/Denver" })).toEqual({
      zone: "America/Denver",
      source: "followed-store",
    });
    expect(pickTimeZone({ nearest: "America/Los_Angeles" })).toEqual({
      zone: "America/Los_Angeles",
      source: "nearest-store",
    });
    expect(pickTimeZone({ home: "UTC" })).toEqual({
      zone: "America/New_York",
      source: "fallback",
    });
  });

  it("reads those from the stores, skipping a store still on UTC", async () => {
    db.stores = [
      {
        id: "s-la",
        timezone: "America/Los_Angeles",
        latitude: 34.05,
        longitude: -118.24,
      },
      { id: "s-chi", timezone: "America/Chicago", latitude: null, longitude: null },
      { id: "s-utc", timezone: "UTC", latitude: 40.75, longitude: -73.99 },
    ];
    db.player_home_store = [{ player_id: "a", store_id: "s-chi" }];
    db.player_locals = [
      { player_id: "b", store_id: "s-utc", created_at: "2026-12-01" },
      { player_id: "b", store_id: "s-chi", created_at: "2026-11-01" },
    ];
    const zones = await timeZonesFor([
      { id: "a", postal_code: "10001" },
      { id: "b", postal_code: "10001" },
      { id: "c", postal_code: "90012" },
      { id: "d", postal_code: "10001" },
    ]);
    expect(zones.get("a")).toEqual({ zone: "America/Chicago", source: "home-store" });
    /* The newest follow is on UTC, which says nothing: next step. */
    expect(zones.get("b")?.source).toBe("fallback");
    expect(zones.get("c")).toEqual({
      zone: "America/Los_Angeles",
      source: "nearest-store",
    });
    expect(zones.get("d")).toEqual({ zone: "America/New_York", source: "fallback" });
  });
});

describe("the run", () => {
  it("sends the want side at 18:00 local, names first, to Nearby matches", async () => {
    seedSideA();
    const run = await runNearbyDigest(SIX_PM_EAST);
    expect(run.sent).toBe(1);
    expect(pushes).toEqual([
      {
        title: "Kaito is looking for your Shanks.",
        /* Nobody else: a title-only push, no body at all. */
        body: undefined,
        url: WANTED_PATH,
        to: "ExponentPushToken[h]",
      },
    ]);
    const digest = db.notifications.find((row) => row.kind === "nearby-digest");
    expect(digest?.dedupe_key).toBe("nearby-digest:holder:2026-12-25");
    expect(digest?.actor_id).toBe("kaito");
    /* The Notifications row's count, line and faces ride along. */
    expect(digest?.meta).toEqual({
      count: 1,
      line: "Kaito wants your Shanks.",
      faceIds: ["kaito"],
    });
  });

  it("draws the Notifications row from the meta, or from the words before it", async () => {
    const { digestRow } = await import("@/lib/notifications/inbox");
    const face = (playerId: string) => ({
      playerId,
      displayName: playerId,
      avatarUrl: null,
      frame: null,
      ring: null,
      aura: null,
      ringArt: null,
      auraArt: null,
    });
    const actors = new Map(["kaito", "maya", "jordan"].map((id) => [id, face(id)]));
    const title =
      "Kaito has the Portgas.D.Ace you want and is looking for your Umbreon.";
    const stored = digestRow(
      {
        title,
        body: "And 2 more matches nearby.",
        actor_id: "kaito",
        meta: {
          count: 3,
          line: "Kaito has Portgas.D.Ace and wants your Umbreon.",
          faceIds: ["kaito", "maya", "jordan"],
        },
      },
      actors,
    );
    expect(stored.count).toBe(3);
    expect(stored.faces.map((f) => f.playerId)).toEqual(["kaito", "maya", "jordan"]);
    const older = digestRow(
      { title, body: "And 2 more matches nearby.", actor_id: "kaito", meta: null },
      actors,
    );
    expect(older).toMatchObject({
      count: 3,
      line: "Kaito has Portgas.D.Ace and wants your Umbreon.",
    });
    expect(older.faces.map((f) => f.playerId)).toEqual(["kaito"]);
  });

  it("never sends twice in a local day, however often it runs", async () => {
    seedSideA();
    await runNearbyDigest(SIX_PM_EAST);
    const again = await runNearbyDigest(new Date("2026-12-25T23:55:00Z"));
    expect(again.sent).toBe(0);
    expect(again.skipped).toBe(1);
    expect(pushes).toHaveLength(1);
  });

  it("sends nothing outside the hour", async () => {
    seedSideA();
    db.stores = [
      { id: "s-la", timezone: "America/Los_Angeles", latitude: 1, longitude: 1 },
    ];
    db.player_home_store = [{ player_id: "holder", store_id: "s-la" }];
    const run = await runNearbyDigest(SIX_PM_EAST);
    /* Only Kaito, on the New York fallback, is in his hour. */
    expect(run.due).toBe(1);
    expect(run.zones["home-store"]).toBe(0);
    expect(pushes).toEqual([]);
  });

  it("sends nothing, and records nothing, when nothing is new", async () => {
    seedSideA(OLD);
    const run = await runNearbyDigest(SIX_PM_EAST);
    expect(run.considered).toBe(2);
    expect(run.sent).toBe(0);
    expect(pushes).toEqual([]);
    expect(db.notifications.some((row) => row.kind === "nearby-digest")).toBe(false);
  });

  it("counts only what came after the last digest", async () => {
    seedSideA();
    db.notifications.push({
      id: "d0",
      player_id: "holder",
      kind: "nearby-digest",
      dedupe_key: "nearby-digest:holder:2026-12-24",
      created_at: "2026-12-25T21:00:00.000Z",
    });
    const run = await runNearbyDigest(SIX_PM_EAST);
    expect(run.sent).toBe(0);
  });

  it("leaves out somebody blocked", async () => {
    seedSideA();
    blocked = new Set(["kaito"]);
    await runNearbyDigest(SIX_PM_EAST);
    expect(pushes).toEqual([]);
  });

  it("still sends once a day before the migration adds the kind", async () => {
    seedSideA();
    refusedKinds = new Set(["nearby-digest"]);
    await runNearbyDigest(SIX_PM_EAST);
    await runNearbyDigest(new Date("2026-12-25T23:59:00Z"));
    expect(pushes).toHaveLength(1);
    expect(
      db.notifications.filter(
        (row) => row.dedupe_key === "nearby-digest:holder:2026-12-25",
      ),
    ).toHaveLength(1);
  });

  it("is skipped by whoever switched Nearby matching off", async () => {
    seedSideA();
    db.players[0].nearby_matching = false;
    const run = await runNearbyDigest(SIX_PM_EAST);
    expect(run.players).toBe(1);
    expect(pushes).toEqual([]);
  });
});

describe("side B: public cards near you that you want", () => {
  function seedSideB() {
    db.players = [
      player("holder", "10001", { local_radius_miles: 10 }),
      player("maya", "10003"),
      player("priv", "10002"),
      player("far", "06901"),
      player("hidden", "10002"),
    ];
    db.player_wants = [
      { id: "w1", player_id: "holder", card_id: "luffy", created_at: OLD },
      { id: "w2", player_id: "holder", card_id: "zoro", created_at: OLD },
    ];
    db.flares = [
      {
        player_id: "maya",
        card_id: "zoro",
        intent: "showcase",
        status: "open",
        event_id: null,
        created_at: RECENT,
      },
      {
        player_id: "far",
        card_id: "zoro",
        intent: "showcase",
        status: "open",
        event_id: null,
        created_at: RECENT,
      },
    ];
    db.binders = [
      { id: "b-maya", player_id: "maya", for_trade: true, is_public: true },
      { id: "b-priv", player_id: "priv", for_trade: false, is_public: false },
      { id: "b-hidden", player_id: "hidden", for_trade: true, is_public: true },
    ];
    db.binder_cards = [
      { binder_id: "b-maya", card_id: "luffy", created_at: RECENT },
      { binder_id: "b-priv", card_id: "luffy", created_at: RECENT },
      { binder_id: "b-hidden", card_id: "luffy", created_at: RECENT },
    ];
    /* A private Have list is never read: priv's copy here must not count. */
    db.player_cards = [{ id: "pc", card_id: "luffy", local_trade: true }];
    db.cards = [
      { id: "luffy", exact_name: "Luffy" },
      { id: "zoro", exact_name: "Zoro" },
    ];
    db.card_printings = [];
    blocked = new Set(["hidden"]);
  }

  it("reads public trade binders and offering Flares only, within the radius, minus blocks", async () => {
    seedSideB();
    const people = await haveNearYou("holder");
    expect(people.map((person) => person.player.playerId)).toEqual(["maya"]);
    expect(people[0].cards.map((card) => card.cardName).sort()).toEqual([
      "Luffy",
      "Zoro",
    ]);
  });

  it("is empty for a player with Nearby matching off", async () => {
    seedSideB();
    db.players[0].nearby_matching = false;
    expect(await haveNearYou("holder")).toEqual([]);
  });

  it("pushes a name-led line naming the card, to Nearby matches", async () => {
    seedSideB();
    db.player_sessions = [];
    db.flare_threads = [];
    await runNearbyDigest(SIX_PM_EAST);
    expect(pushes).toHaveLength(1);
    expect(pushes[0].title).toMatch(/^Maya has the (Luffy|Zoro) you're looking for\.$/);
    expect(pushes[0].body).toBeUndefined();
    expect(pushes[0].url).toBe(WANTED_PATH);
  });

  it("does not tell of a pairing older than the last look", async () => {
    seedSideB();
    for (const row of [...db.flares, ...db.binder_cards]) row.created_at = OLD;
    await runNearbyDigest(SIX_PM_EAST);
    expect(pushes).toEqual([]);
  });
});

describe("the words", () => {
  const person = (
    name: string,
    kind: "mutual" | "have" | "want",
    has: string[],
    wants: string[],
  ) => ({ name, kind, has, wants });

  it("names the card, best trade first: mutual, then have, then want", () => {
    expect(
      copy.digestCopy([person("Kaito", "mutual", ["Shanks"], ["Perona"])]),
    ).toMatchObject({
      title: "Kaito has the Shanks you want and is looking for your Perona.",
      body: null,
      url: WANTED_PATH,
    });
    expect(copy.digestCopy([person("Maya Chen", "have", ["Shanks"], [])])?.title).toBe(
      "Maya Chen has the Shanks you're looking for.",
    );
    expect(copy.digestCopy([person("Jordan B", "want", [], ["Shanks"])])?.title).toBe(
      "Jordan B is looking for your Shanks.",
    );
  });

  it("names the best trade and only counts the rest (2026-12-25)", () => {
    expect(
      copy.digestCopy([
        person("Maya Chen", "have", ["Shanks"], []),
        person("Leo", "mutual", ["Luffy"], ["Nami"]),
        person("Ivy", "have", ["Zoro"], []),
      ]),
    ).toMatchObject({
      title: "Maya Chen has the Shanks you're looking for.",
      body: "And 2 more matches nearby.",
      url: WANTED_PATH,
    });
    expect(
      copy.digestCopy([
        person("Kaito", "want", [], ["Shanks"]),
        person("Ana", "want", [], ["Nami"]),
      ]),
    ).toMatchObject({
      title: "Kaito is looking for your Shanks.",
      body: "And 1 more match nearby.",
      url: WANTED_PATH,
    });
    expect(
      copy.digestCopy([
        person("Maya", "have", ["Luffy"], []),
        person("Kaito", "want", [], ["Shanks"]),
        person("Ana", "want", [], ["Nami"]),
      ])?.body,
    ).toBe("And 2 more matches nearby.");
  });

  it("gives the Notifications row a count, a short line and three faces (2026-12-26)", () => {
    const row = copy.digestCopy([
      {
        playerId: "kaito",
        ...person("Kaito", "mutual", ["Portgas.D.Ace"], ["Umbreon"]),
      },
      { playerId: "maya", ...person("Maya Chen", "have", ["Shanks"], []) },
      { playerId: "jordan", ...person("Jordan B", "want", [], ["Shanks"]) },
      { playerId: "ivy", ...person("Ivy", "want", [], ["Nami"]) },
    ]);
    /* The push keeps its words. */
    expect(row?.title).toBe(
      "Kaito has the Portgas.D.Ace you want and is looking for your Umbreon.",
    );
    expect(row?.body).toBe("And 3 more matches nearby.");
    expect(row?.row).toEqual({
      count: 4,
      line: "Kaito has Portgas.D.Ace and wants your Umbreon.",
      faceIds: ["kaito", "maya", "jordan"],
    });
    expect(copy.digestLine(person("Maya Chen", "have", ["Shanks"], []))).toBe(
      "Maya Chen has the Shanks you're looking for.",
    );
    expect(copy.digestLine(person("Jordan B", "want", [], ["Shanks"]))).toBe(
      "Jordan B wants your Shanks.",
    );
  });

  it("works an older digest's row back from its push words", () => {
    expect(
      copy.digestLineFromTitle(
        "Kaito has the Portgas.D.Ace you want and is looking for your Umbreon.",
      ),
    ).toBe("Kaito has Portgas.D.Ace and wants your Umbreon.");
    expect(copy.digestLineFromTitle("Jordan B is looking for your Shanks.")).toBe(
      "Jordan B wants your Shanks.",
    );
    expect(
      copy.digestLineFromTitle("Maya Chen has the Shanks you're looking for."),
    ).toBe("Maya Chen has the Shanks you're looking for.");
    expect(copy.digestCountFromBody("And 2 more matches nearby.")).toBe(3);
    expect(copy.digestCountFromBody("And 1 more match nearby.")).toBe(2);
    expect(copy.digestCountFromBody(null)).toBe(1);
  });

  it("never says Tap to message them: the tap opens the list", () => {
    const source = readFileSync("src/lib/nearby/digest-copy.ts", "utf8");
    expect(source).not.toContain("Tap to message them");
  });

  it("says nothing when there is nothing, and never an em dash or emoji", () => {
    expect(copy.digestCopy([])).toBeNull();
    expect(copy.digestCopy([person("Kaito", "want", [], [])])).toBeNull();
    const source = readFileSync("src/lib/nearby/digest-copy.ts", "utf8");
    expect(source).not.toContain("—");
    expect(source).not.toMatch(/\p{Extended_Pictographic}/u);
    const shared = readFileSync("src/lib/nearby/shared.ts", "utf8");
    expect(shared).not.toContain("—");
  });
});

describe("wiring", () => {
  /* Hourly from vercel.json: the project moved to Vercel Pro
     (2026-12-26), and the pg_cron job is unscheduled. */
  it("runs hourly from vercel.json, behind CRON_SECRET, fail-closed", async () => {
    const vercel = JSON.parse(readFileSync("vercel.json", "utf8")) as {
      crons: { path: string; schedule: string }[];
    };
    expect(vercel.crons).toContainEqual({
      path: "/api/cron/nearby-digest",
      schedule: "0 * * * *",
    });
    const unschedule = readFileSync(
      "supabase/migrations/20261226110000_nearby_digest_unschedule.sql",
      "utf8",
    );
    expect(unschedule).toContain(
      "select cron.unschedule(jobid) from cron.job where jobname = 'nearby-digest-hourly';",
    );
    const { GET } = await import("@/app/api/cron/nearby-digest/route");
    const before = process.env.CRON_SECRET;
    process.env.CRON_SECRET = "s3cret";
    try {
      expect((await GET(new Request("http://x/api/cron/nearby-digest"))).status).toBe(
        401,
      );
      expect(
        (
          await GET(
            new Request("http://x/api/cron/nearby-digest", {
              headers: { authorization: "Bearer wrong" },
            }),
          )
        ).status,
      ).toBe(401);
      seedSideA();
      const ok = await GET(
        new Request("http://x/api/cron/nearby-digest", {
          headers: { authorization: "Bearer s3cret" },
        }),
      );
      expect(ok.status).toBe(200);
      delete process.env.CRON_SECRET;
      expect((await GET(new Request("http://x/api/cron/nearby-digest"))).status).toBe(
        401,
      );
    } finally {
      if (before === undefined) delete process.env.CRON_SECRET;
      else process.env.CRON_SECRET = before;
    }
  });

  it("sits behind the Offers and trades switch", async () => {
    const { groupForKind } = await import("@/lib/notifications/push-prefs");
    expect(groupForKind("nearby-digest")).toBe("offers");
  });

  it("files the migration with the full kind list, store-reply included", () => {
    const sql = readFileSync(
      "supabase/migrations/20261226090000_nearby_digest.sql",
      "utf8",
    );
    for (const kind of [
      "store-reply",
      "gift-received",
      "nearby-match",
      "nearby-digest",
    ]) {
      expect(sql).toContain(`'${kind}'`);
    }
    expect(sql).toContain("To roll back");
  });

  it("taps through to Nearby matches, both directions on one list", () => {
    expect(WANTED_PATH).toBe("/feed/wanted");
    const digest = readFileSync("src/lib/nearby/digest-copy.ts", "utf8");
    expect(digest).not.toContain("?show=");
    /* An old ?show= link still lands: the page ignores it. */
    const web = readFileSync("src/app/feed/wanted/page.tsx", "utf8");
    expect(web).toContain("<NearbyMatchesList");
    expect(web).not.toContain("params.show");
    /* The digest reads the list itself, so "mutual" means one thing. */
    const run = readFileSync("src/lib/notifications/nearby-digest.ts", "utf8");
    expect(run).toContain("await nearbyMatchesFor(playerId, now)");
  });
});

describe("demo mode", () => {
  /* The founder (2026-12-26): "put a notification in demo mode that
     allows me to see the UI for this once its clicked". */
  it("has a digest notice that opens Have cards you want, with people in it", async () => {
    /* By a path TypeScript does not follow: pulling mobile/ into the
       website's program swaps in React Native's globals (FormData). */
    const DEMO_WORLD = "../../mobile/src/demo/demo-world";
    const world = (await import(/* @vite-ignore */ DEMO_WORLD)) as {
      demoNotifications: () => {
        notifications: { kind: string; url: string | null; readAt: string | null }[];
      };
      demoHaveNearYou: () => { people: unknown[] };
    };
    const digest = world.demoNotifications().notifications[0];
    expect(digest.kind).toBe("nearby-digest");
    /* Any /feed/wanted lands on Nearby matches. */
    expect(digest.url).toMatch(/^\/feed\/wanted/);
    expect(digest.readAt).toBeNull();
    expect(world.demoHaveNearYou().people.length).toBeGreaterThan(0);
  });
});
