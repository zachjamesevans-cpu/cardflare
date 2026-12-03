import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The founder's three notes on TestFlight build 121.
 *
 * 1. "zip code entry/location on sign up should be centered, not
 *    sitting at the top of the screen."
 * 2. "I opened the flame flame fruit collection, and there's a black
 *    bar at bottom, so it's not a true slide up."
 * 3. "When I made a new account and posted the same Luffy I did on the
 *    other account it gave me an error 'you already have one of these
 *    cards up', even though I had no flares."
 */

const ROOT = resolve(import.meta.dirname, "../..");
const read = (path: string) => readFileSync(resolve(ROOT, path), "utf8");

/** The source of one top-level function, up to the next one. */
function fn(source: string, name: string): string {
  const start = source.indexOf(`function ${name}(`);
  expect(start).toBeGreaterThanOrEqual(0);
  const next = source.indexOf("\nfunction ", start + 1);
  const nextExport = source.indexOf("\nexport function ", start + 1);
  const ends = [next, nextExport].filter((at) => at > 0);
  return source.slice(start, ends.length ? Math.min(...ends) : undefined);
}

describe("1. the sign-up steps sit in the middle of the screen", () => {
  const shell = fn(read("mobile/src/screens/welcome.tsx"), "StepShell");

  it("lets the scroll fill the screen and centres the step in it", () => {
    expect(shell).toContain("flexGrow: 1");
    expect(shell).toMatch(/flex: 1, justifyContent: "center"/);
    /* Centred on the whole screen: as much room below as above. */
    expect(shell).toContain("paddingTop: spacing(14)");
    expect(shell).toContain("paddingBottom: spacing(14)");
  });

  it("stays usable with the keyboard up", () => {
    expect(shell).toContain("KeyboardAvoidingView");
    expect(shell).toContain("automaticallyAdjustKeyboardInsets");
    expect(shell).toContain('keyboardShouldPersistTaps="handled"');
  });

  it("is the shell every sign-up step uses: account, games and where", () => {
    const screen = read("mobile/src/screens/welcome.tsx");
    for (const step of ["<AccountStep", "<GamesStep", "<WhereStep"]) {
      const at = screen.indexOf(step);
      expect(at).toBeGreaterThan(0);
      expect(screen.lastIndexOf("<StepShell", at)).toBeGreaterThan(0);
    }
  });

  it("matches the website's welcome steps, which were already centred", () => {
    for (const page of [
      "src/app/welcome/games/page.tsx",
      "src/app/welcome/where/page.tsx",
    ]) {
      expect(read(page)).toContain("min-h-dvh flex-col items-center justify-center");
    }
  });
});

describe("2. a shop sheet runs to the bottom edge", () => {
  const sheet = fn(read("mobile/src/shop-sheets.tsx"), "Sheet");

  it("pads the list for the home indicator, not the panel", () => {
    const panel = sheet.slice(
      sheet.indexOf("<SwipeToClose"),
      sheet.indexOf("<ScrollView"),
    );
    expect(panel).not.toMatch(/paddingBottom:/);
    const list = sheet.slice(sheet.indexOf("<ScrollView"));
    expect(list).toContain("paddingBottom: spacing(4) + insets.bottom");
  });

  it("frames every shop sheet, the item, the gift and the set", () => {
    const sheets = read("mobile/src/shop-sheets.tsx");
    expect(sheets.match(/<Sheet onClose=\{onClose\}>/g)?.length).toBe(3);
    expect(sheets.match(/<Modal /g)?.length).toBe(1);
  });

  it("the showcase dress sheet already pads its list, not its panel", () => {
    const dress = read("mobile/src/showcase-dress-sheet.tsx");
    const list = dress.slice(dress.indexOf("<ScrollView"));
    expect(list).toContain("paddingBottom: insets.bottom + spacing(4)");
  });
});

describe("3. one account's Flare never blocks another's", () => {
  const migrations = readdirSync(resolve(ROOT, "supabase/migrations")).sort();
  const lastIndex = [...migrations]
    .reverse()
    .find((file) =>
      read(`supabase/migrations/${file}`).includes(
        "create unique index flares_unique_idx",
      ),
    );

  it("narrows the board's unique index to board rows", () => {
    expect(lastIndex).toBe("20261207090000_board_unique_index_skips_area_flares.sql");
    const sql = read(`supabase/migrations/${lastIndex}`);
    expect(sql).toMatch(
      /create unique index flares_unique_idx\s+on public\.flares \(event_id, player_session_id, card_id, printing_id, intent\)\s+nulls not distinct\s+where event_id is not null;/,
    );
  });

  it("leaves area Flares to their own per-account, open-only index", () => {
    const sql = read("supabase/migrations/20261002090000_area_flares.sql");
    expect(sql).toMatch(
      /flares_area_unique_idx\s+on public\.flares \(player_id, card_id, printing_id, intent\)\s+where event_id is null and status = 'open'/,
    );
  });

  it("never names the partial index in an upsert", () => {
    expect(read("src/lib/lists/repository.ts")).not.toContain(
      'onConflict: "event_id,player_session_id,card_id,printing_id,intent"',
    );
  });

  it("checks duplicates by account on the server, not on the phone", () => {
    const area = read("src/lib/local/area.ts");
    const insert = area.slice(area.indexOf("export async function insertAreaFlares"));
    expect(insert).toContain('.eq("player_id", playerId)');
    expect(insert).toContain('.eq("status", "open")');
  });
});

/* addFlare against a stand-in database: every call recorded in order. */
type Call = { table: string; op: string; args: unknown[] };
const calls: Call[] = [];
let existingRow: { id: string } | null = null;
let writeError: { code: string } | null = null;

function chain(table: string) {
  const record = (op: string, args: unknown[]) => calls.push({ table, op, args });
  let terminal: "count" | "read" | "write" = "read";
  const builder: Record<string, unknown> = {};
  for (const op of ["select", "eq", "is", "in", "update", "insert"]) {
    builder[op] = (...args: unknown[]) => {
      record(op, args);
      if (op === "select" && (args[1] as { head?: boolean } | undefined)?.head)
        terminal = "count";
      if (op === "update" || op === "insert") terminal = "write";
      return builder;
    };
  }
  builder.maybeSingle = async () => {
    record("maybeSingle", []);
    return { data: existingRow, error: null };
  };
  builder.then = (resolve: (value: unknown) => void) =>
    resolve(
      terminal === "count"
        ? { count: 0, error: null }
        : terminal === "write"
          ? { error: writeError }
          : { data: [], error: null },
    );
  return builder;
}

vi.mock("@/lib/supabase/admin", () => ({
  isSupabaseConfigured: () => true,
  getSupabaseAdmin: () => ({ from: (table: string) => chain(table) }),
}));

describe("addFlare, without the upsert", async () => {
  const { addFlare } = await import("@/lib/lists/repository");
  const input = {
    cardId: "card-luffy",
    printingId: null,
    quantity: 1,
    note: null,
    deckLabel: null,
  };

  beforeEach(() => {
    calls.length = 0;
    existingRow = null;
    writeError = null;
  });

  it("inserts a card the board does not have, keyed as the index is", async () => {
    expect(await addFlare("event-1", "session-1", input)).toEqual({ ok: true });
    const ops = calls.map((call) => call.op);
    expect(ops).not.toContain("upsert");
    expect(calls).toContainEqual({
      table: "flares",
      op: "is",
      args: ["printing_id", null],
    });
    expect(calls).toContainEqual({
      table: "flares",
      op: "eq",
      args: ["intent", "want"],
    });
    const insert = calls.find((call) => call.op === "insert");
    expect(insert?.args[0]).toMatchObject({
      event_id: "event-1",
      player_session_id: "session-1",
      card_id: "card-luffy",
      printing_id: null,
      intent: "want",
      status: "open",
    });
  });

  it("updates the row already there: more copies, or a cancelled one back open", async () => {
    existingRow = { id: "flare-9" };
    expect(
      await addFlare("event-1", "session-1", {
        ...input,
        printingId: "p-1",
        quantity: 3,
      }),
    ).toEqual({ ok: true });
    expect(calls).toContainEqual({
      table: "flares",
      op: "eq",
      args: ["printing_id", "p-1"],
    });
    expect(calls.some((call) => call.op === "insert")).toBe(false);
    const update = calls.find((call) => call.op === "update");
    expect(update?.args[0]).toMatchObject({ quantity: 3, status: "open" });
    expect(calls.at(-1)).toEqual({
      table: "flares",
      op: "eq",
      args: ["id", "flare-9"],
    });
  });

  it("treats a raced duplicate as up, and anything else as unavailable", async () => {
    writeError = { code: "23505" };
    expect(await addFlare("event-1", "session-1", input)).toEqual({ ok: true });
    writeError = { code: "XX000" };
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await addFlare("event-1", "session-1", input)).toEqual({
      ok: false,
      reason: "unavailable",
    });
    quiet.mockRestore();
  });
});

describe("what a device keeps for an account goes with the account", () => {
  it("the website drops the Flare draft and the search game on sign-out", async () => {
    const { ACCOUNT_LOCAL_KEYS, forgetAccountLocals } =
      await import("@/lib/account-locals");
    const store = new Map<string, string>([
      ["flare-draft", "{}"],
      ["cf-search-game", "one-piece"],
      ["cardflare:recent-searches:player-a", "[]"],
      ["cardflare.backdrop", "black"],
    ]);
    forgetAccountLocals({ removeItem: (key: string) => void store.delete(key) });
    expect([...store.keys()].sort()).toEqual([
      "cardflare.backdrop",
      "cardflare:recent-searches:player-a",
    ]);
    expect(ACCOUNT_LOCAL_KEYS).toEqual(["flare-draft", "cf-search-game"]);
  });

  it("the keys are the ones the draft, the search and the cart actually use", async () => {
    const { DRAFT_KEY } = await import("@/components/flares/draft");
    expect(DRAFT_KEY).toBe("flare-draft");
    expect(read("src/components/cards/card-search.tsx")).toContain(
      "const REMEMBERED_GAME_KEY = SEARCH_GAME_KEY;",
    );
    expect(read("src/components/flares/flare-cart.ts")).toContain(
      'export const CART_CHANGED = "cf-flare-cart";',
    );
    expect(read("src/lib/account-locals.ts")).toContain(
      'const CART_CHANGED = "cf-flare-cart";',
    );
  });

  it("every website sign-out, and account deletion, forgets them", () => {
    for (const page of [
      "src/components/layout/app-shell.tsx",
      "src/app/profile/settings/settings-content.tsx",
      "src/app/signup/page.tsx",
    ]) {
      const source = read(page);
      expect(source).toMatch(/<SignOutForm action=\{signOut(ToSignup)?\}>/);
      expect(source).not.toMatch(/<form action=\{signOut(ToSignup)?\}>/);
    }
    expect(read("src/components/auth/sign-out-form.tsx")).toContain(
      "onSubmit={() => forgetAccountLocals()}",
    );
    expect(read("src/components/players/delete-account-form.tsx")).toContain(
      "onSubmit={() => forgetAccountLocals()}",
    );
  });

  it("the app's in-memory copies are dropped on sign-out too", () => {
    expect(read("mobile/src/my-flares.ts")).toContain("onSignedOut(forgetMyFlares);");
    const cart = read("mobile/src/flare-cart.ts");
    expect(cart).toMatch(/onSignedOut\(\(\) => \{\s+lines = \[\];\s+loaded = null;/);
    expect(read("mobile/src/showcase-pick.ts")).toMatch(
      /onSignedOut\(\(\) => \{\s+keys\.clear\(\);/,
    );
  });

  it("the app's sign-out still sweeps the cache the composer draft lives in", () => {
    const api = read("mobile/src/api.ts");
    const forget = api.slice(api.indexOf("async function forgetAccountLocals"));
    expect(forget.slice(0, forget.indexOf("\n}\n"))).toContain("await clearCache();");
    expect(read("mobile/src/cache.ts")).toContain(
      "const keyFor = (kind: string, playerId: string, suffix?: string) =>",
    );
  });
});
