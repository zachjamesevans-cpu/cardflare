import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { FakeDb } from "../helpers/fake-supabase";

/**
 * A block hides somebody's binders the way it hides their profile, from
 * either side, on every door. A signed-out share link stays open.
 */

const db = new FakeDb();
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/admin", () => ({
  isSupabaseConfigured: () => true,
  getSupabaseAdmin: () => ({ from: db.from }),
}));
vi.mock("@/lib/nearby/matching", () => ({ afterHolderChanged: async () => {} }));
vi.mock("@/lib/after-response", () => ({ afterResponse: () => {} }));

const { listBinders, readBinder } = await import("@/lib/binder/binder");

beforeEach(() => {
  db.tables = {};
  db.add("players", { id: "maya", display_name: "Maya" });
  db.add("binders", {
    id: "b1",
    player_id: "maya",
    name: "Trades",
    for_trade: true,
    is_public: true,
    cover: "charcoal",
    position: 0,
  });
  db.add("binder_cards", {
    binder_id: "b1",
    card_id: "c1",
    printing_id: null,
    quantity: 1,
    position: 0,
    note: null,
  });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("a binder across a block", () => {
  it.each([
    ["sam blocked maya", "sam", "maya"],
    ["maya blocked sam", "maya", "sam"],
  ])("is not there: %s", async (_name, blocker, blocked) => {
    expect(await readBinder("maya", "sam", "b1")).not.toBeNull();
    expect(await listBinders("maya", "sam")).toHaveLength(1);

    db.add("player_blocks", { blocker_id: blocker, blocked_id: blocked });
    expect(await readBinder("maya", "sam", "b1")).toBeNull();
    expect(await listBinders("maya", "sam")).toEqual([]);
    /* Nobody else is affected, and nor is a signed-out link. */
    expect(await readBinder("maya", "alex", "b1")).not.toBeNull();
    expect(await readBinder("maya", null, "b1")).not.toBeNull();
    expect(await readBinder("maya", "maya", "b1")).not.toBeNull();
  });

  it("covers what they offer on Flares, and hearts, too", () => {
    const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");
    const picks = read("src/lib/local/chat-cards-actions.ts");
    expect(picks.slice(picks.indexOf("pickFlaresAction"))).toContain(
      "if (await blockedBetween(me, owner.data)) return [];",
    );
    const posts = read("src/lib/feed/posts.ts");
    const like = posts.slice(
      posts.indexOf("export async function likePost("),
      posts.indexOf("export async function unlikePost("),
    );
    expect(like).toContain("await blockedBetween(context.ownerPlayerId, playerId)");
  });
});
