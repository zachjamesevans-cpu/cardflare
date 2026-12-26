import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { FakeDb } from "../helpers/fake-supabase";

/**
 * The store inbox (2026-12-25): a player messages a store from its page
 * ("Directions" became "Message" on a claimed store) and the store's
 * staff answer from the console, as the store. Modelled on the Support
 * inbox. This holds the words to the app's twin, the migration to its
 * shape, the server to its membership checks, the app's routes to the
 * contract the app is coded against, and the store page to its button.
 */

const read = (path: string) =>
  readFileSync(resolve(import.meta.dirname, "../..", path), "utf8");

const db = new FakeDb();
const notifyStoreReply = vi.fn();
let signedIn: { playerId: string } | null = null;

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/admin", () => ({
  isSupabaseConfigured: () => true,
  getSupabaseAdmin: () => ({ from: db.from }),
}));
vi.mock("@/lib/notifications/notify", () => ({
  notifyStoreReply: (...args: unknown[]) => notifyStoreReply(...args),
}));
vi.mock("@/lib/api/auth", () => ({
  apiPlayer: async () =>
    signedIn
      ? {
          playerId: signedIn.playerId,
          userId: "u",
          displayName: "Maya",
          handle: "maya",
        }
      : null,
  unauthorized: () => Response.json({ error: "unauthorized" }, { status: 401 }),
  badRequest: (message: string) => Response.json({ error: message }, { status: 400 }),
}));

const inbox = await import("@/lib/stores/inbox");
const storeRoute = await import("@/app/api/v1/stores/[storeId]/messages/route");
const listRoute = await import("@/app/api/v1/store-messages/route");

const CLAIMED = "11111111-1111-4111-8111-111111111111";
const UNCLAIMED = "22222222-2222-4222-8222-222222222222";
const VENDOR = "33333333-3333-4333-8333-333333333333";

beforeEach(() => {
  db.tables = {};
  db.calls = [];
  db.unique = { store_threads: [["store_id", "player_id"]] };
  notifyStoreReply.mockReset();
  signedIn = null;
  vi.spyOn(console, "error").mockImplementation(() => {});
  const store = (id: string, name: string, extra: Record<string, unknown>) =>
    db.add("stores", {
      id,
      name,
      logo_image: null,
      verified_at: null,
      claim_status: "claimed",
      listing_state: "published",
      kind: "lgs",
      ...extra,
    });
  store(CLAIMED, "Dragon's Lair", { verified_at: "2026-12-01T00:00:00Z" });
  store(UNCLAIMED, "Corner Cards", { claim_status: "unclaimed" });
  store(VENDOR, "Table Twelve", { kind: "vendor" });
  db.add("players", { id: "maya", display_name: "Maya", avatar_url: null });
  db.add("store_members", { store_id: CLAIMED, user_id: "owner-user", role: "owner" });
  db.add("store_members", { store_id: CLAIMED, user_id: "to-user", role: "staff" });
  db.add("store_members", { store_id: VENDOR, user_id: "vendor-user", role: "owner" });
});

describe("the words", () => {
  /* 2026-12-25: one line with the store in it, no "replies here". */
  it("asks the store by name when the chat is empty", async () => {
    const { storeChatEmpty } = await import("@/lib/stores/store-inbox-copy");
    expect(storeChatEmpty("Dragon's Lair")).toBe(
      "Ask Dragon's Lair about stock, events or trades.",
    );
  });

  it("are the app's, byte for byte", () => {
    expect(read("src/lib/stores/store-inbox-copy.ts")).toBe(
      read("mobile/src/store-inbox-copy.ts"),
    );
  });

  it("are used rather than retyped", () => {
    const page = read("src/app/s/[storeId]/message/page.tsx");
    expect(page).toContain("messagePlaceholder(store.name)");
    expect(page).toContain("{storeChatEmpty(store.name)}");
    expect(page).not.toContain("replies here");
    const thread = read("src/app/store/messages/[threadId]/page.tsx");
    expect(thread).toContain("replyPlaceholder(thread.player.displayName)");
    expect(thread).toContain("REPLYING_AS(store.name)");
    const list = read("src/app/store/messages/page.tsx");
    expect(list).toContain("{INBOX_EMPTY}");
    expect(list).toContain("{INBOX_EMPTY_HINT}");
    expect(read("src/lib/stores/inbox-actions.ts")).toContain("COULD_NOT_SEND");
    expect(read("src/components/stores/store-chat.tsx")).toContain("{SEND}");
    for (const source of [page, thread, list]) {
      expect(source).not.toMatch(/"Ask about stock|"Replying as|"No messages yet/);
    }
  });
});

describe("the migration", () => {
  const dir = resolve(import.meta.dirname, "../../supabase/migrations");
  const name = "20261225090000_store_inbox.sql";
  const sql = read(`supabase/migrations/${name}`);
  const body = sql
    .split("\n")
    .filter((line) => !line.trimStart().startsWith("--"))
    .join("\n");
  const kindsIn = (source: string) => {
    const at = source.lastIndexOf("add constraint notifications_kind_check");
    const list = source.slice(at, source.indexOf(")", source.indexOf("(", at) + 1));
    return [...list.matchAll(/'([a-z-]+)'/g)].map((match) => match[1]);
  };

  it("makes the two tables with their keys and indexes", () => {
    expect(body).toMatch(/create table if not exists public\.store_threads/);
    expect(body).toMatch(
      /store_id uuid not null references public\.stores \(id\) on delete cascade/,
    );
    expect(body).toMatch(
      /player_id uuid not null references public\.players \(id\) on delete cascade/,
    );
    expect(body).toMatch(/unique \(store_id, player_id\)/);
    expect(body).toMatch(/on public\.store_threads \(store_id, last_message_at desc\)/);
    expect(body).toMatch(
      /on public\.store_threads \(player_id, last_message_at desc\)/,
    );
    expect(body).toMatch(/create table if not exists public\.store_messages/);
    expect(body).toMatch(
      /thread_id uuid not null references public\.store_threads \(id\) on delete cascade/,
    );
    expect(body).toMatch(/from_store boolean not null/);
    expect(body).toMatch(/sender_user_id uuid,/);
    expect(body).toMatch(/read_at timestamptz/);
    expect(body).toMatch(/check \(char_length\(btrim\(body\)\) between 1 and 2000\)/);
  });

  it("is server only: RLS on, nothing for anon or authenticated", () => {
    for (const table of ["store_threads", "store_messages"]) {
      expect(body).toContain(`alter table public.${table} enable row level security;`);
      expect(body).toContain(`revoke all on public.${table} from anon;`);
      expect(body).toContain(`revoke all on public.${table} from authenticated;`);
    }
  });

  it("says how to roll back, at the top", () => {
    const head = sql.slice(0, sql.indexOf("begin;\n\ncreate table"));
    expect(head).toMatch(/--\s+drop table if exists public\.store_messages;/);
    expect(head).toMatch(/--\s+drop table if exists public\.store_threads;/);
    expect(head).toMatch(/notifications_kind_check/);
    expect(head).not.toMatch(/'store-reply'\s*\n/);
  });

  it("adds store-reply and keeps every kind the last list had", () => {
    const earlier = readdirSync(dir)
      .filter((file) => file < name && file.endsWith(".sql"))
      .sort()
      .map((file) => readFileSync(resolve(dir, file), "utf8"))
      .filter((source) => source.includes("add constraint notifications_kind_check"));
    const previous = kindsIn(earlier.at(-1) ?? "");
    expect(previous.length).toBeGreaterThan(10);
    const now = kindsIn(body);
    expect(now).toEqual([...previous, "store-reply"]);
  });

  it("has row types, as type aliases", () => {
    const types = read("src/lib/supabase/types.ts");
    expect(types).toMatch(/export type StoreThreadRow = \{/);
    expect(types).toMatch(/export type StoreMessageRow = \{/);
    expect(types).toMatch(/store_threads: Table</);
    expect(types).toMatch(/store_messages: Table</);
    expect(types).toMatch(/\| "store-reply"/);
  });
});

describe("the notice", () => {
  it("is titled with the store, opens the conversation, and buzzes as a message", async () => {
    const notify = read("src/lib/notifications/notify.ts");
    const fn = notify.slice(notify.indexOf("export async function notifyStoreReply"));
    expect(fn).toMatch(/const title = storeName;/);
    expect(fn).toContain("const path = `/s/${storeId}/message`;");
    expect(fn).toContain('kind: "store-reply"');
    expect(fn).toMatch(/dedupeKey: `store-reply:\$\{playerId\}:\$\{messageId/);
    const { groupForKind } = await import("@/lib/notifications/push-prefs");
    expect(groupForKind("store-reply")).toBe("messages");
  });
});

describe("the server", () => {
  it("a player writes to a claimed store, once per store", async () => {
    signedIn = null;
    const first = await inbox.writeToStore("maya", CLAIMED, "  Got any OP-12?  ");
    expect(first).toMatchObject({
      ok: true,
      line: { fromStore: false, body: "Got any OP-12?" },
    });
    const second = await inbox.writeToStore("maya", CLAIMED, "Booster box?");
    expect(second.ok).toBe(true);
    expect(db.rows("store_threads")).toHaveLength(1);
    expect(db.rows("store_messages")).toHaveLength(2);
    expect(db.rows("store_messages")[0]).toMatchObject({
      from_store: false,
      sender_user_id: null,
    });
  });

  it("refuses an unclaimed listing, a vendor and an empty line", async () => {
    expect(await inbox.writeToStore("maya", UNCLAIMED, "hi")).toEqual({
      ok: false,
      reason: "closed",
    });
    expect(await inbox.writeToStore("maya", VENDOR, "hi")).toEqual({
      ok: false,
      reason: "closed",
    });
    expect(await inbox.writeToStore("maya", CLAIMED, "   ")).toEqual({
      ok: false,
      reason: "empty",
    });
    expect(db.rows("store_threads")).toHaveLength(0);
  });

  it("checks membership before reading the inbox or a thread", async () => {
    await inbox.writeToStore("maya", CLAIMED, "hi");
    const thread = db.rows("store_threads")[0].id as string;
    db.calls = [];
    expect(await inbox.storeInbox("stranger", CLAIMED)).toBeNull();
    expect(await inbox.storeInboxThread("stranger", CLAIMED, thread)).toBeNull();
    expect(db.calls.filter((call) => call.startsWith("store_threads"))).toEqual([]);
    expect(db.calls.filter((call) => call.startsWith("store_messages"))).toEqual([]);
    expect(db.calls).toContain("store_members.select");
    /* A member of another store does not reach this store's thread. */
    expect(await inbox.storeInboxThread("vendor-user", VENDOR, thread)).toBeNull();
    expect(db.calls.filter((call) => call.startsWith("store_messages"))).toEqual([]);
  });

  it("checks membership before replying", async () => {
    await inbox.writeToStore("maya", CLAIMED, "hi");
    const thread = db.rows("store_threads")[0].id as string;
    expect(await inbox.storeReply("stranger", CLAIMED, thread, "yo")).toEqual({
      ok: false,
    });
    /* A member of another store cannot answer this store's thread. */
    expect(await inbox.storeReply("vendor-user", VENDOR, thread, "yo")).toEqual({
      ok: false,
    });
    expect(db.count("store_messages.insert")).toBe(1);
    expect(notifyStoreReply).not.toHaveBeenCalled();
  });

  it("owners and organizers both answer, as the store, and the player is told", async () => {
    await inbox.writeToStore("maya", CLAIMED, "hi");
    const thread = db.rows("store_threads")[0].id as string;
    const rows = await inbox.storeInbox("to-user", CLAIMED);
    expect(rows).toHaveLength(1);
    expect(rows?.[0]).toMatchObject({
      threadId: thread,
      player: { playerId: "maya", displayName: "Maya" },
      lastBody: "hi",
      unread: 1,
    });
    expect(await inbox.storeInboxUnread("owner-user", CLAIMED)).toBe(1);

    const view = await inbox.storeInboxThread("owner-user", CLAIMED, thread);
    expect(view?.lines.map((line) => line.body)).toEqual(["hi"]);
    expect(await inbox.storeInboxUnread("owner-user", CLAIMED)).toBe(0);

    /* Apart by a tick: the fake table stamps in milliseconds, and two
       lines in one would tie on created_at. */
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(await inbox.storeReply("to-user", CLAIMED, thread, "We do!")).toEqual({
      ok: true,
    });
    const reply = db.rows("store_messages").at(-1);
    expect(reply).toMatchObject({ from_store: true, sender_user_id: "to-user" });
    expect(notifyStoreReply).toHaveBeenCalledWith(
      "maya",
      "Dragon's Lair",
      "We do!",
      CLAIMED,
      reply?.id,
    );

    const mine = await inbox.myStoreConversations("maya");
    expect(mine).toEqual([
      {
        storeId: CLAIMED,
        storeName: "Dragon's Lair",
        logoUrl: null,
        verified: true,
        lastBody: "We do!",
        lastMessageAt: expect.any(String),
        unread: 1,
      },
    ]);
    const lines = await inbox.playerStoreThread("maya", CLAIMED);
    expect(lines.map((line) => [line.fromStore, line.body])).toEqual([
      [false, "hi"],
      [true, "We do!"],
    ]);
    expect((await inbox.myStoreConversations("maya"))[0].unread).toBe(0);
  });

  it("reads a missing table as empty, before the migration has run", async () => {
    db.fail("store_threads", "select", 5, "42P01");
    expect(await inbox.myStoreConversations("maya")).toEqual([]);
    expect(await inbox.playerStoreThread("maya", CLAIMED)).toEqual([]);
    expect(await inbox.storeInbox("owner-user", CLAIMED)).toEqual([]);
    expect(await inbox.storeInboxUnread("owner-user", CLAIMED)).toBe(0);
    expect(await inbox.writeToStore("maya", CLAIMED, "hi")).toEqual({
      ok: false,
      reason: "unavailable",
    });
    expect(console.error).not.toHaveBeenCalled();
  });
});

describe("the app's routes", () => {
  const params = (storeId: string) => ({ params: Promise.resolve({ storeId }) });
  const post = (storeId: string, body: unknown) =>
    storeRoute.POST(
      new Request(`https://x/api/v1/stores/${storeId}/messages`, {
        method: "POST",
        body: JSON.stringify(body),
      }),
      params(storeId),
    );

  it("ask for a signed-in player", async () => {
    const get = await storeRoute.GET(new Request("https://x"), params(CLAIMED));
    expect(get.status).toBe(401);
    expect((await post(CLAIMED, { body: "hi" })).status).toBe(401);
    expect((await listRoute.GET(new Request("https://x"))).status).toBe(401);
  });

  it("GET answers store, canWrite and lines", async () => {
    signedIn = { playerId: "maya" };
    await inbox.writeToStore("maya", CLAIMED, "hi");
    const json = await (
      await storeRoute.GET(new Request("https://x"), params(CLAIMED))
    ).json();
    expect(Object.keys(json).sort()).toEqual(["canWrite", "lines", "store"]);
    expect(Object.keys(json.store).sort()).toEqual([
      "logoUrl",
      "name",
      "storeId",
      "verified",
    ]);
    expect(json.canWrite).toBe(true);
    expect(Object.keys(json.lines[0]).sort()).toEqual([
      "body",
      "createdAt",
      "fromStore",
      "id",
    ]);
    const closed = await (
      await storeRoute.GET(new Request("https://x"), params(UNCLAIMED))
    ).json();
    expect(closed.canWrite).toBe(false);
  });

  it("POST answers ok and the line, 400 for empty or long, 403 when closed", async () => {
    signedIn = { playerId: "maya" };
    const sent = await post(CLAIMED, { body: "hi" });
    expect(sent.status).toBe(200);
    const json = await sent.json();
    expect(json.ok).toBe(true);
    expect(Object.keys(json.line).sort()).toEqual([
      "body",
      "createdAt",
      "fromStore",
      "id",
    ]);

    const empty = await post(CLAIMED, { body: "  " });
    expect(empty.status).toBe(400);
    expect(await empty.json()).toMatchObject({
      ok: false,
      message: expect.any(String),
    });
    expect((await post(CLAIMED, { body: "x".repeat(2001) })).status).toBe(400);

    const closed = await post(UNCLAIMED, { body: "hi" });
    expect(closed.status).toBe(403);
    expect(await closed.json()).toMatchObject({
      ok: false,
      message: expect.any(String),
    });
  });

  it("the list answers conversations with the contract's fields", async () => {
    signedIn = { playerId: "maya" };
    await inbox.writeToStore("maya", CLAIMED, "hi");
    const json = await (await listRoute.GET(new Request("https://x"))).json();
    expect(Object.keys(json)).toEqual(["conversations"]);
    expect(Object.keys(json.conversations[0]).sort()).toEqual([
      "lastBody",
      "lastMessageAt",
      "logoUrl",
      "storeId",
      "storeName",
      "unread",
      "verified",
    ]);
  });
});

describe("the store page", () => {
  const page = read("src/app/s/[storeId]/page.tsx");
  const row = page.slice(
    page.indexOf("{/* Follow and Message"),
    page.indexOf("</StorePageHeader>"),
  );

  it("draws Message on a claimed store and Directions on an unclaimed one", () => {
    expect(row).toMatch(/store\.messageable \? \(/);
    expect(row.indexOf("{MESSAGE}")).toBeGreaterThan(-1);
    expect(row.indexOf("{DIRECTIONS}")).toBeGreaterThan(row.indexOf("{MESSAGE}"));
    expect(row).toContain("`${here}/message`");
    /* Signed out: the login, coming back to the conversation. */
    expect(row).toContain("`/login?next=${encodeURIComponent(`${here}/message`)}`");
  });

  it("decides messageable the way it decides unclaimed", () => {
    const profile = read("src/lib/stores/public-profile.ts");
    expect(profile).toContain('unclaimed: data.claim_status === "unclaimed"');
    expect(profile).toContain(
      'messageable: data.claim_status !== "unclaimed" && data.kind !== "vendor"',
    );
    expect(
      inbox.storeTakesMessages({
        claim_status: "claimed",
        listing_state: "published",
        kind: "lgs",
      }),
    ).toBe(true);
    expect(
      inbox.storeTakesMessages({
        claim_status: "unclaimed",
        listing_state: "published",
        kind: "lgs",
      }),
    ).toBe(false);
    expect(
      inbox.storeTakesMessages({
        claim_status: "claimed",
        listing_state: "published",
        kind: "vendor",
      }),
    ).toBe(false);
  });

  it("keeps Directions on the place link and About's address", () => {
    expect(page).toContain(
      "placeHref={store.address ? directionsUrl(store.address, false) : null}",
    );
    const about = page.slice(page.indexOf("</StorePageHeader>"));
    expect(about).toContain("directionsUrl(store.address, false)");
  });
});

describe("the console and Messages", () => {
  it("has a Messages tab for owners and organizers, with a count", () => {
    const tabs = read("src/components/stores/store-tabs.tsx");
    for (const list of ["const OWNER_TABS", "const ORGANIZER_TABS"]) {
      const slice = tabs.slice(
        tabs.indexOf(list),
        tabs.indexOf("];", tabs.indexOf(list)),
      );
      expect(slice).toContain('"messages"');
    }
    expect(tabs).toContain("storeInboxUnread(viewer.user.id, storeId)");
    expect(read("src/components/stores/store-tabs-nav.tsx")).toContain(
      'messages: { href: "/store/messages", label: MESSAGES',
    );
  });

  it("is not behind Ultra", () => {
    for (const path of [
      "src/app/store/messages/page.tsx",
      "src/app/store/messages/[threadId]/page.tsx",
    ]) {
      const source = read(path);
      expect(source).toContain("loadStoreConsole(");
      expect(source).not.toMatch(/tierHasFeature|ConsoleLocked/);
    }
  });

  it("lists store conversations in the player's Messages", () => {
    const local = read("src/app/local/page.tsx");
    expect(local).toContain("myStoreConversations(playerId)");
    expect(local).toContain("<MyStoreRows rows={stores} />");
    expect(read("src/components/stores/store-conversation-rows.tsx")).toContain(
      "href={`/s/${row.storeId}/message`}",
    );
  });
});
