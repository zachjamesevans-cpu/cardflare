import { describe, expect, it } from "vitest";

import type { ShowcaseCard } from "@/lib/players/profile";
import {
  beginShowcaseAdd,
  failShowcaseAdd,
  forgetShowcaseCard,
  settleShowcaseAdd,
  showcaseTileKey,
  withSettled,
} from "@/lib/players/showcase-pending";

const card = (
  cardId: string,
  printingId: string | null = null,
): Omit<ShowcaseCard, "id"> => ({
  cardId,
  printingId,
  name: "Pikachu",
  number: "025",
  imageUrl: "https://images.example/pikachu.png",
  position: 0,
  frame: null,
  holo: null,
  note: null,
  dress: {},
});

const onShelf = (id: string): ShowcaseCard => ({ ...card("on-shelf"), id });

describe("cards put on the Showcase ahead of the server", () => {
  it("refuses a second tap on the same art while the first is in flight", () => {
    const first = beginShowcaseAdd(card("a", "p1"));
    expect(first).not.toBeNull();
    expect(beginShowcaseAdd(card("a", "p1"))).toBeNull();
    /* Another art of the same card is its own add. */
    const other = beginShowcaseAdd(card("a", "p2"));
    expect(other).not.toBeNull();
    failShowcaseAdd(first!, "x");
    failShowcaseAdd(other!, "x");
  });

  it("keeps the tile's key when the server's id arrives", () => {
    const key = beginShowcaseAdd(card("b"))!;
    settleShowcaseAdd(key, "row-1");
    expect(showcaseTileKey("row-1")).toBe(key);
    expect(showcaseTileKey("row-unknown")).toBe("row-unknown");
    forgetShowcaseCard("row-1");
  });

  it("lays landed adds after the cards given, once, and not still-saving ones", () => {
    const adds = [
      { key: "k1", card: { ...card("c"), id: "row-2" }, saving: false },
      { key: "k2", card: { ...card("d"), id: "k2" }, saving: true },
    ];
    expect(withSettled([onShelf("s1")], adds).map((c) => c.id)).toEqual([
      "s1",
      "row-2",
    ]);
    /* A fresh read that already has it: not twice. */
    expect(
      withSettled([onShelf("s1"), { ...card("c"), id: "row-2" }], adds).map(
        (c) => c.id,
      ),
    ).toEqual(["s1", "row-2"]);
  });
});
