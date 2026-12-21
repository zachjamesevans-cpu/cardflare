import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

import { leftovers } from "../../mobile/src/post-leftovers";

/** "Posted 7 of 10" keeps the three (mobile/src/post-leftovers.ts). */

const line = (cardId: string, printingId: string | null = null) => ({
  cardId,
  printingId,
});
const never = () => false;

describe("what stays in the composer", () => {
  it("keeps the cards that did not go", () => {
    expect(
      leftovers(
        [line("a"), line("b"), line("c")],
        { total: 3, posted: 1, alreadyUp: 0, postedCardIds: ["b"] },
        never,
      ),
    ).toEqual([line("a"), line("c")]);
  });

  it("keeps nothing when the rest were up already", () => {
    expect(
      leftovers(
        [line("a"), line("b")],
        { total: 2, posted: 1, alreadyUp: 1, postedCardIds: ["a"] },
        never,
      ),
    ).toEqual([]);
  });

  it("drops a card known to be up from among the ones that failed", () => {
    expect(
      leftovers(
        [line("a"), line("b"), line("c")],
        { total: 3, posted: 1, alreadyUp: 1, postedCardIds: ["a"] },
        (each) => each.cardId === "b",
      ),
    ).toEqual([line("c")]);
  });

  it("keeps both arts when one of two went and nothing says which", () => {
    const sent = [line("a", "p1"), line("a", "p2")];
    expect(
      leftovers(sent, { total: 2, posted: 1, postedCardIds: ["a"] }, never),
    ).toEqual(sent);
  });

  it("empties as it always did for a server that does not say", () => {
    expect(leftovers([line("a")], { total: 1, posted: 1 }, never)).toEqual([]);
    expect(leftovers([line("a")], {}, never)).toEqual([]);
  });
});

describe("the composer", () => {
  const source = readFileSync(
    resolve(import.meta.dirname, "../../mobile/src/screens/flare-composer.tsx"),
    "utf8",
  );

  it("puts them back in the draft, on disk and in the cart's count", () => {
    expect(source).toContain("leftovers(draft.items, result,");
    expect(source).toContain('writeCache("composer", draftKey, next)');
    expect(source).toContain("cartSaved(next.items);");
  });

  it("writes a waiting draft on the way out instead of dropping it", () => {
    expect(source).toContain("useEffect(() => saveNow, [saveNow]);");
    expect(source).toContain("unsaved.current = { key: draftKey, draft };");
  });
});

it("the website keeps them too, by the same rule", () => {
  const file = (path: string) => readFileSync(resolve(path), "utf8");
  expect(file("src/lib/flares/post-leftovers.ts")).toBe(
    file("mobile/src/post-leftovers.ts"),
  );
  expect(file("src/components/flares/flare-composer.tsx")).toContain("leftovers(");
});
