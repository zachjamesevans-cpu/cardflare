import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import { tablesFor } from "@/lib/feed/snapshot";
import {
  answerFromSnapshot,
  forgetWritten,
  stampMicros,
  type Snapshot,
  type TableSnapshot,
} from "@/lib/supabase/snapshot";

/**
 * The Feed's reads answered from one database trip (2026-11-29). The
 * founder: "it takes way too long to load." The snapshot may only ever
 * change how fast the Feed is, never what it says, so these pin the one
 * rule everything rests on: a read is answered only when the snapshot
 * provably holds every row the database would return, and the answer is
 * the database's to the row.
 */

const BASE = "https://example.supabase.co/rest/v1/";

function snapshotOf(tables: Record<string, TableSnapshot>): Snapshot {
  return { tables: new Map(Object.entries(tables)), answered: 0, missed: [] };
}

async function ask(snapshot: Snapshot, query: string, headers: HeadersInit = {}) {
  const answer = answerFromSnapshot(
    snapshot,
    "GET",
    BASE + query,
    new Headers(headers),
  );
  return answer ? ((await answer.json()) as Record<string, unknown>[]) : null;
}

const A = "aaaaaaaa-0000-4000-8000-000000000001";
const B = "bbbbbbbb-0000-4000-8000-000000000002";
const C = "cccccccc-0000-4000-8000-000000000003";

const flares: TableSnapshot = {
  rows: [
    {
      id: "f1",
      player_id: A,
      status: "open",
      created_at: "2026-11-28T10:00:00.000001+00:00",
      quantity: 2,
      event_id: null,
      _pos: "(0,3)",
    },
    {
      id: "f2",
      player_id: A,
      status: "traded",
      created_at: "2026-11-27T10:00:00+00:00",
      quantity: 1,
      event_id: null,
      _pos: "(0,2)",
    },
    {
      id: "f3",
      player_id: B,
      status: "open",
      created_at: "2026-11-28T10:00:00.000001+00:00",
      quantity: 1,
      event_id: "e1",
      _pos: "(0,1)",
    },
  ],
  slices: [
    {
      column: "player_id",
      values: new Set([A, B]),
      requires: [
        { column: "created_at", kind: "atLeast", value: "2026-11-01T00:00:00Z" },
      ],
    },
  ],
};

describe("answering a read from the snapshot", () => {
  it("answers a read pinned inside a slice, filtered and ordered like Postgres", async () => {
    const rows = await ask(
      snapshotOf({ flares }),
      `flares?select=id,quantity&player_id=in.(${A},${B})&status=eq.open&created_at=gte.2026-11-02T00:00:00.000Z&order=created_at.desc`,
    );
    /* f1 and f3 tie on created_at: broken by write order, f3 first. */
    expect(rows).toEqual([
      { id: "f3", quantity: 1 },
      { id: "f1", quantity: 2 },
    ]);
  });

  it("refuses an id outside the slice, so it goes to the database", async () => {
    expect(
      await ask(
        snapshotOf({ flares }),
        `flares?select=id&player_id=in.(${A},${C})&created_at=gte.2026-11-02T00:00:00Z`,
      ),
    ).toBeNull();
  });

  it("refuses a read reaching further back than the slice loaded", async () => {
    expect(
      await ask(
        snapshotOf({ flares }),
        `flares?select=id&player_id=eq.${A}&created_at=gte.2026-10-01T00:00:00Z`,
      ),
    ).toBeNull();
    expect(
      await ask(snapshotOf({ flares }), `flares?select=id&player_id=eq.${A}`),
    ).toBeNull();
  });

  it("keeps SQL's null rules: a null is never equal or unequal", async () => {
    const rows = await ask(
      snapshotOf({ flares }),
      `flares?select=id&player_id=in.(${A},${B})&created_at=gte.2026-11-02T00:00:00Z&event_id=neq.e1`,
    );
    expect(rows).toEqual([]);
    const nulls = await ask(
      snapshotOf({ flares }),
      `flares?select=id&player_id=in.(${A},${B})&created_at=gte.2026-11-02T00:00:00Z&event_id=is.null&order=created_at.desc`,
    );
    expect(nulls?.map((row) => row.id)).toEqual(["f1", "f2"]);
  });

  it("never returns the hidden position, even for select=*", async () => {
    const rows = await ask(
      snapshotOf({ flares }),
      `flares?select=*&player_id=eq.${B}&created_at=gte.2026-11-02T00:00:00Z`,
    );
    expect(rows?.[0]).not.toHaveProperty("_pos");
    expect(rows?.[0]).toHaveProperty("quantity", 1);
  });

  it("leaves counts, single-row answers, ranges and unknown operators to the database", async () => {
    const snap = snapshotOf({ flares });
    const pinned = `flares?select=id&player_id=eq.${A}&created_at=gte.2026-11-02T00:00:00Z`;
    expect(await ask(snap, pinned, { prefer: "count=exact" })).toBeNull();
    expect(
      await ask(snap, pinned, { accept: "application/vnd.pgrst.object+json" }),
    ).toBeNull();
    expect(await ask(snap, pinned, { range: "0-9" })).toBeNull();
    expect(await ask(snap, `${pinned}&note=ilike.*x*`)).toBeNull();
    expect(
      await ask(
        snap,
        `flares?select=id,players(name)&player_id=eq.${A}&created_at=gte.2026-11-02T00:00:00Z`,
      ),
    ).toBeNull();
  });

  it("leaves text ordering to the database: its collation is not JavaScript's", async () => {
    expect(
      await ask(
        snapshotOf({ flares }),
        `flares?select=id&player_id=eq.${A}&created_at=gte.2026-11-02T00:00:00Z&order=status.asc`,
      ),
    ).toBeNull();
  });

  it("answers or=(a.eq.x,b.eq.x) only when every branch is covered", async () => {
    const blocks: TableSnapshot = {
      rows: [{ blocker_id: A, blocked_id: B }],
      slices: [
        { column: "blocker_id", values: new Set([A]), requires: [] },
        { column: "blocked_id", values: new Set([A]), requires: [] },
      ],
    };
    const snap = snapshotOf({ player_blocks: blocks });
    expect(
      await ask(
        snap,
        `player_blocks?select=blocker_id,blocked_id&or=(blocker_id.eq.${A},blocked_id.eq.${A})`,
      ),
    ).toEqual([{ blocker_id: A, blocked_id: B }]);
    expect(
      await ask(
        snap,
        `player_blocks?select=blocker_id&or=(blocker_id.eq.${B},blocked_id.eq.${A})`,
      ),
    ).toBeNull();
  });

  it("answers a newest-first read only with the same filters and no larger limit", async () => {
    const top: TableSnapshot = {
      rows: flares.rows,
      slices: [],
      tops: [
        {
          filters: ["status=eq.open"],
          time: { column: "created_at", min: "2026-11-01T00:00:00Z" },
          order: "created_at.desc",
          limit: 120,
        },
      ],
    };
    const snap = snapshotOf({ flares: top });
    expect(
      await ask(
        snap,
        "flares?select=id&status=eq.open&created_at=gte.2026-11-02T00:00:00Z&order=created_at.desc&limit=120",
      ),
    ).toHaveLength(2);
    expect(
      await ask(
        snap,
        "flares?select=id&status=eq.open&created_at=gte.2026-11-02T00:00:00Z&order=created_at.desc&limit=121",
      ),
    ).toBeNull();
    expect(
      await ask(
        snap,
        "flares?select=id&status=eq.traded&created_at=gte.2026-11-02T00:00:00Z&order=created_at.desc&limit=10",
      ),
    ).toBeNull();
  });

  it("refuses a column the snapshot did not load", async () => {
    const cards: TableSnapshot = {
      rows: [{ id: "c1", exact_name: "Luffy" }],
      slices: [{ column: "id", values: new Set(["c1"]), requires: [] }],
      columns: new Set(["id", "exact_name"]),
    };
    const snap = snapshotOf({ cards });
    expect(await ask(snap, "cards?select=id,exact_name&id=in.(c1)")).toEqual([
      { id: "c1", exact_name: "Luffy" },
    ]);
    expect(await ask(snap, "cards?select=id,effect_text&id=in.(c1)")).toBeNull();
    expect(await ask(snap, "cards?select=*&id=in.(c1)")).toBeNull();
  });

  it("forgets a table the moment something writes to it", async () => {
    const snap = snapshotOf({ flares });
    forgetWritten(snap, "PATCH", `${BASE}flares?id=eq.f1`);
    expect(
      await ask(
        snap,
        `flares?select=id&player_id=eq.${A}&created_at=gte.2026-11-02T00:00:00Z`,
      ),
    ).toBeNull();
  });

  it("compares timestamps to the microsecond across zone spellings", () => {
    expect(stampMicros("2026-11-28T10:00:00.000001+00:00")).toBe(
      stampMicros("2026-11-28T10:00:00.000001Z"),
    );
    expect(stampMicros("2026-11-28T05:00:00-05:00")).toBe(
      stampMicros("2026-11-28T10:00:00Z"),
    );
    expect(stampMicros("not a time")).toBeNull();
  });
});

describe("the Feed's coverage and the SQL that earns it", () => {
  const sql = readFileSync(
    resolve(
      import.meta.dirname,
      "../../supabase/migrations/20261129090000_feed_snapshot.sql",
    ),
    "utf8",
  );

  const empty = {
    at: "2026-11-29T00:00:00Z",
    cut: {
      flare: "2026-10-30T00:00:00Z",
      recent: "2026-11-22T00:00:00Z",
      notice: "2026-11-29T00:00:00Z",
    },
    sets: Object.fromEntries(
      [
        "players",
        "authors",
        "authorSessions",
        "held",
        "wanted",
        "posts",
        "flares",
        "cards",
        "printings",
        "stores",
        "storeEvents",
        "worn",
      ].map((name) => [name, []]),
    ),
    rows: {},
  } as unknown as Parameters<typeof tablesFor>[0];

  it("covers only tables the SQL actually returns rows for", () => {
    for (const table of tablesFor(empty, A, [], null).keys()) {
      expect(sql, `feed_snapshot returns no rows for ${table}`).toContain(
        `'${table}', (`,
      );
    }
  });

  it("returns every set the coverage reads", () => {
    for (const name of Object.keys(empty.sets)) {
      expect(sql, `feed_snapshot returns no '${name}' set`).toContain(`'${name}', (`);
    }
  });

  it("is a read-only function only the server's key may call", () => {
    expect(sql).toMatch(/language sql\s+stable/);
    expect(sql).not.toMatch(/\b(insert|update|delete)\s+(into|from|public\.)/i);
    expect(sql).toContain(
      "revoke all on function public.feed_snapshot(uuid, text[], double precision[]) from anon",
    );
    expect(sql).toContain(
      "revoke all on function public.feed_snapshot(uuid, text[], double precision[]) from authenticated",
    );
  });
});
