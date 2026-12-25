-- @handles for stores, in ONE pool with players (2026-12-25).
--
-- The founder: "shared username pool. thats the cleanest way to do it".
-- A store is found by and addressed at its handle (/s/dragonslair), the
-- way a player is, and a handle names exactly one thing on cardflare: a
-- player OR a store, never both. So "@dragonslair" in a post, a search
-- or a link can never mean two places.
--
-- What this does:
--   1. stores.handle, the same shape as players.handle (a-z, 0-9, _, 3-20).
--   2. Backfills every store from its name ("Dragon's Lair" -> dragonslair),
--      unique across BOTH tables; a clash gets a number (dragonslair2).
--   3. Not null, a shape check, and a unique index.
--   4. The shared pool, enforced by triggers on BOTH tables: writing a
--      handle the other table holds raises unique_violation (23505), the
--      same code the unique indexes raise, so every existing "that handle
--      is taken" path already catches it.
--   5. A store inserted without a handle (the claim and creation paths,
--      which predate handles) is given one by the same derivation, so no
--      insert code had to change.
--
-- The race, honestly: two tables cannot share one unique index, so a
-- check-then-write in a trigger could let a player and a store claim the
-- same handle in the same instant (neither sees the other's uncommitted
-- row). Both triggers therefore take a transaction-scoped advisory lock
-- on the handle BEFORE they look, in the same key space. The second
-- writer waits until the first commits or rolls back, and under
-- READ COMMITTED (Supabase's default, and what PostgREST and the app use)
-- its check is a new statement with a new snapshot, so it sees the
-- committed row and raises 23505. A transaction running at REPEATABLE READ or
-- SERIALIZABLE keeps its first snapshot and is not covered by the lock;
-- nothing in the app writes handles that way. Within one table the
-- unique index remains the real gate, as it always was.
--
-- The app's availability checks (isHandleFree, isStoreHandleFree) consult
-- both tables too, so a person is told "taken" while typing; those are a
-- courtesy, and these triggers are the rule.
--
-- To roll back (nothing else in the database depends on it; the website
-- reads stores.handle defensively and falls back to the store's id):
--   begin;
--   drop trigger if exists players_handle_shared_pool on public.players;
--   drop trigger if exists stores_handle_shared_pool on public.stores;
--   drop function if exists public.players_handle_shared_pool();
--   drop function if exists public.stores_handle_shared_pool();
--   drop function if exists public.unique_store_handle(text, uuid);
--   drop function if exists public.handle_in_use(text, uuid, uuid);
--   drop function if exists public.store_handle_from(text);
--   drop index if exists public.stores_handle_trgm_idx;
--   drop index if exists public.stores_handle_unique;
--   alter table public.stores drop constraint if exists stores_handle_shape;
--   alter table public.stores drop column if exists handle;
--   commit;

begin;

/* -------------------------------------------------------------------------- */
/* 1. The column                                                               */
/* -------------------------------------------------------------------------- */

alter table public.stores add column if not exists handle text;

comment on column public.stores.handle is
  'The @handle a store is found by and addressed at (/s/<handle>). One pool with players.handle: a handle is a player or a store, never both.';

/*
 * The unique index first, while every handle is still null (nulls never
 * collide), so the backfill below can lean on it for its lookups instead
 * of scanning the directory once per store.
 *
 * A plain index, not lower(handle): the shape check below only admits
 * lowercase, so there is no case to fold, and a plain index is the one
 * an `eq("handle", ...)` lookup can use. A URL in capitals is lowered by
 * the app before it asks.
 */
create unique index if not exists stores_handle_unique
  on public.stores (handle);

comment on index public.stores_handle_unique is
  'One store per handle. Across stores and players, the shared-pool triggers decide.';

/* -------------------------------------------------------------------------- */
/* 2. What a store handle is made from                                         */
/* -------------------------------------------------------------------------- */

/*
 * A store's name is said as one word: "Dragon's Lair" is dragonslair,
 * "Card Kingdom" is cardkingdom, the way a shop's own Instagram is
 * spelled. So, unlike `handle_from` for a player (where a space becomes
 * an underscore, "Steven B" -> steven_b), everything that is not a
 * letter or a digit simply goes. Capped at twenty. Too short to be a
 * handle (a name of "!!", or "A1") falls back to "store", which the
 * numbering then makes unique. Mirrored by `storeHandleFrom` in
 * src/lib/stores/store-handle.ts.
 */
create or replace function public.store_handle_from(candidate text)
returns text
language sql
immutable
as $$
  select case
    when char_length(left(regexp_replace(lower(coalesce(candidate, '')), '[^a-z0-9]+', '', 'g'), 20)) >= 3
      then left(regexp_replace(lower(coalesce(candidate, '')), '[^a-z0-9]+', '', 'g'), 20)
    else 'store'
  end;
$$;

comment on function public.store_handle_from(text) is
  'A store name as a candidate handle: lowercase letters and digits only, capped at 20, "store" when too short. Not unique on its own.';

/*
 * Whether a handle is held anywhere in the pool: by a player, or by a
 * store. The row being written is excluded by id, so re-saving your own
 * handle is never "taken". Security definer so the check sees every row
 * whatever the writer's RLS lets it read; a check that could not see a
 * player's row would let a store take their handle.
 */
create or replace function public.handle_in_use(
  candidate text,
  except_store uuid default null,
  except_player uuid default null
)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
           select 1 from public.players
            where handle = candidate
              and (except_player is null or id <> except_player)
         )
      or exists (
           select 1 from public.stores
            where handle = candidate
              and (except_store is null or id <> except_store)
         );
$$;

comment on function public.handle_in_use(text, uuid, uuid) is
  'True when a player or a store (other than the excluded ones) holds the handle. The shared pool, asked in one place.';

/*
 * The first free handle for a store: the base, then base2, base3...,
 * trimmed so base plus number still fits in twenty.
 *
 * Each candidate is locked before it is checked (see the race note at
 * the top), so two stores created at once cannot both be handed the same
 * one. Volatile on purpose: every check must be a fresh statement.
 */
create or replace function public.unique_store_handle(
  base text,
  except_store uuid default null
)
returns text
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  candidate text := base;
  n integer := 1;
begin
  loop
    perform pg_advisory_xact_lock(hashtext('cardflare.handle:' || candidate));
    exit when not public.handle_in_use(candidate, except_store, null);
    n := n + 1;
    candidate := rtrim(left(base, 20 - char_length(n::text)), '_') || n::text;
    if n > 10000 then
      raise exception 'Could not find a free handle for %', base;
    end if;
  end loop;
  return candidate;
end;
$$;

comment on function public.unique_store_handle(text, uuid) is
  'The first handle from base, base2, base3... that no player and no other store holds.';

/* -------------------------------------------------------------------------- */
/* 3. Backfill                                                                 */
/* -------------------------------------------------------------------------- */

/*
 * One store at a time, oldest first, so the oldest shop wins the plain
 * handle (the same tie rule the player handles used) and every store
 * sees the handles given before it. Players already hold theirs, so a
 * store never takes a handle a player has.
 */
do $$
declare
  store record;
begin
  for store in
    select id, name from public.stores where handle is null order by created_at, id
  loop
    update public.stores
       set handle = public.unique_store_handle(public.store_handle_from(store.name), store.id)
     where id = store.id;
  end loop;
end $$;

/* -------------------------------------------------------------------------- */
/* 4. The rules                                                                */
/* -------------------------------------------------------------------------- */

alter table public.stores alter column handle set not null;

do $$ begin
  alter table public.stores
    add constraint stores_handle_shape
    check (handle ~ '^[a-z0-9_]{3,20}$');
exception
  when duplicate_object then null;
end $$;

comment on constraint stores_handle_shape on public.stores is
  'Exactly the players_handle_shape rule: lowercase letters, digits and underscores, 3-20.';

/* Search by handle, the way players are searched by theirs. */
create index if not exists stores_handle_trgm_idx
  on public.stores using gin (handle gin_trgm_ops);

/* -------------------------------------------------------------------------- */
/* 5. The shared pool                                                          */
/* -------------------------------------------------------------------------- */

/*
 * A player's handle may not be a store's. Fires only when the handle is
 * written (insert, or an update that changes it), so the many updates
 * that never touch it pay nothing.
 */
create or replace function public.players_handle_shared_pool()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'UPDATE' and new.handle is not distinct from old.handle then
    return new;
  end if;
  if new.handle is null then
    return new;
  end if;

  perform pg_advisory_xact_lock(hashtext('cardflare.handle:' || new.handle));
  if exists (select 1 from public.stores where handle = new.handle) then
    raise exception 'The handle % belongs to a store', new.handle
      using errcode = 'unique_violation',
            constraint = 'players_handle_unique',
            hint = 'Handles are one pool across players and stores.';
  end if;
  return new;
end;
$$;

drop trigger if exists players_handle_shared_pool on public.players;
create trigger players_handle_shared_pool
  before insert or update of handle on public.players
  for each row execute function public.players_handle_shared_pool();

/*
 * A store's handle may not be a player's, and a store inserted without
 * one is given one. The default is generated here rather than as a
 * column default because it needs the name and both tables.
 */
create or replace function public.stores_handle_shared_pool()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' and new.handle is null then
    new.handle := public.unique_store_handle(public.store_handle_from(new.name), new.id);
    return new;
  end if;
  if tg_op = 'UPDATE' and new.handle is not distinct from old.handle then
    return new;
  end if;
  if new.handle is null then
    /* The not-null constraint says no, in its own words. */
    return new;
  end if;

  perform pg_advisory_xact_lock(hashtext('cardflare.handle:' || new.handle));
  if exists (select 1 from public.players where handle = new.handle) then
    raise exception 'The handle % belongs to a player', new.handle
      using errcode = 'unique_violation',
            constraint = 'stores_handle_unique',
            hint = 'Handles are one pool across players and stores.';
  end if;
  return new;
end;
$$;

drop trigger if exists stores_handle_shared_pool on public.stores;
create trigger stores_handle_shared_pool
  before insert or update of handle on public.stores
  for each row execute function public.stores_handle_shared_pool();

/* -------------------------------------------------------------------------- */
/* 6. Nobody calls these from a client                                         */
/* -------------------------------------------------------------------------- */

/*
 * Every function above runs as its owner, so none is callable with the
 * anon or authenticated key: a handle lookup from a browser would be a
 * way to enumerate the pool around the rate limits. The triggers still
 * fire for every writer (EXECUTE is checked when a trigger is made, not
 * each time it fires), and the service role keeps them.
 */
revoke all on function public.handle_in_use(text, uuid, uuid) from public;
revoke all on function public.unique_store_handle(text, uuid) from public;
revoke all on function public.players_handle_shared_pool() from public;
revoke all on function public.stores_handle_shared_pool() from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on function public.handle_in_use(text, uuid, uuid) from anon;
    revoke all on function public.unique_store_handle(text, uuid) from anon;
    revoke all on function public.players_handle_shared_pool() from anon;
    revoke all on function public.stores_handle_shared_pool() from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke all on function public.handle_in_use(text, uuid, uuid) from authenticated;
    revoke all on function public.unique_store_handle(text, uuid) from authenticated;
    revoke all on function public.players_handle_shared_pool() from authenticated;
    revoke all on function public.stores_handle_shared_pool() from authenticated;
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.handle_in_use(text, uuid, uuid) to service_role;
    grant execute on function public.unique_store_handle(text, uuid) to service_role;
  end if;
end
$$;

commit;
