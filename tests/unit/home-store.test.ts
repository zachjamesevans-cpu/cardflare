import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import {
  HOME_STORE,
  MAKE_HOME_STORE,
  REMOVE_HOME_STORE,
} from "@/lib/stores/store-page-copy";

const read = (path: string) => readFileSync(path, "utf8");

/*
 * Home store (2026-12-24): the one shop a player calls home, kept apart
 * from following, private to the player.
 */
describe("home store", () => {
  const migration = read("supabase/migrations/20261224090000_player_home_store.sql");

  it("is its own table, one per player, closed to clients, with a written rollback", () => {
    expect(migration).toContain("create table if not exists public.player_home_store");
    expect(migration).toContain("player_id uuid primary key");
    expect(migration).toContain("revoke all on public.player_home_store from anon;");
    expect(migration).toContain(
      "revoke all on public.player_home_store from authenticated;",
    );
    expect(migration).toContain("drop table if exists public.player_home_store;");
    expect(migration).not.toContain("player_locals (");
  });

  it("never touches following", () => {
    const lib = read("src/lib/players/home-store.ts");
    expect(lib).not.toContain("player_locals");
    expect(lib).toContain('.from("player_home_store")');
  });

  it("is read and written only for the signed-in player", () => {
    const route = read("src/app/api/v1/home-store/route.ts");
    expect(route.match(/if \(!player\) return unauthorized\(\);/g)?.length).toBe(3);
    const action = read("src/lib/players/home-store-actions.ts");
    expect(action).toContain("await getViewer()");
    expect(read("src/app/api/v1/stores/[storeId]/route.ts")).toContain(
      "home: account ? home === store.storeId : undefined",
    );
  });

  it("says the same words on both platforms", () => {
    expect(HOME_STORE).toBe("Your home store");
    expect(MAKE_HOME_STORE).toBe("Make this my home store");
    /* Behind the three dots since the minimal pass (2026-12-24). */
    expect(REMOVE_HOME_STORE).toBe("Remove home store");
    expect(read("mobile/src/screens/store-profile.tsx")).toContain(
      "home ? REMOVE_HOME_STORE : MAKE_HOME_STORE",
    );
    expect(read("src/components/stores/store-more-menu.tsx")).toContain(
      "home ? REMOVE_HOME_STORE : MAKE_HOME_STORE",
    );
  });
});
