import { beforeEach, describe, expect, it, vi } from "vitest";

import { resetRateLimits } from "@/lib/rate-limit";

const getViewer = vi.fn();
const getPlayerSession = vi.fn();
const runCardSearch = vi.fn();
const searchPlayersByName = vi.fn();
const searchStores = vi.fn();
let ip = "203.0.113.1";

vi.mock("next/headers", () => ({
  headers: async () => ({
    get: (name: string) => (name === "x-forwarded-for" ? ip : null),
  }),
}));
vi.mock("@/lib/auth/session", () => ({ getViewer: () => getViewer() }));
vi.mock("@/lib/players/session", () => ({
  getPlayerSession: () => getPlayerSession(),
}));
vi.mock("@/lib/players/accounts", () => ({ playerForUser: async () => null }));
vi.mock("@/lib/cards/run-search", () => ({
  runCardSearch: (...args: unknown[]) => runCardSearch(...args),
}));
vi.mock("@/lib/players/search", () => ({
  searchPlayersByName: (...args: unknown[]) => searchPlayersByName(...args),
}));
vi.mock("@/lib/stores/search", () => ({
  searchStores: (...args: unknown[]) => searchStores(...args),
}));

const { GET } = await import("@/app/api/search/route");
const { askSearch } = await import("@/lib/search/ask");

const ALL = "kinds=cards,players,stores";
const ask = (query: string) =>
  GET(new Request(`https://cardflare.gg/api/search?${query}`));

beforeEach(() => {
  resetRateLimits();
  vi.spyOn(console, "error").mockImplementation(() => {});
  getViewer.mockReset().mockResolvedValue({
    kind: "player",
    playerId: "me",
    user: { id: "user-1" },
  });
  getPlayerSession.mockReset().mockResolvedValue(null);
  runCardSearch
    .mockReset()
    .mockResolvedValue({ query: "luffy", results: [{ id: "c1" }], poolEmpty: false });
  searchPlayersByName.mockReset().mockResolvedValue([{ playerId: "p1" }]);
  searchStores.mockReset().mockResolvedValue([{ storeId: "s1" }]);
});

describe("GET /api/search", () => {
  it("answers all three kinds in one request", async () => {
    expect(await (await ask(`q=luffy&${ALL}&game=lorcana`)).json()).toEqual({
      cards: [{ id: "c1" }],
      players: [{ playerId: "p1" }],
      stores: [{ storeId: "s1" }],
      poolEmpty: false,
    });
    expect(runCardSearch).toHaveBeenCalledWith("luffy", { game: "lorcana" });
    /* Whoever is asking, so nobody blocked either way is found. */
    expect(searchPlayersByName).toHaveBeenCalledWith("luffy", "me");
  });

  it("reads only the kinds asked for", async () => {
    await ask("q=luffy&kinds=cards");
    expect(searchPlayersByName).not.toHaveBeenCalled();
    expect(searchStores).not.toHaveBeenCalled();
  });

  it("a kind that failed is null and the others still answer", async () => {
    runCardSearch.mockRejectedValue(new Error('relation "cards" does not exist'));
    const body = await (await ask(`q=luffy&${ALL}`)).text();
    expect(JSON.parse(body)).toMatchObject({
      cards: null,
      players: [{ playerId: "p1" }],
      stores: [{ storeId: "s1" }],
    });
    expect(body).not.toContain("relation");
  });

  it("is not an open directory of players", async () => {
    getViewer.mockResolvedValue({ kind: "anonymous" });
    expect(await (await ask(`q=luffy&${ALL}`)).json()).toMatchObject({
      cards: [{ id: "c1" }],
      players: [],
    });
    expect(searchPlayersByName).not.toHaveBeenCalled();

    getPlayerSession.mockResolvedValue({ id: "guest" });
    await ask(`q=luffy&${ALL}`);
    expect(searchPlayersByName).toHaveBeenCalledWith("luffy");
  });

  it("asks for nothing under two characters, and trims a very long search", async () => {
    await ask(`q=l&${ALL}`);
    expect(runCardSearch).not.toHaveBeenCalled();
    await ask(`q=${"x".repeat(200)}&${ALL}`);
    expect(runCardSearch.mock.calls[0]?.[0]).toHaveLength(60);
  });

  it("counts a signed-in player by account and a visitor by network", async () => {
    for (let i = 0; i < 120; i += 1) await ask("q=luffy&kinds=cards");
    expect((await ask("q=luffy&kinds=cards")).status).toBe(429);
    /* Somebody else on the same wifi still searches. */
    getViewer.mockResolvedValue({
      kind: "player",
      playerId: "you",
      user: { id: "user-2" },
    });
    expect((await ask("q=luffy&kinds=cards")).status).toBe(200);

    getViewer.mockResolvedValue({ kind: "anonymous" });
    for (let i = 0; i < 120; i += 1) await ask("q=luffy&kinds=cards");
    expect((await ask("q=luffy&kinds=cards")).status).toBe(429);
    ip = "203.0.113.2";
    expect((await ask("q=luffy&kinds=cards")).status).toBe(200);
  });
});

describe("askSearch", () => {
  it("throws when turned away, so the page can say it could not search", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("{}", { status: 429 })),
    );
    await expect(askSearch("luffy", ["cards"])).rejects.toThrow();
    vi.unstubAllGlobals();
  });
});
