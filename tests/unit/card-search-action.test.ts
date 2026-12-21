import { beforeEach, describe, expect, it, vi } from "vitest";

import { highlightParts, printingLabel } from "@/lib/cards/schema";

const searchCards = vi.fn();
const catalogueIsEmpty = vi.fn();
vi.mock("@/lib/cards/search", () => ({
  SEARCH_LIMIT: 20,
  searchCards: (...args: unknown[]) => searchCards(...args),
  catalogueIsEmpty: () => catalogueIsEmpty(),
}));

const { runCardSearch } = await import("@/lib/cards/run-search");

const hit = {
  id: "1",
  exactName: "Monkey D. Luffy",
  canonicalCardNumber: "OP01-024",
};

beforeEach(() => {
  searchCards.mockReset().mockResolvedValue([]);
  catalogueIsEmpty.mockReset().mockResolvedValue(false);
});

describe("runCardSearch", () => {
  it("searches by exact name", async () => {
    searchCards.mockResolvedValue([hit]);

    const result = await runCardSearch("Monkey D. Luffy");

    expect(result).toMatchObject({ poolEmpty: false });
    expect(searchCards).toHaveBeenCalledWith("Monkey D. Luffy", expect.anything());
  });

  it("searches by partial name", async () => {
    searchCards.mockResolvedValue([hit]);

    expect((await runCardSearch("luffy"))?.results).toEqual([hit]);
    expect(searchCards).toHaveBeenCalledWith("luffy", expect.anything());
  });

  it("searches by card number, with or without the dash", async () => {
    await runCardSearch("OP01-024");
    await runCardSearch("op01024");

    expect(searchCards).toHaveBeenNthCalledWith(1, "OP01-024", expect.anything());
    expect(searchCards).toHaveBeenNthCalledWith(2, "op01024", expect.anything());
  });

  it("collapses whitespace before searching", async () => {
    await runCardSearch("  monkey   d   luffy  ");

    expect(searchCards).toHaveBeenCalledWith("monkey d luffy", expect.anything());
  });

  it("passes filters through as nulls when absent", async () => {
    await runCardSearch("luffy");

    expect(searchCards).toHaveBeenCalledWith("luffy", {
      setCode: null,
      cardType: null,
      color: null,
      game: null,
    });
  });

  it("passes supplied filters through", async () => {
    await runCardSearch("luffy", { setCode: "OP01", color: "red" });

    expect(searchCards).toHaveBeenCalledWith("luffy", {
      setCode: "OP01",
      cardType: null,
      color: "red",
      game: null,
    });
  });

  /*
   * No match is an answer, not a failure. Reporting it as an error would make
   * a correct "that card does not exist" look like the app is broken.
   */
  it("treats no matches as a result", async () => {
    expect(await runCardSearch("zzzzqqqq")).toMatchObject({
      poolEmpty: false,
    });
  });

  /*
   * "Nothing matched" and "nothing is loaded" are the same screen to a player
   * and completely different problems. Only the second is a setup task.
   */
  it("distinguishes an empty catalog from a query that matched nothing", async () => {
    catalogueIsEmpty.mockResolvedValue(true);

    expect(await runCardSearch("luffy")).toMatchObject({ poolEmpty: true });
  });

  it("does not count the catalog when the search found something", async () => {
    searchCards.mockResolvedValue([hit]);

    await runCardSearch("luffy");

    expect(catalogueIsEmpty).not.toHaveBeenCalled();
  });

  it("refuses a query below the minimum without querying", async () => {
    expect(await runCardSearch("z")).toBeNull();
    expect(await runCardSearch("  ")).toBeNull();
    expect(searchCards).not.toHaveBeenCalled();
  });

  it("refuses an over-long query", async () => {
    expect(await runCardSearch("x".repeat(200))).toBeNull();
    expect(searchCards).not.toHaveBeenCalled();
  });

  /* The route turns this into "could not search", never into no matches. */
  it("says so when the catalogue could not be asked", async () => {
    searchCards.mockRejectedValue(new Error('relation "cards" does not exist'));

    await expect(runCardSearch("luffy")).rejects.toThrow();
  });
});

/**
 * Keyword narrowing, at the seam where it actually runs.
 *
 * The parser has its own tests. These pin the two things only the
 * run can be responsible for: that the filters reach the catalog,
 * and that a guess made from prose never costs somebody results.
 */
describe("runCardSearch: narrowing from keywords", () => {
  it("sends the type to the catalog and searches only the name", async () => {
    searchCards.mockResolvedValue([hit]);

    const result = await runCardSearch("luffy leader");

    expect(searchCards).toHaveBeenCalledWith("luffy", {
      setCode: null,
      cardType: "leader",
      color: null,
      game: null,
    });
    expect(result).toMatchObject({ query: "luffy" });
  });

  it("sends a colour and a set alongside it", async () => {
    searchCards.mockResolvedValue([hit]);

    await runCardSearch("red op01 luffy");

    expect(searchCards).toHaveBeenCalledWith("luffy", {
      setCode: "OP01",
      cardType: null,
      color: "red",
      game: null,
    });
  });

  /*
   * The guard. "black" is a colour and also the start of plenty of card
   * names, so narrowing is a guess — and a guess must never leave
   * somebody with fewer results than they had before.
   */
  it("falls back to the whole query when narrowing finds nothing", async () => {
    searchCards.mockResolvedValueOnce([]).mockResolvedValueOnce([hit]);

    const result = await runCardSearch("black maria");

    expect(searchCards).toHaveBeenNthCalledWith(1, "maria", {
      setCode: null,
      cardType: null,
      color: "black",
      game: null,
    });
    expect(searchCards).toHaveBeenNthCalledWith(2, "black maria", {
      setCode: null,
      cardType: null,
      color: null,
      game: null,
    });
    expect(result).toMatchObject({ query: "black maria" });
    expect((result as { results: unknown[] }).results).toHaveLength(1);
  });

  it("does not retry when the narrowed search found something", async () => {
    searchCards.mockResolvedValue([hit]);

    await runCardSearch("luffy leader");

    expect(searchCards).toHaveBeenCalledTimes(1);
  });

  it("does not retry a query it never narrowed", async () => {
    searchCards.mockResolvedValue([]);

    await runCardSearch("monkey d luffy");

    expect(searchCards).toHaveBeenCalledTimes(1);
  });

  /* A control the UI sets is a decision; a word in a search box is a
     guess, so the decision wins. */
  it("lets an explicit filter beat one read out of the text", async () => {
    searchCards.mockResolvedValue([hit]);

    await runCardSearch("luffy leader", { cardType: "character" });

    expect(searchCards).toHaveBeenCalledWith(
      "luffy",
      expect.objectContaining({ cardType: "character" }),
    );
  });
});

describe("printingLabel", () => {
  const base = {
    id: "11111111-1111-1111-1111-111111111111",
    setCode: "OP01",
    setName: "Romance Dawn",
    printingLabel: "OP01",
    variantType: null,
    rarity: null,
    printingName: null,
    isPromo: null,
    imageUrl: null,
  };

  it("uses the provider's label", () => {
    expect(printingLabel(base)).toBe("OP01");
  });

  it("appends a variant only when the provider gave one", () => {
    expect(printingLabel({ ...base, variantType: "Alternate Art" })).toBe(
      "OP01 · Alternate Art",
    );
  });

  // Nothing to say beats an empty chip.
  it("returns null when there is nothing meaningful to show", () => {
    expect(printingLabel({ ...base, setCode: null, printingLabel: null })).toBeNull();
  });
});

describe("highlightParts", () => {
  it("splits around a case-insensitive match", () => {
    expect(highlightParts("Monkey D. Luffy", "luffy")).toEqual([
      { text: "Monkey D. ", match: false },
      { text: "Luffy", match: true },
    ]);
  });

  it("returns the whole string when the term is empty", () => {
    expect(highlightParts("Luffy", "")).toEqual([{ text: "Luffy", match: false }]);
  });

  /*
   * The term is user input. Treating it as a pattern would let a stray
   * bracket throw while someone is typing.
   */
  it("treats regex metacharacters as literal text", () => {
    for (const term of ["(", "[a-z]", "*", "\\"]) {
      expect(() => highlightParts("Monkey D. Luffy", term)).not.toThrow();
    }

    expect(highlightParts("Monkey D. Luffy", ".")).toContainEqual({
      text: ".",
      match: true,
    });
  });
});
