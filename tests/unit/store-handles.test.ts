import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import {
  parseStoreRef,
  storeHandleFrom,
  storeHandleLabel,
  storePath,
} from "@/lib/stores/store-handle";

const read = (path: string) => readFileSync(path, "utf8");
const flat = (source: string) => source.replace(/\s+/g, " ");

/**
 * @handles for stores, in ONE pool with players (2026-12-25). The
 * founder: "shared username pool. thats the cleanest way to do it".
 */

const MIGRATION = "supabase/migrations/20261225100000_store_handles.sql";

describe("the migration", () => {
  const sql = read(MIGRATION);
  const body = sql.slice(sql.indexOf("\nbegin;\n"));

  it("opens with a rollback block that undoes every piece", () => {
    const head = sql.slice(0, sql.indexOf("\nbegin;\n"));
    expect(head).toContain("To roll back");
    for (const line of [
      "drop trigger if exists players_handle_shared_pool on public.players;",
      "drop trigger if exists stores_handle_shared_pool on public.stores;",
      "drop function if exists public.unique_store_handle(text, uuid);",
      "drop function if exists public.handle_in_use(text, uuid, uuid);",
      "drop function if exists public.store_handle_from(text);",
      "drop index if exists public.stores_handle_unique;",
      "alter table public.stores drop column if exists handle;",
    ]) {
      expect(head).toContain(line);
    }
  });

  it("adds the column with the player handle's exact shape, not null, unique", () => {
    expect(body).toContain(
      "alter table public.stores add column if not exists handle text;",
    );
    expect(body).toContain(
      "alter table public.stores alter column handle set not null;",
    );
    expect(body).toContain("check (handle ~ '^[a-z0-9_]{3,20}$')");
    expect(read("supabase/migrations/20260918100000_player_handles.sql")).toContain(
      "check (handle ~ '^[a-z0-9_]{3,20}$')",
    );
    expect(body).toMatch(
      /create unique index if not exists stores_handle_unique\s+on public\.stores \(handle\);/,
    );
    expect(body).toContain("stores_handle_trgm_idx");
  });

  it("backfills every store from its name, oldest first, unique across both tables", () => {
    expect(body).toContain("where handle is null order by created_at, id");
    expect(body).toContain(
      "public.unique_store_handle(public.store_handle_from(store.name), store.id)",
    );
    const inUse = flat(body.slice(body.indexOf("function public.handle_in_use")));
    expect(inUse).toContain("select 1 from public.players where handle = candidate");
    expect(inUse).toContain("select 1 from public.stores where handle = candidate");
    /* A clash takes a number that still fits in twenty. */
    expect(body).toContain(
      "candidate := rtrim(left(base, 20 - char_length(n::text)), '_') || n::text;",
    );
    /* The backfill runs before the not-null rule. */
    expect(
      body.indexOf("unique_store_handle(public.store_handle_from(store.name)"),
    ).toBeLessThan(body.indexOf("alter column handle set not null"));
  });

  it("enforces the shared pool with a trigger on each table, raising 23505", () => {
    for (const [table, other] of [
      ["players", "stores"],
      ["stores", "players"],
    ]) {
      expect(body).toMatch(
        new RegExp(
          `create trigger ${table}_handle_shared_pool\\s+before insert or update of handle on public\\.${table}`,
        ),
      );
      const fn = body.slice(
        body.indexOf(`function public.${table}_handle_shared_pool()`),
        body.indexOf(`create trigger ${table}_handle_shared_pool`),
      );
      expect(fn).toContain(`select 1 from public.${other} where handle = new.handle`);
      expect(fn).toContain("errcode = 'unique_violation'");
      /* Locked before looking, so the two tables cannot race each other. */
      expect(fn).toContain(
        "pg_advisory_xact_lock(hashtext('cardflare.handle:' || new.handle))",
      );
      expect(fn).toContain("security definer");
    }
    /* The race is written down, honestly. */
    expect(sql).toContain("READ COMMITTED");
    expect(sql).toContain("isHandleFree, isStoreHandleFree");
  });

  it("gives a store inserted without a handle one, so old insert code keeps working", () => {
    const fn = body.slice(body.indexOf("function public.stores_handle_shared_pool()"));
    expect(fn).toContain("if tg_op = 'INSERT' and new.handle is null then");
    expect(fn).toContain(
      "new.handle := public.unique_store_handle(public.store_handle_from(new.name), new.id);",
    );
  });

  it("types the column, optional on insert", () => {
    const types = read("src/lib/supabase/types.ts");
    const row = types.slice(types.indexOf("export type StoreRow = {"));
    expect(row.slice(0, row.indexOf("};"))).toContain("handle: string;");
    const insert = types.slice(types.indexOf("export type StoreInsert = Omit<"));
    expect(insert.slice(0, insert.indexOf("};"))).toContain("handle?: string;");
  });
});

describe("a store handle from a name", () => {
  it("is the name as one word, the way the migration makes it", () => {
    expect(storeHandleFrom("Dragon's Lair")).toBe("dragonslair");
    expect(storeHandleFrom("Card Kingdom")).toBe("cardkingdom");
    expect(storeHandleFrom("A Very Long Store Name Indeed Yes")).toBe(
      "averylongstorenamein",
    );
    expect(storeHandleFrom("A1")).toBe("store");
    expect(read(MIGRATION)).toContain("'[^a-z0-9]+', '', 'g'), 20)");
  });
});

describe("availability consults both tables, both ways", () => {
  it("a player's handle check treats store handles as taken", () => {
    const profile = read("src/lib/players/profile.ts");
    const fn = profile.slice(profile.indexOf("export async function isHandleFree("));
    const body = fn.slice(0, fn.indexOf("\n}\n"));
    expect(body).toContain('.from("players")');
    expect(body).toContain('admin.from("stores").select("id").eq("handle", wanted)');
    expect(body).toContain("(stores.data ?? []).length === 0");
    /* Sign-up and setup both go through it. */
    expect(read("src/lib/players/handle-availability.ts")).toContain(
      "isHandleFree(handle)",
    );
    expect(read("src/lib/players/setup-actions.ts")).toContain(
      "isHandleFree(parsed.data.handle, account.playerId)",
    );
  });

  it("a store's handle check treats players and other stores as taken, never itself", () => {
    const lookup = read("src/lib/stores/store-lookup.ts");
    const fn = lookup.slice(lookup.indexOf("export async function isStoreHandleFree("));
    const body = fn.slice(0, fn.indexOf("\n}\n"));
    expect(body).toContain('admin.from("players").select("id").eq("handle", wanted)');
    expect(body).toContain('.neq("id", exceptStoreId)');
    expect(body).toContain("(stores.data ?? []).length === 0");
  });

  it("the store save validates with handleSchema, re-checks the pool and catches 23505", () => {
    const actions = read("src/lib/stores/handle-actions.ts");
    expect(actions).toContain('"use server"');
    expect(actions).toContain(
      'handleSchema.safeParse({ handle: text(formData, "handle") })',
    );
    expect(actions).toContain("isStoreHandleFree(handle, storeId)");
    expect(actions).toContain('viewer.storeRoles[storeId] === "owner"');
    expect(read("src/lib/stores/store-lookup.ts")).toContain(
      'if (error.code === UNIQUE_VIOLATION) return "taken";',
    );
    const settings = read("src/app/store/settings/page.tsx");
    expect(settings).toContain(
      "<StoreHandleForm storeId={store.id} handle={handle} />",
    );
    expect(read("src/components/stores/store-handle-form.tsx")).toContain(
      "checkStoreHandleAction(storeId, trimmed)",
    );
  });
});

describe("addressing a store by uuid or handle", () => {
  const id = "3f1c2b8e-1a2b-4c3d-8e9f-0a1b2c3d4e5f";

  it("reads a uuid in any case, and a handle in any case with or without @", () => {
    expect(parseStoreRef(id)).toEqual({ kind: "id", id });
    expect(parseStoreRef(id.toUpperCase())).toEqual({ kind: "id", id });
    expect(parseStoreRef("DragonsLair")).toEqual({
      kind: "handle",
      handle: "dragonslair",
    });
    expect(parseStoreRef("@dragonslair")).toEqual({
      kind: "handle",
      handle: "dragonslair",
    });
    expect(parseStoreRef("%40dragonslair")).toEqual({
      kind: "handle",
      handle: "dragonslair",
    });
    expect(parseStoreRef("no spaces")).toBeNull();
    expect(parseStoreRef("ab")).toBeNull();
  });

  it("the page, the store API and both inbox doors accept either", () => {
    expect(read("src/lib/stores/public-profile.ts")).toContain(
      "const storeId = await storeIdFor(ref);",
    );
    expect(read("src/lib/stores/inbox.ts")).toContain(
      "const storeId = await storeIdFor(ref);",
    );
    expect(read("src/app/s/[storeId]/page.tsx")).toContain("parseStoreRef(storeId)");
    expect(read("src/app/api/v1/stores/[storeId]/route.ts")).toContain(
      "publicStore(storeId, account?.playerId ?? null)",
    );
    const messages = read("src/app/api/v1/stores/[storeId]/messages/route.ts");
    expect(messages).toContain("parseStoreRef(value) !== null");
    expect(messages).not.toContain("z.guid()");
    expect(read("src/app/s/[storeId]/message/page.tsx")).toContain(
      "messageableStore(storeId)",
    );
    const lookup = read("src/lib/stores/store-lookup.ts");
    expect(lookup).toContain('.eq("handle", ref.handle)');
  });

  it("PublicStore carries the handle beside the real uuid", () => {
    const profile = read("src/lib/stores/public-profile.ts");
    expect(profile).toMatch(/storeId: string;\s*\/\*\*[\s\S]*?\*\/\s*handle: string;/);
    expect(profile).toContain("storeId: data.id,\n    handle,");
  });
});

describe("share links and canonical URLs use the handle", () => {
  it("storePath prefers the handle, and an id is never shown as one", () => {
    expect(storePath({ storeId: "abc", handle: "dragonslair" })).toBe("/s/dragonslair");
    const id = "3f1c2b8e-1a2b-4c3d-8e9f-0a1b2c3d4e5f";
    expect(storePath({ storeId: id, handle: id })).toBe(`/s/${id}`);
    expect(storeHandleLabel("dragonslair")).toBe("@dragonslair");
    expect(storeHandleLabel(id)).toBeNull();
  });

  it("Share, the canonical URL and the page's own links go through it", () => {
    expect(read("src/components/stores/store-page-header.tsx")).toContain(
      "<StoreShareButton name={name} path={storePath({ storeId, handle })} />",
    );
    expect(read("src/lib/stores/store-name.ts")).toContain(
      "path: storePath({ storeId, handle })",
    );
    const page = read("src/app/s/[storeId]/page.tsx");
    expect(page).toMatch(/return pageMeta\(\s*path,/);
    expect(page).toContain("const here = storePath(store);");
    expect(page).toContain("<JoinBar viewer={viewer} path={here} />");
  });

  it("the top row shows @handle with the mark, the bio keeps the name", () => {
    const header = read("src/components/stores/store-page-header.tsx");
    expect(header).toContain('<span className="sr-only">{name}, </span>');
    expect(header).toContain('<span className="truncate">{label}</span>');
    expect(header).toContain(
      '<p className="text-[15px] font-bold text-text-primary">{name}</p>',
    );
    expect(read("src/app/s/[storeId]/page.tsx")).toContain("handle={store.handle}");
  });
});

describe("search matches handles", () => {
  it("the store search asks the handle, with or without @, and returns it", () => {
    const search = read("src/lib/stores/search.ts");
    expect(search).toContain('query.trim().replace(/^@+/, "")');
    expect(search).toContain(
      "name.ilike.${like},handle.ilike.${like},city.ilike.${like}",
    );
    expect(search).toContain("handle: row.handle,");
  });

  it("the web search ranks by handle, asks stores on @, and shows @handle", () => {
    const web = read("src/components/feed/everything-search.tsx");
    expect(web).toContain("matchScore(text, [store.name, store.handle])");
    expect(flat(web)).toContain('onlyPlayers ? ["players", "stores"]');
    expect(web).toContain("storeHandleLabel(store.handle)");
    expect(web).toContain("href={storePath(store)}");
  });
});
